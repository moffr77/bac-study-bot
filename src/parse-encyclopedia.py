#!/usr/bin/env python3
# Parse «الموسوعة الشاملة — 4000 سؤال وإجابة» from its PDF text layer.
#
# The text layer is Chrome/Skia: Arabic words are stored character-reversed, the four options sit
# in a 2x2 grid (right column: أ then ج, left column: ب then د), and math operators/fraction parts
# land on their own line above the stem. Reading order therefore comes from word coordinates.
# The English section is left-to-right with A) B) C) D) markers, and its answer table puts the
# answer letters on a line above the question numbers.
#
#   python3 parse-encyclopedia.py /downloads/file-deddfd24.pdf --stats
#   python3 parse-encyclopedia.py /downloads/file-deddfd24.pdf --out /tmp/enc-questions.jsonl
import re, sys, json, subprocess, collections, html
sys.path.insert(0, '/downloads/recover')
import arabic_repair as ARR

PDF = sys.argv[1]
AR = r'[\u0600-\u06FF]'
LETTERS = {'أ': 'أ', 'ا': 'أ', 'ب': 'ب', 'ج': 'ج', 'د': 'د'}
ENG = {'A': 'أ', 'B': 'ب', 'C': 'ج', 'D': 'د'}
TF = {'صح': 'صح', 'خطأ': 'خطأ', 'خطا': 'خطأ'}

def load_pages(path):
    subprocess.run(['pdftotext', '-bbox', path, '/tmp/_enc.xml'], check=True)
    xml = open('/tmp/_enc.xml', encoding='utf-8').read()
    pages = []
    for body in re.findall(r'<page width="[\d.]+" height="[\d.]+">(.*?)</page>', xml, re.S):
        ws = []
        for xmin, ymin, xmax, ymax, t in re.findall(
                r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*?)</word>', body):
            ws.append((float(xmin), float(ymin), float(xmax), float(ymax), t))
        pages.append(ws)
    return pages

PUNCT = re.compile(r'^[\s\(\)\[\]\{\}\.,:;،؛«»\"\'\-\u2013\u2014/\\|_=+*<>~`]+$')

def fix(tok):
    if not re.search(AR, tok):
        return html.unescape(tok)
    return html.unescape(ARR.repair(ARR.unvisual(tok)))

def keep(tok):
    """Drop layout debris: bare brackets, quotes, dots, and single diacritics."""
    t = tok.strip()
    if not t or PUNCT.match(t):
        return False
    if len(t) == 1 and re.match(r'[\u064B-\u065F\u0670\u0640]', t):
        return False
    return True

def build_lines(ws, tol=3.0):
    rows = []
    for w in sorted(ws, key=lambda w: (w[1], -w[0])):
        if rows and abs(w[1] - rows[-1]['y']) <= tol:
            rows[-1]['w'].append(w)
        else:
            rows.append({'y': w[1], 'w': [w]})
    for r in rows:
        arab = sum(1 for w in r['w'] for ch in w[4] if re.search(AR, ch))
        latin = sum(1 for w in r['w'] for ch in w[4] if ch.isalpha() and not re.search(AR, ch))
        r['ltr'] = latin > arab
        r['w'].sort(key=lambda w: w[0] if r['ltr'] else -w[0])
        r['text'] = ' '.join(fix(w[4]) for w in r['w'])
        r['right'] = max(w[2] for w in r['w'])
        r['left'] = min(w[0] for w in r['w'])
    return rows

def is_num(tok):
    return bool(re.fullmatch(r'[\d]{1,4}', tok.strip('.')))

def letter_of(tok, ltr):
    t = tok.strip('()[].,:')
    if ltr:
        return ENG.get(t.upper()) if len(t) == 1 else None
    return LETTERS.get(t) if len(t) == 1 else None

def tf_of(tok):
    return TF.get(tok.strip('()[].,:'))

