#!/usr/bin/env python3
# /debug/state?chat= : shows the progress row as the Durable Object holds it and as D1 holds it,
# so a deploy can be checked without a phone. Behind the existing DEBUG_TOKEN gate.
import sys

P = '/downloads/recover/worker.template.js'
s = open(P, encoding='utf-8').read()
if "/debug/state'" in s:
    print('already patched'); sys.exit(0)

old = "      if (tok !== DEBUG_TOKEN) return new Response('forbidden', { status: 403 });\n"
assert s.count(old) == 1
new = old + """      if (durl.pathname === '/debug/state') {
        const chat = durl.searchParams.get('chat') || '';
        let dor = null, d1r = null, doErr = null;
        try {
          const stub = env.PROG.get(env.PROG.idFromName(String(chat)));
          const r = await stub.fetch('https://prog/state?chat=' + encodeURIComponent(chat));
          const j = await r.json();
          dor = (j && j.row) || null;
        } catch (e) { doErr = String(e).slice(0, 140); }
        try { d1r = await env.DB.prepare('SELECT * FROM u WHERE chat=?').bind(String(chat)).first(); }
        catch (e) { d1r = { err: String(e).slice(0, 140) }; }
        return Response.json({ ok: true, chat, do: dor, d1: d1r, doErr }, { headers: { 'cache-control': 'no-store' } });
      }
"""
s = s.replace(old, new)

# also accept /debug/state in the pathname allow-list that precedes the token check
import re
m = re.search(r"if \(durl\.pathname === '/debug/q'[^\n]*?\) \{", s)
assert m, 'allow-list'
line = m.group(0)
if "/debug/state'" not in line:
    s = s.replace(line, line.replace("if (durl.pathname === '/debug/q'", "if (durl.pathname === '/debug/state' || durl.pathname === '/debug/q'", 1))

open(P, 'w', encoding='utf-8').write(s)
print('patched: /debug/state shows the DO row and the D1 row side by side')
