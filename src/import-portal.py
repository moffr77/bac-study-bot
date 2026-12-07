#!/usr/bin/env python3
# Import the "golden exam portal" HTML (const SUBJECTS = [{id, name, questions: [[stem,[opts],keyIndex,explanation]]}])
# into dump rows for build.mjs. Dedupes against the dump you give it, keeps their explanation, no auto book quote.
import json, re, sys, unicodedata

def arg(n, d=None):
    a = sys.argv
    return a[a.index(n) + 1] if n in a else d

SRC = arg('--src', '/downloads/golden_portal_4subjects-3f6955a7.html')
DUMP = arg('--dump', '/tmp/dump2.jsonl')
OUT = arg('--out', '/downloads/recover/portal-new.jsonl')
LET = ['أ', 'ب', 'ج', 'د']
MAP = {
    'chemistry': ('chem', 'الكيمياء'),
    'physics': ('phys', 'الفيزياء'),
    'math': ('math', 'الرياضيات'),
    'arabic': ('ar', 'اللغة العربية'),
}

def norm(t):
    t = unicodedata.normalize('NFKC', str(t or ''))
    t = re.sub(r'[\u064B-\u065F\u0670\u0640]', '', t)
    for a, b in [('أ', 'ا'), ('إ', 'ا'), ('آ', 'ا'), ('ى', 'ي'), ('ة', 'ه')]:
        t = t.replace(a, b)
    t = re.sub(r'[^\w\u0600-\u06FF]+', ' ', t)
    return re.sub(r'\s+', ' ', t).strip().lower()

s = open(SRC, encoding='utf-8').read()
i = s.find('const SUBJECTS')
j = s.index('[', i)
depth = 0
for k in range(j, len(s)):
    if s[k] == '[':
        depth += 1
    elif s[k] == ']':
        depth -= 1
        if depth == 0:
            subjects = json.loads(s[j:k + 1])
            break

rows = [json.loads(l) for l in open(DUMP, encoding='utf-8') if l.strip()]
maxn = max(r['n'] for r in rows)
seen = {}
per_sid = {}
for r in rows:
    d = json.loads(r['data'])
    sid = d.get('sid')
    per_sid[sid] = per_sid.get(sid, 0) + 1
    seen.setdefault(norm(d.get('q')), r['n'])

new, dups, bad = [], [], []
n = maxn
stats = {}
for sub in subjects:
    sid, sa = MAP[sub['id']]
    st = stats.setdefault(sid, {'found': 0, 'new': 0, 'dup': 0, 'bad': 0, 'bank_before': per_sid.get(sid, 0)})
    for idx, item in enumerate(sub['questions'], 1):
        st['found'] += 1
        if not (isinstance(item, list) and len(item) >= 4):
            st['bad'] += 1; bad.append((sub['id'], idx, 'shape')); continue
        stem, opts, ci, expl = item[0], item[1], item[2], item[3]
        if not isinstance(opts, list) or len(opts) != 4 or not isinstance(ci, int) or not (0 <= ci < 4):
            st['bad'] += 1; bad.append((sub['id'], idx, 'options/key')); continue
        if not str(stem).strip() or any(not str(o).strip() for o in opts):
            st['bad'] += 1; bad.append((sub['id'], idx, 'empty')); continue
        if len(set(re.sub(r'[\u064B-\u065F\u0670]', '', str(o)).strip() for o in opts)) != 4:
            st['bad'] += 1; bad.append((sub['id'], idx, 'duplicate options')); continue
        key = norm(stem)
        if key in seen:
            st['dup'] += 1; dups.append((sub['id'], idx, seen[key])); continue
        n += 1
        seen[key] = n
        st['new'] += 1
        new.append({
            'n': n,
            'id': 'portal-%s-%02d' % (sub['id'], idx),
            'data': json.dumps({'sid': sid, 'sa': sa, 'lg': 'ar',
                                'o': [{'l': LET[k2], 't': str(o).strip()} for k2, o in enumerate(opts)],
                                'pg': None, 'ps': None, 'q': str(stem).strip(), 'src': 'portal'},
                               ensure_ascii=False),
            'k': LET[ci], 'ev': str(expl or '').strip(), 'qt': None,
        })

with open(OUT, 'w', encoding='utf-8') as f:
    for r in new:
        f.write(json.dumps(r, ensure_ascii=False) + '\n')

print(json.dumps({'per_subject': stats, 'new_total': len(new), 'dup_total': len(dups),
                  'bad': bad, 'n_range': [new[0]['n'], new[-1]['n']] if new else None,
                  'with_explanation': sum(1 for r in new if r['ev'])}, ensure_ascii=False, indent=1))