SUBJ_KEYS = [('الإنجليزية', 2), ('الانجليزية', 2), ('English', 2), ('الرياضيات', 3), ('الفيزياء', 4),
             ('الكيمياء', 5), ('الأعمال', 6), ('النفس', 7), ('البرمجة', 8), ('العربية', 1)]

def section_of(text):
    m = re.search(r'القسم\s*:?\s*([1-9])', text)
    if m and 1 <= int(m.group(1)) <= 8:
        return int(m.group(1))
    if 'القسم' in text or 'إجابات' in text:
        for k, v in SUBJ_KEYS:
            if k in text:
                return v
    return None

def parse_questions(pages, first_page, last_page):
    """Blocks per page, then options assigned to the nearest option marker by x, which covers both
    layouts the PDF uses: a 2x2 grid (أ/ب over ج/د) and one row of four."""
    qs, sec = [], 0
    for pno in range(first_page, last_page):
        lines = build_lines(pages[pno])
        for r in lines[:3]:
            s = section_of(r['text'])
            if s:
                sec = s
        blocks, cur = [], None
        for r in lines:
            if r['y'] < 38 or r['y'] > 800:
                continue
            toks = [fix(w[4]) for w in r['w']]
            qn = None
            if r['ltr']:
                if toks and is_num(toks[0]) and r['left'] < 90:
                    qn = int(toks[0].strip('.'))
            else:
                if toks and is_num(toks[0]) and r['right'] > 520:
                    qn = int(toks[0].strip('.'))
            if qn is not None and 1 <= qn <= 500:
                cur = {'subj': sec, 'n': qn, 'page': pno + 1, 'lines': [], 'ltr': r['ltr'], 'head': r}
                blocks.append(cur)
            elif cur is not None:
                cur['lines'].append(r)
        for b in blocks:
            qs.append(assemble(b))
    return qs


def assemble(b):
    head = b['head']
    q = {'subj': b['subj'], 'n': b['n'], 'page': b['page'], 'stem': [], 'opts': {}, 'sym': [], 'ltr': b['ltr']}
    stem_head = re.sub(r'^\s*[\d]{1,4}\s*[.:]?\s*', '', head['text'])
    q['stem'].append(' '.join(t for t in [fix(w[4]) for w in head['w']] if keep(t)))
    q['stem'][0] = re.sub(r'^[\d]{1,4}\s*[.:]?\s*', '', q['stem'][0])
    lines = b['lines']
    if b['ltr']:
        cur = None
        marks = []
        for r in lines:
            for w in r['w']:
                t = fix(w[4])
                m = ENG.get(t.strip('()').upper()) if re.fullmatch(r'[A-D]\)', t) else None
                if m:
                    cur = m
                    q['opts'].setdefault(m, [])
                    marks.append((m, (w[0] + w[2]) / 2))
                    continue
                if not keep(t):
                    continue
                if cur is None:
                    q['stem'].append(t)
                else:
                    q['opts'][cur].append(t)
        return q
    # RTL: a marker opens its option and the words to its left belong to it, until the next marker
    # on the same line. Lines without markers (wrapped option text) inherit the column they sit in.
    has_marks = any(letter_of(fix(w[4]), False) for r in lines for w in r['w'])
    if not has_marks:
        for r in lines:
            kept = [fix(w[4]) for w in r['w'] if keep(fix(w[4]))]
            if kept:
                q['stem'].append(' '.join(kept))
            if re.search(r'[=+\u2212\u00d7\u00f7\u00b2\u00b3\u221a\u222b\u00b1<>\u2264\u2265/\\]', r['text']) and len(r['text'].split()) <= 8:
                q['sym'].append(r['text'])
        return q
    prev = []
    seen_marker = False
    for r in lines:
        marks = []
        for w in r['w']:
            t = fix(w[4])
            m = letter_of(t, False)
            if m:
                marks.append((m, (w[0] + w[2]) / 2))
                q['opts'].setdefault(m, [])
        if not marks and not seen_marker:
            kept = [fix(w[4]) for w in r['w'] if keep(fix(w[4]))]
            if kept:
                q['stem'].append(' '.join(kept))
            if re.search(r'[=+\u2212\u00d7\u00f7\u00b2\u00b3\u221a\u222b\u00b1<>\u2264\u2265/\\]', r['text']) and len(r['text'].split()) <= 8:
                q['sym'].append(r['text'])
            continue
        if marks:
            seen_marker = True
        line_assign = []
        for w in r['w']:
            t = fix(w[4])
            if letter_of(t, False):
                continue
            if not keep(t):
                continue
            cx = (w[0] + w[2]) / 2
            if marks:
                right = [m for m in marks if m[1] > cx]
                opt = min(right, key=lambda m: m[1])[0] if right else min(marks, key=lambda m: m[1])[0]
            else:
                near = min(prev, key=lambda p: abs(p[0] - cx)) if prev else None
                if not near or abs(near[0] - cx) > 90:
                    q['stem'].append(t)
                    continue
                opt = near[1]
            q['opts'].setdefault(opt, []).append(t)
            line_assign.append((cx, opt))
        prev = line_assign or prev
    return q


