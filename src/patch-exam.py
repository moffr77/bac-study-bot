#!/usr/bin/env python3
# /exam [subject] [count] -> same batch path as the natural-language trigger, but a slash command works in groups
# even when the bot is not admin (Telegram privacy mode delivers commands to bots). Idempotent.
import sys
P = '/downloads/recover/worker.template.js'
s = open(P, encoding='utf-8').read()
if "cmd === '/exam'" in s:
    print('exam command already applied'); sys.exit(0)
a = "    else if (cmd === '/progress') await onProgress(env, chat);"
assert s.count(a) == 1, ('cmd anchor', s.count(a))
s = s.replace(a, a + "\n    else if (cmd === '/exam' || cmd === '/test') { const rest = text.replace(/^\\S+\\s*/, ''); const req = parseBatch('بكالوريا نزل ' + rest) || { count: BATCH_DEFAULT, sid: null, lg: null, natural: false }; await handleBatch(env, msg, req); }")
b = "'الأوامر: /start تختار مسارك، /quiz سؤال، /progress نتيجتك، /subjects تغير المادة.\\n' +"
assert s.count(b) == 1, ('caps anchor', s.count(b))
s = s.replace(b, "'الأوامر: /start تختار مسارك، /quiz سؤال، /progress نتيجتك، /subjects تغير المادة، /exam مادة عدد (مثال: /exam كيمياء 10) ينزل استفتاء في الجروب.\\n' +")
open(P, 'w', encoding='utf-8').write(s); print('exam command applied')
