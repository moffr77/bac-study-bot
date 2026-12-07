#!/usr/bin/env python3
# /debug/answer?chat=&n=&i= : runs one grading exactly as a button tap does, without Telegram and
# without the channel gate, so a deploy can be verified from outside. Behind DEBUG_TOKEN.
import sys, re

P = '/downloads/recover/worker.template.js'
s = open(P, encoding='utf-8').read()
if "/debug/answer'" in s:
    print('already patched'); sys.exit(0)

old = """      if (durl.pathname === '/debug/state') {"""
assert s.count(old) == 1
new = """      if (durl.pathname === '/debug/answer') {
        const chat = Number(durl.searchParams.get('chat') || 0);
        const n = Number(durl.searchParams.get('n') || 0);
        const i = Number(durl.searchParams.get('i') || 0);
        if (!chat || !n) return Response.json({ ok: false, err: 'chat and n required' }, { status: 400 });
        try { await onAnswer(env, chat, n, i); } catch (e) { return Response.json({ ok: false, err: String(e).slice(0, 140) }, { status: 500 }); }
        return Response.json({ ok: true, chat, n, i }, { headers: { 'cache-control': 'no-store' } });
      }
""" + old
s = s.replace(old, new)

m = re.search(r"if \(durl\.pathname === '/debug/state' \|\| durl\.pathname === '/debug/q'[^\n]*?\) \{", s)
if m:
    line = m.group(0)
    s = s.replace(line, line.replace("if (durl.pathname === '/debug/state'", "if (durl.pathname === '/debug/answer' || durl.pathname === '/debug/state'", 1))

open(P, 'w', encoding='utf-8').write(s)
print('patched: /debug/answer grades one question without Telegram or the gate')
