import re, sys

SRC = '/downloads/recover/worker-v7w.js'
OUT = '/downloads/recover/worker.template.js'
s = open(SRC, encoding='utf-8').read()
orig = s

def rep(old, new, n=1, label=''):
    global s
    c = s.count(old)
    if c != n:
        print(f'FAIL [{label}]: found {c} expected {n}')
        sys.exit(1)
    s = s.replace(old, new)
    print(f'ok   [{label}]')

m = re.search(r'^const INDEX = .*;$', s, re.M)
assert m, 'INDEX line not found'
s = s[:m.start()] + '__DATA_BLOCK__' + s[m.end():]
print('ok   [INDEX->placeholder]')
rep('const NBITS = 7287;\n', '', 1, 'NBITS removed')

rep("// ---------- user state (D1, one row per chat: one read in, one write per answer) ----------",
    "// ---------- D1 circuit breaker: after 3 failures skip D1 for 60s (quality degrades, never an error) ----------\n"
    "let DB_OFF_UNTIL = 0, DB_FAILS = 0;\n"
    "const dbOff = () => Date.now() < DB_OFF_UNTIL;\n"
    "function dbFail() { if (++DB_FAILS >= 3) { DB_OFF_UNTIL = Date.now() + 60000; DB_FAILS = 0; } }\n"
    "function dbOk() { DB_FAILS = 0; }\n\n"
    "// ---------- user state (D1, one row per chat: one read in, one write per answer) ----------",
    1, 'breaker decl')

rep("  let row = null;\n  try { row = await env.DB.prepare('SELECT * FROM u WHERE chat=?').bind(key).first(); } catch {}",
    "  let row = null;\n"
    "  if (!dbOff()) {\n"
    "    try { row = await env.DB.prepare('SELECT * FROM u WHERE chat=?').bind(key).first(); dbOk(); }\n"
    "    catch (e) { dbFail(); }\n"
    "  }",
    1, 'getState')

rep("async function putState(env, chat, st) {\n  await env.DB.prepare(",
    "async function putState(env, chat, st) {\n"
    "  if (dbOff()) return;\n"
    "  try { await putStateNow(env, chat, st); dbOk(); } catch (e) { dbFail(); }\n"
    "}\n"
    "async function putStateNow(env, chat, st) {\n  await env.DB.prepare(",
    1, 'putState')

rep("  const [d, f] = await Promise.all([env.QUIZ.get('dis2', 'json'), env.QUIZ.get('fix2', 'json')]);\n"
    "  MODS = { dis: d || {}, fix: f || {} }; MODS_AT = Date.now();\n"
    "  return MODS;",
    "  try {\n"
    "    const [d, f] = await Promise.all([env.QUIZ.get('dis2', 'json'), env.QUIZ.get('fix2', 'json')]);\n"
    "    MODS = { dis: d || {}, fix: f || {} };\n"
    "  } catch (e) { MODS = { dis: {}, fix: {} }; }\n"
    "  MODS_AT = Date.now();\n"
    "  return MODS;",
    1, 'getMods')

rep("async function loadQ(env, n) {\n"
    "  const r = await env.DB.prepare('SELECT n,id,data,k,ev,qt FROM q WHERE n=?').bind(n).first();\n"
    "  if (!r) return null;\n"
    "  const d = JSON.parse(r.data);\n"
    "  return Object.assign(d, { n: r.n, id: r.id, k: r.k, ev: r.ev, qt: r.qt });\n"
    "}",
    "function loadQ(env, n) {\n"
    "  const q = BANK[n];\n"
    "  return q ? Object.assign({}, q) : null;\n"
    "}",
    1, 'loadQ')

rep("  const ck = 'ex:' + q.id;",
    "  return 'NO_TEXT';\n  const ck = 'ex:' + q.id;",
    1, 'explainFor guard')

# explanation must not depend on src: any row without a stored key explanation gets its quote
rep("if (!key.explanation && q.src === 'app') {",
    "if (!key.explanation) {",
    1, 'onAnswer explanation condition')

