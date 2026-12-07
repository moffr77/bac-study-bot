#!/usr/bin/env python3
# D1-free free-text: when the D1 breaker is open the bot has no per-chat state, so instead of asking the
# student to pick a subject first, answer from the whole bundle and name the book it used.
import sys

P = '/downloads/recover/worker.template.js'
s = open(P, encoding='utf-8').read()
if 'bundleScoreAny' in s:
    print('already patched'); sys.exit(0)

anchor = "function bundleRow(i) {"
assert s.count(anchor) == 1
helper = """function bundleScoreAny(toks, need) {
  const cand = bundleCandidates(toks);
  if (!cand || !cand.size) return [];
  const scored = [];
  for (const i of cand) {
    const nt = normTxt(CH_TXT[i][2]);
    let hit = 0;
    for (const t of toks) if (nt.includes(t)) hit++;
    if (hit >= need) scored.push({ i, hit });
  }
  scored.sort((a, b) => b.hit - a.hit || a.i - b.i);
  return scored;
}
"""
s = s.replace(anchor, helper + anchor)

old_head = """  const st = await getState(env, chat);
  if (!st.sub) {
    return send(env, chat, 'اختار مادة الأول من /subjects وبعدين اسألني في منهجها. للدردشة الحرة: ' + APP_URL,"""
new_head = """  const st = await getState(env, chat);
  if (!st.sub && !dbOff()) {
    return send(env, chat, 'اختار مادة الأول من /subjects وبعدين اسألني في منهجها. للدردشة الحرة: ' + APP_URL,"""
assert s.count(old_head) == 1, 'head'
s = s.replace(old_head, new_head)

old_sid = "  const sid = st.sub.split('|')[0];"
new_sid = "  const sid = st.sub ? st.sub.split('|')[0] : null;"
assert s.count(old_sid) == 1, 'sid'
s = s.replace(old_sid, new_sid)

old_chunks = "  const chunks = await retrieve(env, sid, toks);"
new_chunks = ("  const chunks = sid ? await retrieve(env, sid, toks)\n"
              "    : bundleScoreAny(toks, toks.length >= 3 ? 2 : 1).slice(0, 4).map(x => bundleRow(x.i));")
assert s.count(old_chunks) == 1, 'chunks'
s = s.replace(old_chunks, new_chunks)

open(P, 'w', encoding='utf-8').write(s)
print('patched: free-text answers from the whole bundle when D1 is out and no subject is known')
