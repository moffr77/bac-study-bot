#!/usr/bin/env python3
# Adds the third web-app button (APK hub) to the start keyboard. Idempotent.
# Adds a third web-app button (the APK hub). The other two
# buttons keep their URLs (emtehen = quiz web app, bakaloria = chat app).
import sys

P = '/downloads/recover/worker.template.js'
s = open(P, encoding='utf-8').read()

if "APK_URL" in s:
    print('web-app button already applied')
    sys.exit(0)

a = "const EXAM_URL = 'https://emtehen.mofarag.workers.dev';"
assert s.count(a) == 1, ('EXAM_URL anchor', s.count(a))
s = s.replace(a, a + "\nconst APK_URL = 'https://apk.mofarag.workers.dev';")

b = "[[{ text: 'تطبيق بكالوريا 📱', url: APP_URL }, { text: 'امتحن نفسك 📝', url: EXAM_URL }]]"
assert s.count(b) == 1, ('keyboard row anchor', s.count(b))
s = s.replace(b, "[[{ text: 'تطبيق بكالوريا 📱', url: APP_URL }, { text: 'امتحن نفسك 📝', url: EXAM_URL }, { text: 'تطبيقات بكالوريا 📥', url: APK_URL }]]")

open(P, 'w', encoding='utf-8').write(s)
print('web-app button applied', len(s), 'chars')
