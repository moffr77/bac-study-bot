#!/usr/bin/env python3
# Arabic word repair for Chrome/Skia PDF text layers: un-visual ordering (each Arabic run is stored
# character-reversed) plus a lexicon-checked swap of the reversed lam-alef ligature, so
# «العالقة» becomes «العلاقة». Shared by build-book.py and parse-encyclopedia.py.
import re, json, glob

def norm(t):
    t = re.sub(r'[\u064B-\u065F\u0670\u0640]', '', t)
    for a, b in [('أ', 'ا'), ('إ', 'ا'), ('آ', 'ا'), ('ى', 'ي'), ('ة', 'ه')]:
        t = t.replace(a, b)
    return t

lex = set()
for f in glob.glob('/downloads/*.jsonl'):
    try:
        for l in open(f, encoding='utf-8'):
            try:
                c = json.loads(l)
            except Exception:
                continue
            if 'text' in c:
                lex.update(norm(w) for w in re.findall(r'[\u0600-\u06FF]{3,}', str(c['text'])))
    except Exception:
        pass
for l in open('/tmp/dump.jsonl', encoding='utf-8'):
    r = json.loads(l); d = json.loads(r['data'])
    for txt in [d.get('q', '')] + [o.get('t', '') for o in d.get('o', [])] + [r.get('ev') or '']:
        lex.update(norm(w) for w in re.findall(r'[\u0600-\u06FF]{3,}', str(txt)))

def unvisual(w):
    runs = re.findall(r'[\u0600-\u06FF\u0750-\u077F]+|[^\u0600-\u06FF\u0750-\u077F]+', w)
    return ''.join(r[::-1] if re.match(r'[\u0600-\u06FF]', r) else r for r in reversed(runs))

BLANKET = [('األ', 'الأ'), ('اإل', 'الإ'), ('اآل', 'الآ'), ('اال', 'الا')]
PAIRS = ['ال', 'أل', 'إل', 'آل', 'ىل']
stats = {'tokens': 0, 'blanket': 0, 'dict': 0, 'unknown': 0}
unknown = {}

def repair(w):
    stats['tokens'] += 1
    o = w
    for a, b in BLANKET:
        if a in w:
            w = w.replace(a, b); stats['blanket'] += 1
    if w == 'ال':
        return 'لا'
    if w != o and norm(w) in lex:
        return w
    if len(w) >= 3 and norm(w) not in lex:
        cands = []
        for p in PAIRS:
            for m in re.finditer(re.escape(p), w):
                i = m.start()
                cands.append(w[:i] + p[1] + p[0] + w[i + 2:])
        for c in cands:
            if norm(c) in lex:
                stats['dict'] += 1
                return c
        for c1 in cands:
            for p in PAIRS:
                for m in re.finditer(re.escape(p), c1):
                    i = m.start()
                    c2 = c1[:i] + p[1] + p[0] + c1[i + 2:]
                    if norm(c2) in lex:
                        stats['dict'] += 1
                        return c2
        stats['unknown'] += 1
        unknown[w] = unknown.get(w, 0) + 1
    return w

