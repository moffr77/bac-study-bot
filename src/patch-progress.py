#!/usr/bin/env python3
# Progress that survives a D1 outage: one Durable Object per chat owns the student's row.
# The DO keeps it in SQLite storage (durable, its own daily quota) and writes D1 itself, retrying
# with an alarm while D1 is unavailable. The worker reads and writes the DO, so a message makes
# no D1 read at all once the chat has a row there.
import sys

P = '/downloads/recover/worker.template.js'
s = open(P, encoding='utf-8').read()
if 'export class Prog' in s:
    print('already patched'); sys.exit(0)

# 1. read state from the Durable Object first, D1 only as a fallback (new chat, or DO unreachable)
old_get = """  let row = null;
  if (!dbOff()) {
    try { row = await env.DB.prepare('SELECT * FROM u WHERE chat=?').bind(key).first(); dbOk(); }
    catch (e) { dbFail(); }
  }"""
new_get = """  let row = null;
  if (env.PROG) {
    try {
      const stub = env.PROG.get(env.PROG.idFromName(key));
      const r = await stub.fetch('https://prog/state?chat=' + encodeURIComponent(key), { signal: AbortSignal.timeout(4000) });
      if (r && r.ok) { const j = await r.json(); if (j && j.row) row = j.row; }
    } catch (e) {}
  }
  if (!row && !dbOff()) {
    try { row = await env.DB.prepare('SELECT * FROM u WHERE chat=?').bind(key).first(); dbOk(); }
    catch (e) { dbFail(); }
  }"""
assert s.count(old_get) == 1, 'getState block'
s = s.replace(old_get, new_get)

# 2. write through the Durable Object; it owns the D1 write and retries it while D1 is down
old_put = """async function putState(env, chat, st) {
  if (dbOff()) return;
  try { await putStateNow(env, chat, st); dbOk(); } catch (e) { dbFail(); }
}"""
new_put = """async function putState(env, chat, st) {
  if (env.PROG) {
    try {
      const stub = env.PROG.get(env.PROG.idFromName(String(chat)));
      const r = await stub.fetch('https://prog/save?chat=' + encodeURIComponent(String(chat)), {
        method: 'POST', body: JSON.stringify(stateRow(st)), signal: AbortSignal.timeout(4000),
      });
      if (r && r.ok) return;
    } catch (e) {}
  }
  if (dbOff()) return;
  try { await putStateNow(env, chat, st); dbOk(); } catch (e) { dbFail(); }
}
function stateRow(st) {
  return { track: st.track || null, spec: st.spec || null, sub: st.sub || null, seen: b64(st.bits), r: st.right, w: st.wrong, aid: st.aid || null, ain: st.ain || 0, gm: st.gm || 0, bt: st.bt || 0 };
}
const U_SQL = 'INSERT INTO u(chat,track,spec,sub,seen,r,w,aid,ain,gm,bt,ts) VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ' +
  'ON CONFLICT(chat) DO UPDATE SET track=excluded.track,spec=excluded.spec,sub=excluded.sub,seen=excluded.seen,r=excluded.r,w=excluded.w,aid=excluded.aid,ain=excluded.ain,gm=excluded.gm,bt=excluded.bt,ts=excluded.ts';"""
assert s.count(old_put) == 1, 'putState block'
s = s.replace(old_put, new_put)

# 3. the Durable Object itself, appended after the worker's default export
do_class = """
// ---------- progress that outlives D1: one Durable Object per chat ----------
// Storage is the source of truth while D1 is unavailable; D1 is the archive the DO keeps in sync.
export class Prog {
  constructor(state, env) { this.state = state; this.env = env; }
  async fetch(req) {
    const u = new URL(req.url);
    const chat = u.searchParams.get('chat') || '';
    try {
      if (u.pathname === '/save') {
        const row = await req.json();
        await this.state.storage.put('s', { chat, row });
        const synced = await this.flush(chat, row);
        return Response.json({ ok: true, synced });
      }
      const s = await this.state.storage.get('s');
      return Response.json({ ok: true, row: (s && s.row) || null });
    } catch (e) {
      return Response.json({ ok: false, err: String(e).slice(0, 120) }, { status: 500 });
    }
  }
  async flush(chat, row) {
    try {
      await this.env.DB.prepare(U_SQL).bind(String(chat), row.track || null, row.spec || null, row.sub || null,
        row.seen || '', row.r || 0, row.w || 0, row.aid || null, row.ain || 0, row.gm || 0, row.bt || 0, Date.now()).run();
      return true;
    } catch (e) {
      try { await this.state.storage.setAlarm(Date.now() + 120000); } catch (e2) {}
      return false;
    }
  }
  async alarm() {
    const s = await this.state.storage.get('s');
    if (!s || !s.row || !s.chat) return;
    const ok = await this.flush(s.chat, s.row);
    if (!ok) { try { await this.state.storage.setAlarm(Date.now() + 600000); } catch (e) {} }
  }
}
"""
s = s.rstrip('\n') + '\n' + do_class
open(P, 'w', encoding='utf-8').write(s)
print('patched: per-chat Durable Object owns progress, D1 is the archive it retries')