DIA = re.compile(r'[\u064B-\u065F\u0670\u0640]')

def tidy(text):
    """Chrome splits a word around its diacritic («يُعد» -> «ُي عد»). Rejoin the pieces, then drop the
    diacritics: a study bank reads better unvocalised than with a vowel stranded mid-word."""
    toks = text.split()
    out = []
    i = 0
    while i < len(toks):
        t = toks[i]
        if t and re.match(r'^[\u064B-\u065F]', t) and len(DIA.sub('', t)) == 1:
            t = t[1:] + t[0]
        if len(DIA.sub('', t)) == 1 and re.fullmatch(r'[\u0600-\u06FF]', DIA.sub('', t)) and i + 1 < len(toks):
            nxt = toks[i + 1]
            if 1 <= len(DIA.sub('', nxt)) <= 4:
                merged = DIA.sub('', t + nxt)
                if ARR.norm(merged) in ARR.lex or len(DIA.sub('', nxt)) <= 2:
                    out.append(merged)
                    i += 2
                    continue
        out.append(t)
        i += 1
    return DIA.sub('', ' '.join(out))

def clean(q):
    stem = re.sub(r'\s+', ' ', ' '.join(q['stem'])).strip()
    stem = re.sub(r'\s*[.:]\s*$', '', stem).strip()
    opts = {}
    for k, v in q['opts'].items():
        t = re.sub(r'\s+', ' ', ' '.join(v)).strip()
        t = re.sub(r'^[()\[\].،:\s]+|[()\[\].،:\s]+$', '', t).strip()
        opts[k] = t
    stem = tidy(stem)
    opts = {k: tidy(v) for k, v in opts.items()}
    q['stem_clean'] = stem
    q['opts_clean'] = opts
    q['tf'] = bool(re.search(r'(صح|خطأ)\s*[و/،]?\s*(أو|أم)?\s*(صح|خطأ)', stem))
    if q['tf']:
        stem = re.sub(r'[\s\.]*[\[\]/]*\s*(صح|خطأ)\s*[و/،]?\s*(أو|أم)?\s*(صح|خطأ)\s*[\[\]/\.]*\s*$', '', stem).strip()
        stem = re.sub(r'[\s\.:،]+$', '', stem)
        q['stem_clean'] = stem
    vars_ = len(re.findall(r'(?<![\u0600-\u06FF])(س|ص|ع|أ|ب|ج|د|ك|ل|م|ن|هـ)(?![\u0600-\u06FF])', stem + ' ' + ' '.join(opts.values())))
    q['formula'] = bool(q['sym']) or bool(re.search(r'[²³√∫±×÷−]', stem + ' ' + ' '.join(opts.values()))) or vars_ >= 2
    blob = stem + ' ' + ' '.join(opts.values())
    words = re.findall(r'[\u0600-\u06FF]{3,}', blob)
    unk = [w for w in words if ARR.norm(w) not in ARR.lex]
    q['unk'] = round(len(unk) / max(1, len(words)), 3)
    q['unk_words'] = unk[:8]
    q['frag'] = bool(re.search(r'(^|\s)[\u064B-\u065F]', blob))
    return q

