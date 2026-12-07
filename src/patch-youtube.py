#!/usr/bin/env python3
# Adds the YouTube channel link to the /start keyboard (own row) and the help text. Idempotent.
import sys
P = '/downloads/recover/worker.template.js'
s = open(P, encoding='utf-8').read()
if 'YT_URL' in s:
    print('youtube link already applied'); sys.exit(0)
a = "const APK_URL = 'https://apk.mofarag.workers.dev';"
assert s.count(a) == 1, ('APK anchor', s.count(a))
s = s.replace(a, a + "\nconst YT_URL = 'https://www.youtube.com/@%D8%A8%D9%83%D8%A7%D9%84%D9%88%D8%B1%D9%8A%D8%A7-%D8%B56%D8%B3';")
b = "{ text: 'تطبيقات بكالوريا 📥', url: APK_URL }]]"
assert s.count(b) == 1, ('kb anchor', s.count(b))
s = s.replace(b, "{ text: 'تطبيقات بكالوريا 📥', url: APK_URL }], [{ text: 'قناة اليوتيوب ▶️', url: YT_URL }]]")
c = "'📝 امتحن نفسك (اختبار ذاتي): ' + EXAM_URL;"
assert s.count(c) == 1, ('caps anchor', s.count(c))
s = s.replace(c, "'📝 امتحن نفسك (اختبار ذاتي): ' + EXAM_URL + '\\n' +\n  '▶️ قناتنا على يوتيوب: ' + YT_URL;")
open(P, 'w', encoding='utf-8').write(s); print('youtube link applied')
