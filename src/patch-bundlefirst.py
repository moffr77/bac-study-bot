#!/usr/bin/env python3
# Make the bundle the first source for free-text grounding and stop blocking free-text when D1 trips.
# D1 stays the durable store for per-student progress, but nothing on the question/answer/explain path
# needs it any more.
import sys

P = '/downloads/recover/worker.template.js'
s = open(P, encoding='utf-8').read()
if 'BUNDLE_FIRST' in s:
    print('already patched'); sys.exit(0)

# 1) retrieve(): answer from the bundle first; only touch D1 when the bundle has nothing for that subject
old_ret = """async function retrieve(env, sid, toks) {
  if (!toks.length) return [];
  if (dbOff()) return bundleRetrieve(sid, toks);"""
new_ret = """async function retrieve(env, sid, toks) {
  if (!toks.length) return [];
  // BUNDLE_FIRST: the bundle holds every passage we have, so try it before any D1 read.
  const bundled = bundleRetrieve(sid, toks);
  if (bundled && bundled.length) return bundled;
  if (dbOff()) return [];"""
assert s.count(old_ret) == 1
s = s.replace(old_ret, new_ret)

# 2) onAsk(): a D1 outage must not stop free-text questions; the bundle path carries them
old_block = """  if (dbOff()) return send(env, chat, 'الأسئلة الحرة واقفة مؤقتًا. كمّل امتحانات: دوس /quiz.', [[{ text: 'امتحنّي', callback_data: 'n:' + st.sub }]]);
"""
assert s.count(old_block) == 1
s = s.replace(old_block, "")

open(P, 'w', encoding='utf-8').write(s)
print('patched: bundle-first retrieval, free-text no longer blocked by a D1 outage')