def parse_key(pages, first_page):
    """Answer appendix. Each entry is a number with its answer nearby: to its left in the Arabic
    tables, on the line above in the English ones. Answers are أ/ب/ج/د or صح/خطأ (or A-D)."""
    key = collections.defaultdict(dict)
    sec = 0
    for pno in range(first_page, len(pages)):
        lines = build_lines(pages[pno])
        for r in lines[:3]:
            s = section_of(r['text'])
            if s:
                sec = s
        nums, ans = [], []
        for r in lines:
            for w in r['w']:
                t = fix(w[4])
                cx = (w[0] + w[2]) / 2
                if is_num(t) and 1 <= int(t.strip('.')) <= 500:
                    nums.append((int(t.strip('.')), cx, r['y']))
                else:
                    m = LETTERS.get(t.strip('()[].,:')) or TF.get(t.strip('()[].,:'))
                    if not m:
                        m = ENG.get(t.strip('()[].,:').upper()) if len(t.strip('()[].,:')) == 1 else None
                    if m:
                        ans.append((m, cx, r['y']))
        for n, cx, cy in nums:
            best = None
            for m, ax, ay in ans:
                dy, dx = abs(ay - cy), abs(ax - cx)
                if dy <= 12 and dx <= 70:
                    d = dy * 10 + dx
                    if best is None or d < best[0]:
                        best = (d, m)
            if best and n not in key[sec]:
                key[sec][n] = best[1]
    return key

if __name__ == '__main__':
    pages = load_pages(PDF)
    key_page = None
    for i, p in enumerate(pages):
        for r in build_lines(p)[:6]:
            if 'ملحق الإجابات' in r['text']:
                key_page = i
                break
        if key_page is not None:
            break
    print('pages', len(pages), 'answers appendix starts at page', (key_page or 0) + 1)
    qs = [clean(q) for q in parse_questions(pages, 0, key_page or len(pages))]
    key = parse_key(pages, key_page or len(pages))
    print('questions parsed:', len(qs), 'unique (section,number):', len({(q['subj'], q['n']) for q in qs}))
    print('per section:', dict(sorted(collections.Counter(q['subj'] for q in qs).items())))
    four = [q for q in qs if len([o for o in q['opts_clean'].values() if len(o) > 0]) == 4]
    tf = [q for q in qs if q['tf']]
    keyed = [q for q in qs if q['subj'] and q['n'] in key.get(q['subj'], {})]
    ok4 = [q for q in four if key.get(q['subj'], {}).get(q['n']) in LETTERS.values()]
    oktf = [q for q in tf if key.get(q['subj'], {}).get(q['n']) in TF.values()]
    clean4 = [q for q in ok4 if not q['formula']]
    print('four non-empty options:', len(four))
    print('true/false style:', len(tf))
    print('key letters per section:', {s: len(v) for s, v in sorted(key.items())})
    print('four options + matching letter key:', len(ok4))
    print('T/F + صح/خطأ key:', len(oktf))
    print('four options + key + no stacked formula:', len(clean4))
    print('per section clean4:', dict(sorted(collections.Counter(q['subj'] for q in clean4).items())))
    print('per section ok4:', dict(sorted(collections.Counter(q['subj'] for q in ok4).items())))
    if '--out' in sys.argv:
        out = sys.argv[sys.argv.index('--out') + 1]
        with open(out, 'w', encoding='utf-8') as f:
            for q in qs:
                q['key'] = key.get(q['subj'], {}).get(q['n'])
                f.write(json.dumps(q, ensure_ascii=False) + '\n')
        print('wrote', out)
