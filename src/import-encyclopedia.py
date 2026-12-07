#!/usr/bin/env python3
# Import the verified questions from «الموسوعة الشاملة — 4000 سؤال وإجابة» into dump rows for build.mjs.
# Only questions that parse with four distinct options (or صح/خطأ) and whose answer matches the
# appendix are kept. Nothing is guessed: a question without a matching key entry is dropped.
import json, re, sys, unicodedata, collections

SRC = '/tmp/enc-q.jsonl'
DUMP = '/tmp/dump3.jsonl'
OUT = '/downloads/recover/enc-new.jsonl'
LET = ['أ', 'ب', 'ج', 'د']
MAP = {1: ('ar', 'اللغة العربية', 'ar'), 2: ('fl1', 'اللغة الأجنبية الأولى', 'en'),
       3: ('math', 'الرياضيات', 'ar'), 4: ('phys', 'الفيزياء', 'ar'),
       5: ('chem', 'الكيمياء', 'ar'), 6: ('bus', 'إدارة الأعمال', 'ar'),
       7: ('psy', 'علم النفس', 'ar'), 8: ('prog', 'البرمجة والذكاء الاصطناعي', 'ar')}

def norm(t):
    t = unicodedata.normalize('NFKC', str(t or ''))
    t = re.sub(r'[\u064B-\u065F\u0670\u0640]', '', t)
    for a, b in [('أ', 'ا'), ('إ', 'ا'), ('آ', 'ا'), ('ى', 'ي'), ('ة', 'ه')]:
        t = t.replace(a, b)
    t = re.sub(r'[^\w\u0600-\u06FF]+', ' ', t)
    return re.sub(r'\s+', ' ', t).strip().lower()

def verified(q):
    """Returns (options, key_index) or None."""
    o = q['opts_clean']
    k = q.get('key')
    stem = q['stem_clean']
    if len(stem) < 12:
        return None
    if q['tf'] and k in ('صح', 'خطأ'):
        return ([('أ', 'صح'), ('ب', 'خطأ')], 0 if k == 'صح' else 1)
    if k not in ('أ', 'ب', 'ج', 'د') or q['formula']:
        return None
    opts = [o.get(L, '') for L in LET]
    if any(not x for x in opts) or len(set(opts)) != 4:
        return None
    if any(len(x) > 300 for x in opts) or len(stem) > 600:
        return None
    return ([(LET[i], opts[i]) for i in range(4)], LET.index(k))

rows = [json.loads(l) for l in open(DUMP, encoding='utf-8') if l.strip()]
n = max(r['n'] for r in rows)
seen = set()
for r in rows:
    d = json.loads(r['data'])
    seen.add(norm(d.get('q')))

new, stats = [], collections.defaultdict(lambda: collections.Counter())
seen_enc = set()
for line in open(SRC, encoding='utf-8'):
    q = json.loads(line)
    if q['subj'] not in MAP:
        continue
    st = stats[q['subj']]
    st['parsed'] += 1
    v = verified(q)
    if not v:
        st['dropped'] += 1
        continue
    opts, ki = v
    sid, sa, lg = MAP[q['subj']]
    key = norm(q['stem_clean'])
    if key in seen_enc:
        st['dup_in_file'] += 1
        continue
    if key in seen:
        st['dup_in_bank'] += 1
        continue
    seen_enc.add(key)
    n += 1
    st['new'] += 1
    new.append({
        'n': n,
        'id': 'enc-%d-%03d' % (q['subj'], q['n']),
        'data': json.dumps({'sid': sid, 'sa': sa, 'lg': lg,
                            'o': [{'l': l, 't': t} for l, t in opts],
                            'pg': None, 'ps': None, 'q': q['stem_clean'], 'src': 'enc'},
                           ensure_ascii=False),
        'k': LET[ki], 'ev': '', 'qt': None,
    })

with open(OUT, 'w', encoding='utf-8') as f:
    for r in new:
        f.write(json.dumps(r, ensure_ascii=False) + '\n')

print(json.dumps({'per_section': {s: dict(stats[s]) for s in sorted(stats)},
                  'new_total': len(new),
                  'n_range': [new[0]['n'], new[-1]['n']] if new else None,
                  'per_sid': dict(collections.Counter(json.loads(r['data'])['sid'] for r in new))},
                 ensure_ascii=False, indent=1))
