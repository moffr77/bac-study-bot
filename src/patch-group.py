#!/usr/bin/env python3
# In groups, plain-text batch triggers must be clear: prefixed form, or send-verb + number + quiz word + subject.
# The loose forms (quiz word without a verb, bare verb + subject) stay for private chats only. Idempotent.
import sys
P = '/downloads/recover/worker.template.js'
s = open(P, encoding='utf-8').read()
if 'parseBatchGroup' in s:
    print('group trigger already applied'); sys.exit(0)
a = "function batchIntro("
assert s.count(a) == 1
s = s.replace(a, "function parseBatchGroup(text) {\n  const t = normAr(AR_DIGITS(text));\n  if (!SEND_VERB.test(t) || !QUIZ_WORD.test(t)) return null;\n  const r = resolveSubject(t);\n  if (!r.sid) return null;\n  const num = numIn(t);\n  return { count: num ? Math.min(BATCH_MAX, Math.max(1, Number(num[1]))) : BATCH_DEFAULT, sid: r.sid, lg: r.lg, natural: true };\n}\n" + a)
b = "const req = parseBatch(text) || parseBatchNatural(text) || parseBatchVerb(text);"
assert s.count(b) == 1
s = s.replace(b, "const req = msg.chat.type === 'private' ? (parseBatch(text) || parseBatchNatural(text) || parseBatchVerb(text)) : (parseBatch(text) || parseBatchGroup(text));")
h = "    if (!text.startsWith('/')) {\n      const req = msg.chat.type === 'private'"
assert s.count(h) == 1, ('hint anchor', s.count(h))
s = s.replace(h, "    if (msg.chat.type !== 'private' && /^(?:يا\\s+)?بكالوريا\\s*[؟?!.]*$/.test(normAr(text))) { await send(env, chat, 'أنا بوت مذاكرة البكالوريا. اكتب مثلًا: نزل 5 اسئله برمجه، أو /exam كيمياء 10، وأنزل استفتاء في المادة.', null, { reply_to_message_id: msg.message_id }); return new Response('ok'); }\n" + h)
open(P, 'w', encoding='utf-8').write(s); print('group trigger applied')
