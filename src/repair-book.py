#!/usr/bin/env python3
# Repair the Chrome-PDF lam-alef reversal and cut the book into grounding chunks.
# The PDF text layer stores lam+alef-family ligatures reversed (لا -> ال, لإ -> إل, لى -> ىل).
# We repair only where the swapped form is a word already known from the curriculum corpus,
# so we never invent words; everything unrepairable is reported, not silently shipped.
import json, re, sys, glob

SRC = '/tmp/b2.txt'                      # pdftotext (plain, keeps word order) output
OUT = '/downloads/recover/book-faez-prog.chunks.jsonl'
BOOK = 'كتاب الفائز المبسط للفهم — البرمجة والذكاء الاصطناعي (الترم الأول)'
SUBJ = 'prog'
PART = 1

def arg(n, d=None):
    a = sys.argv
    return a[a.index(n) + 1] if n in a else d

SRC = arg('--src', SRC)
OUT = arg('--out', OUT)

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
                for w in re.findall(r'[\u0600-\u06FF]{3,}', str(c['text'])):
                    lex.add(norm(w))
    except Exception:
        pass
for f in ['/tmp/dump.jsonl']:
    try:
        for l in open(f, encoding='utf-8'):
            r = json.loads(l)
            d = json.loads(r['data'])
            for txt in [d.get('q', '')] + [o.get('t', '') for o in d.get('o', [])] + [r.get('ev') or '']:
                for w in re.findall(r'[\u0600-\u06FF]{3,}', str(txt)):
                    lex.add(norm(w))
    except Exception:
        pass

PAIRS = ['ال', 'أل', 'إل', 'آل', 'ىل']
def swapped(part):
    return part[1] + part[0]

def candidates(w):
    out = []
    for p in PAIRS:
        for m in re.finditer(re.escape(p), w):
            i = m.start()
            out.append(w[:i] + swapped(p) + w[i + 2:])
    return out

stats = {'words': 0, 'repaired': 0, 'unknown': 0}
unknown_words = {}

def fix_word(w):
    stats['words'] += 1
    if len(w) < 3 or norm(w) in lex:
        return w
    for c in candidates(w):
        if norm(c) in lex:
            stats['repaired'] += 1
            return c
    # two swaps (a word can carry two broken ligatures)
    for c1 in candidates(w):
        for c2 in candidates(c1):
            if norm(c2) in lex:
                stats['repaired'] += 1
                return c2
    stats['unknown'] += 1
    unknown_words[w] = unknown_words.get(w, 0) + 1
    return w

def fix_line(line):
    return re.sub(r'[\u0600-\u06FF]+', lambda m: fix_word(m.group(0)), line)

raw = open(SRC, encoding='utf-8').read()
raw = re.sub(r'[\u202a-\u202e\u200e\u200f\u200b\ufeff]', '', raw)
raw = raw.replace('\u0640', '')
pages = raw.split('\f')
chunks = []
for pno, page in enumerate(pages, 1):
    lines = [fix_line(l).strip() for l in page.split('\n')]
    lines = [re.sub(r'[ \t]{2,}', ' ', l) for l in lines if l.strip()]
    text = '\n'.join(lines)
    if len(text) < 40:
        continue
    # cut long pages at paragraph boundaries into ~1100 char pieces
    buf = ''
    for l in lines:
        if len(buf) + len(l) > 1100 and buf:
            chunks.append({'book': BOOK, 'subject': SUBJ, 'language': 'ar', 'part': PART, 'page': pno, 'text': buf.strip()})
            buf = ''
        buf += l + '\n'
    if buf.strip():
        chunks.append({'book': BOOK, 'subject': SUBJ, 'language': 'ar', 'part': PART, 'page': pno, 'text': buf.strip()})

with open(OUT, 'w', encoding='utf-8') as f:
    for c in chunks:
        f.write(json.dumps(c, ensure_ascii=False) + '\n')

print(json.dumps({'pages': len(pages), 'chunks': len(chunks), 'chars': sum(len(c['text']) for c in chunks),
                  'words': stats['words'], 'repaired': stats['repaired'], 'unknown': stats['unknown'],
                  'unknown_top': sorted(unknown_words.items(), key=lambda x: -x[1])[:25]}, ensure_ascii=False, indent=1))
