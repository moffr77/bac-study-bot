#!/usr/bin/env python3
# Extract exam questions from exam HTML files (const QUESTIONS = [[stem,[options],keyIndex,explanation]])
# into dump rows for build.mjs.
#   python3 import-exam.py --dump /tmp/dump.jsonl --out exam-new.jsonl --report exam-report.json
import json, glob, re, sys, unicodedata

def arg(name, default=None):
    a = sys.argv
    return a[a.index(name) + 1] if name in a else default

DUMP = arg('--dump', '/tmp/dump.jsonl')
OUT = arg('--out', '/downloads/recover/exam-new.jsonl')
REPORT = arg('--report', '/downloads/recover/exam-report.json')
FILES = sorted(glob.glob('/downloads/exam*.html'))

LET = ['أ', 'ب', 'ج', 'د']

def parse_file(path):
    s = open(path, encoding='utf-8').read()
    i = s.find('const QUESTIONS')
    if i < 0:
        raise SystemExit('no QUESTIONS in ' + path)
    j = s.index('[', i)
    depth = 0
    for k in range(j, len(s)):
        if s[k] == '[':
            depth += 1
        elif s[k] == ']':
            depth -= 1
            if depth == 0:
                return json.loads(s[j:k + 1])
    raise SystemExit('unterminated QUESTIONS in ' + path)

def norm(t):
    t = unicodedata.normalize('NFKC', str(t or ''))
    t = re.sub(r'[\u064B-\u065F\u0670\u0640]', '', t)
    t = t.replace('أ', 'ا').replace('إ', 'ا').replace('آ', 'ا').replace('ى', 'ي').replace('ة', 'ه')
    t = re.sub(r'[^\w\u0600-\u06FF]+', ' ', t)
    return re.sub(r'\s+', ' ', t).strip().lower()

# existing bank: prog questions, for dedupe
rows = [json.loads(l) for l in open(DUMP, encoding='utf-8') if l.strip()]
maxn = max(r['n'] for r in rows)
seen = {}
prog = 0
for r in rows:
    d = json.loads(r['data'])
    if d.get('sid') != 'prog':
        continue
    prog += 1
    seen.setdefault(norm(d.get('q')), r['n'])

new, dup_bank, dup_self, bad = [], [], [], []
newkeys = set()
n = maxn
per_file = {}
for path in FILES:
    qs = parse_file(path)
    tag = re.sub(r'-.*$', '', path.split('/')[-1])
    per_file[tag] = len(qs)
    for idx, item in enumerate(qs, 1):
        if not (isinstance(item, list) and len(item) >= 4):
            bad.append((tag, idx, 'shape'))
            continue
        stem, opts, ci, expl = item[0], item[1], item[2], item[3]
        if not isinstance(opts, list) or len(opts) != 4 or not isinstance(ci, int) or not (0 <= ci < 4):
            bad.append((tag, idx, 'options/key'))
            continue
        if not str(stem).strip() or any(not str(o).strip() for o in opts):
            bad.append((tag, idx, 'empty'))
            continue
        if len(set(re.sub(r'[\u064B-\u065F\u0670]', '', str(o)).strip() for o in opts)) != 4:
            bad.append((tag, idx, 'duplicate options'))
            continue
        key = norm(stem)
        if key in seen:
            dup_bank.append((tag, idx, seen[key]))
            continue
        if key in seen or key in newkeys:
            dup_self.append((tag, idx))
            continue
        n += 1
        newkeys.add(key)
        new.append({
            'n': n,
            'id': 'exam-%s-%02d' % (tag.replace('exam', ''), idx),
            'data': json.dumps({
                'sid': 'prog', 'sa': 'البرمجة والذكاء الاصطناعي', 'lg': 'ar',
                'o': [{'l': LET[k], 't': str(o).strip()} for k, o in enumerate(opts)],
                'pg': None, 'ps': None, 'q': str(stem).strip(), 'src': 'exam',
            }, ensure_ascii=False),
            'k': LET[ci],
            'ev': str(expl or '').strip(),
            'qt': None,
        })

with open(OUT, 'w', encoding='utf-8') as f:
    for r in new:
        f.write(json.dumps(r, ensure_ascii=False) + '\n')

rep = {
    'files': per_file,
    'extracted': sum(per_file.values()),
    'prog_in_bank': prog,
    'duplicates_of_bank': len(dup_bank),
    'duplicates_inside_exams': len(dup_self),
    'rejected': len(bad),
    'new': len(new),
    'n_range': [new[0]['n'], new[-1]['n']] if new else None,
    'with_explanation': sum(1 for r in new if r['ev']),
    'bad_examples': bad[:10],
    'dup_bank_examples': dup_bank[:10],
}
open(REPORT, 'w', encoding='utf-8').write(json.dumps(rep, ensure_ascii=False, indent=1))
print(json.dumps(rep, ensure_ascii=False, indent=1))
