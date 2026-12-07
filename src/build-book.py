#!/usr/bin/env python3
# Book -> grounding chunks, rebuilt from poppler word boxes (Chrome writes the Arabic layer
# in visual order) plus a dictionary-checked repair of the reversed lam-alef ligatures.
import re, json, glob, sys

XML = '/tmp/bb.xml'
OUT = '/downloads/recover/book-faez-prog.chunks.jsonl'
TXT = '/tmp/book-faez.txt'
BOOK = 'كتاب الفائز المبسط للفهم — البرمجة والذكاء الاصطناعي (الترم الأول)'
SUBJ, PART, LANG = 'prog', 1, 'ar'
GAP_SPACE, GAP_COL = 2.2, 8.0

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

src = open(XML, encoding='utf-8').read()
pages = re.split(r'<page ', src)[1:]
page_texts = []
for page in pages:
    words = []
    for m in re.finditer(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*?)</word>', page):
        t = m.group(5).replace('&amp;', '&').replace('&lt;', '<').replace('&gt;', '>').replace('&quot;', '"').replace('&apos;', "'")
        words.append({'x0': float(m.group(1)), 'y1': float(m.group(4)), 'x1': float(m.group(3)), 't': repair(unvisual(t))})
    lines = []
    for w in sorted(words, key=lambda w: (w['y1'], -w['x0'])):
        for ln in lines:
            if abs(ln['y1'] - w['y1']) <= 2.5:
                ln['ws'].append(w)
                break
        else:
            lines.append({'y1': w['y1'], 'ws': [w]})
    lines.sort(key=lambda l: (l['y1'], -max(w['x1'] for w in l['ws'])))
    out = []
    for ln in lines:
        seg, prev = [], None
        for w in sorted(ln['ws'], key=lambda w: -w['x0']):
            if prev is not None:
                gap = prev['x0'] - w['x1']
                if gap > GAP_COL:
                    if seg: out.append(''.join(seg).strip())
                    seg, prev = [], None
                else:
                    seg.append(' ' if gap > GAP_SPACE else '')
            seg.append(w['t'])
            prev = w
        if seg: out.append(''.join(seg).strip())
    page_texts.append('\n'.join(l for l in out if l))

open(TXT, 'w', encoding='utf-8').write('\n\f\n'.join(page_texts))

chunks = []
for pno, text in enumerate(page_texts, 1):
    if len(text) < 40:
        continue
    buf = ''
    for line in text.split('\n'):
        if len(buf) + len(line) > 1100 and buf:
            chunks.append({'book': BOOK, 'subject': SUBJ, 'language': LANG, 'part': PART, 'page': pno, 'text': buf.strip()})
            buf = ''
        buf += line + '\n'
    if buf.strip():
        chunks.append({'book': BOOK, 'subject': SUBJ, 'language': LANG, 'part': PART, 'page': pno, 'text': buf.strip()})

with open(OUT, 'w', encoding='utf-8') as f:
    for c in chunks:
        f.write(json.dumps(c, ensure_ascii=False) + '\n')

allw = [w for c in chunks for w in re.findall(r'[\u0600-\u06FF]{2,}', c['text'])]
known = sum(1 for w in allw if norm(w) in lex)
print(json.dumps({'chunks': len(chunks), 'chars': sum(len(c['text']) for c in chunks),
                  'arabic_words': len(allw), 'in_lexicon_pct': round(100 * known / max(1, len(allw)), 1),
                  'repair': stats, 'unknown_top': sorted(unknown.items(), key=lambda x: -x[1])[:15]}, ensure_ascii=False, indent=1))
