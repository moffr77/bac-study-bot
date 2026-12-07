#!/usr/bin/env python3
# Arabic number words in batch requests ("سؤالين", "تلات اسئله") + a usage hint for a bare "يا بكالوريا" in a group. Idempotent.
import sys
P = '/downloads/recover/worker.template.js'
s = open(P, encoding='utf-8').read()
if 'function numIn(' in s:
    print('numwords already applied'); sys.exit(0)
a = "const NUM_IN = /(?:^|\\s)(\\d{1,3})(?!\\d)/;"
assert s.count(a) == 1, ('NUM_IN', s.count(a))
s = s.replace(a, a + """
const NUM_WORDS = { 'سؤالين': 2, 'سؤالان': 2, 'اتنين': 2, 'اثنين': 2, 'اثنان': 2, 'ثلاث': 3, 'ثلاثه': 3, 'تلات': 3, 'تلاته': 3, 'اربع': 4, 'اربعه': 4, 'خمس': 5, 'خمسه': 5, 'ست': 6, 'سته': 6, 'سبع': 7, 'سبعه': 7, 'تمان': 8, 'تمانيه': 8, 'ثمان': 8, 'ثمانيه': 8, 'تسع': 9, 'تسعه': 9, 'عشر': 10, 'عشره': 10 };
function numIn(t) {
  const m = NUM_IN.exec(t);
  if (m) return m;
  for (const w of String(t).split(/\\s+/)) if (Object.prototype.hasOwnProperty.call(NUM_WORDS, w)) return [w, String(NUM_WORDS[w])];
  return null;
}""")
n0 = s.count("NUM_IN.exec(rest)") + s.count("NUM_IN.exec(t)")
s = s.replace("const num = NUM_IN.exec(rest);", "const num = numIn(rest);").replace("const num = NUM_IN.exec(t);", "const num = numIn(t);")
assert s.count("NUM_IN.exec(") == 1, ('left', s.count("NUM_IN.exec("))
q = "(?:سؤال|سؤالين|اسئله|"
assert s.count(q) == 1, ('QUIZ_WORD', s.count(q))
s = s.replace(q, "(?:سؤال|سؤالين|سؤالان|اسئله|")
open(P, 'w', encoding='utf-8').write(s); print('numwords applied', n0)
