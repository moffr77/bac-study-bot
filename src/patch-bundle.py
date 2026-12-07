import sys

P = '/downloads/recover/worker.template.js'
s = open(P, encoding='utf-8').read()

if 'bundleRetrieve' in s:
    print('already applied')
    sys.exit(0)

FUNCS = r'''
// ---------- bundle-side grounding: the book text ships inside the worker, so the tutor never needs D1 ----------
function bundleCandidates(toks) {
  if (typeof CH_TOK === 'undefined' || !toks || !toks.length) return null;
  const cand = new Set();
  for (const t of toks) { const list = CH_TOK[t]; if (list) for (const i of list) cand.add(i); }
  return cand;
}
function bundleScore(sid, toks, need) {
  const cand = bundleCandidates(toks);
  if (!cand || !cand.size) return [];
  const scored = [];
  for (const i of cand) {
    if (CH_SID[i] !== sid) continue;
    const txt = CH_TXT[i][2];
    const nt = normTxt(txt);
    let hit = 0;
    for (const t of toks) if (nt.includes(t)) hit++;
    if (hit >= need) scored.push({ i, hit });
  }
  scored.sort((a, b) => b.hit - a.hit || a.i - b.i);
  return scored;
}
function bundleRow(i) {
  return { id: i, book: CH_BOOK[CH_TXT[i][0]] || '', page: CH_TXT[i][1], text: CH_TXT[i][2] };
}
function bundleRetrieve(sid, toks) {
  const need = toks && toks.length >= 3 ? 2 : 1;
  return bundleScore(sid, toks, need).slice(0, 4).map(x => bundleRow(x.i));
}
function bundleChunks(sid, toks, limit) {
  return bundleScore(sid, toks, 1).slice(0, limit || 24).map(x => bundleRow(x.i));
}

'''

anchor = 'async function retrieve(env, sid, toks) {'
assert s.count(anchor) == 1, ('retrieve anchor', s.count(anchor))
s = s.replace(anchor, FUNCS.lstrip('\n') + anchor)

a = '  if (!toks.length || dbOff()) return [];'
assert s.count(a) == 1, ('retrieve guard', s.count(a))
s = s.replace(a, '  if (!toks.length) return [];\n  if (dbOff()) return bundleRetrieve(sid, toks);')

b = '  } catch { return []; }\n  const need = toks.length >= 3 ? 2 : 1;'
assert s.count(b) == 1, ('retrieve catch', s.count(b))
s = s.replace(b, '  } catch { return bundleRetrieve(sid, toks); }\n  const need = toks.length >= 3 ? 2 : 1;')

c = '  return scored.slice(0, 4).map(x => x.r);'
assert s.count(c) == 1, ('retrieve return', s.count(c))
s = s.replace(c, '  const top = scored.slice(0, 4).map(x => x.r);\n  return top.length ? top : bundleRetrieve(sid, toks);')

d = '  const need = 1;\n  const scored = [];'
assert s.count(d) == 1, ('exChunks need', s.count(d))
s = s.replace(d, '  if (!rows.length) return bundleChunks(sid, toks, 24);\n  const need = 1;\n  const scored = [];')

open(P, 'w', encoding='utf-8').write(s)
print('bundle grounding applied', len(s), 'chars')