rep("async function findQuestion(env, text) {\n"
    "  const toks = [...new Set(tokensOf(text))].filter(t => t.length >= 3);\n"
    "  if (toks.length < 2) return null;\n"
    "  const rows = (await env.DB.prepare('SELECT n,id,data FROM q').all()).results || [];\n"
    "  let best = null;\n"
    "  for (const r of rows) {\n"
    "    let q; try { q = JSON.parse(r.data); } catch { continue; }\n"
    "    const qt = new Set(tokensOf(q.q));\n"
    "    let hit = 0;\n"
    "    for (const t of toks) if (qt.has(t)) hit++;\n"
    "    const score = hit / Math.max(3, Math.min(toks.length, qt.size));\n"
    "    if (score >= 0.55 && (!best || score > best.score)) best = { score, q: Object.assign({}, q, { n: r.n, id: r.id }) };\n"
    "  }\n"
    "  return best ? best.q : null;\n"
    "}",
    "async function findQuestion(env, text) {\n"
    "  const toks = [...new Set(tokensOf(text))].filter(t => t.length >= 3);\n"
    "  if (toks.length < 2) return null;\n"
    "  const hits = Object.create(null);\n"
    "  for (const t of toks) {\n"
    "    const arr = TOK[t];\n"
    "    if (!arr) continue;\n"
    "    for (let i = 0; i < arr.length; i++) hits[arr[i]] = (hits[arr[i]] || 0) + 1;\n"
    "  }\n"
    "  let best = null, bestScore = 0;\n"
    "  for (const key in hits) {\n"
    "    const n = Number(key);\n"
    "    const cnt = TOK_COUNT[n] || 1;\n"
    "    const score = hits[key] / Math.max(3, Math.min(toks.length, cnt));\n"
    "    if (score >= 0.55 && score > bestScore) { bestScore = score; best = n; }\n"
    "  }\n"
    "  return best === null ? null : loadQ(env, best);\n"
    "}",
    1, 'findQuestion')

rep("async function retrieve(env, sid, toks) {\n  if (!toks.length) return [];",
    "async function retrieve(env, sid, toks) {\n  if (!toks.length || dbOff()) return [];",
    1, 'retrieve gate')


# handleBatch: questions come from the bundle, not D1
rep("  const marks = picked.map(() => '?').join(',');\n"
    "  const rows = (await env.DB.prepare(`SELECT n,id,data,k,ev,qt FROM q WHERE n IN (${marks})`).bind(...picked).all()).results || [];\n"
    "  const qs = rows.map(r => Object.assign(JSON.parse(r.data), { n: r.n, id: r.id, k: r.k, ev: r.ev, qt: r.qt }));",
    "  const qs = picked.map(n => loadQ(env, n)).filter(Boolean);",
    1, 'handleBatch from bundle')

# "next question" button carries the subject so it works even when D1 state is down
rep("kb.push([{ text: 'سؤال تاني', callback_data: 'n' }]);",
    "kb.push([{ text: 'سؤال تاني', callback_data: 'n:' + q.sid + '|' + (q.lg || 'ar') }]);",
    1, 'next button carries subject')
rep("const next = [[{ text: 'سؤال تاني', callback_data: 'n' }, { text: 'غير المادة', callback_data: 'subs' }]];",
    "const next = [[{ text: 'سؤال تاني', callback_data: 'n:' + q.sid + '|' + (q.lg || 'ar') }, { text: 'غير المادة', callback_data: 'subs' }]];",
    1, 'answer next button')
rep("      else if (data === 'n') { const st = await getState(env, chat); await serveQuestion(env, chat, st); }",
    "      else if (data === 'n' || data.startsWith('n:')) { const st = await getState(env, chat); if (data.startsWith('n:') && INDEX[data.slice(2)]) st.sub = data.slice(2); await serveQuestion(env, chat, st); }",
    1, 'n: callback')

# tutor (free question): D1 only through the breaker; a clear degraded message instead of "not in the book"
rep("  const hit = await env.DB.prepare('SELECT a FROM qa WHERE k=?').bind(ckey).first().catch(() => null);\n  const again",
    "  let hit = null;\n  if (!dbOff()) { try { hit = await env.DB.prepare('SELECT a FROM qa WHERE k=?').bind(ckey).first(); dbOk(); } catch (e) { dbFail(); } }\n  const again",
    1, 'onAsk qa read')
rep("  const chunks = await retrieve(env, sid, toks);\n  if (!chunks.length) return send(env, chat, NOT_IN_BOOK, noBook);",
    "  if (dbOff()) return send(env, chat, 'الأسئلة الحرة واقفة مؤقتًا. كمّل امتحانات: دوس /quiz.', [[{ text: 'امتحنّي', callback_data: 'n:' + st.sub }]]);\n  const chunks = await retrieve(env, sid, toks);\n  if (!chunks.length) return send(env, chat, NOT_IN_BOOK, noBook);",
    1, 'onAsk degraded message')
rep("  await env.DB.prepare('INSERT OR REPLACE INTO qa(k,a,ts) VALUES(?,?,?)').bind(ckey, final, Date.now()).run().catch(() => {});",
    "  if (!dbOff()) { try { await env.DB.prepare('INSERT OR REPLACE INTO qa(k,a,ts) VALUES(?,?,?)').bind(ckey, final, Date.now()).run(); } catch (e) { dbFail(); } }",
    1, 'onAsk qa write')

open(OUT, 'w', encoding='utf-8').write(s)
print('template written', len(s), 'bytes; delta', len(s) - len(orig))
