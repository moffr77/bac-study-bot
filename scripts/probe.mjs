// Post-build probe on a REAL built bundle: no D1, no network.
// usage: node probe.mjs dist/worker.js [count]
// Checks: every probed question loads from the bundle, its key is an Arabic letter that is one of
// its own options (never Latin), a quote or the book fallback exists, and the photo path
// (findQuestion on the stem) resolves to that question or to one with an identical token set.
import fs from 'node:fs';
const file = process.argv[2] || '/downloads/recover/dist/worker.js';
const want = Number(process.argv[3] || 15);
const src = fs.readFileSync(file, 'utf8');
const probePath = '/tmp/probe-' + Date.now() + '.mjs';
fs.writeFileSync(probePath, src + '\nexport { loadQ, findQuestion, INDEX, BANK, NBITS, tokensOf };\n');
const W = await import(probePath);
const AR = /^[\u0600-\u06FF]$/;
const LATIN = /[A-Za-z]/;
const tokSet = t => [...new Set(W.tokensOf(String(t || '')))].filter(x => x.length >= 3).sort().join('|');
const all = Object.values(W.INDEX).flat();
const env = {};
let bad = [], ambiguous = [], checked = 0, exact = 0, sibling = 0, latin = 0, noQuote = 0;
const seen = new Set();
while (checked < want && seen.size < all.length) {
  const n = all[Math.floor(Math.random() * all.length)];
  if (seen.has(n)) continue;
  seen.add(n);
  const q = W.loadQ(env, n);
  checked++;
  if (!q) { bad.push(n + ': loadQ returned null'); continue; }
  const letters = (q.o || []).map(o => o.l);
  if (!q.q || letters.length < 2) { bad.push(n + ': empty stem or options'); continue; }
  if (!AR.test(String(q.k || '').trim())) { bad.push(n + ': key is not a single Arabic letter (' + q.k + ')'); continue; }
  if (!letters.includes(String(q.k).trim())) { bad.push(n + ': key is not one of the question own options'); continue; }
  if (LATIN.test(String(q.k))) latin++;
  if (!String(q.qt || '').trim()) noQuote++;
  const f = await W.findQuestion(env, q.q);
  if (f && f.n === n) exact++;
  else if (f && tokSet(f.q) === tokSet(q.q)) { sibling++; ambiguous.push(n + '->' + f.n); }
  else bad.push(n + ': findQuestion returned ' + (f ? f.n : 'null'));
}
const out = {
  file, bytes: fs.statSync(file).size, subjects: Object.keys(W.INDEX).length,
  servable: all.length, bank: Object.keys(W.BANK).length, nbits: W.NBITS,
  probed: checked, exact_self_match: exact, identical_token_set: sibling,
  no_quote: noQuote, latin_keys: latin,
  ambiguous: ambiguous.slice(0, 10), bad,
  ok: bad.length === 0
};
console.log(JSON.stringify(out, null, 1));
if (!out.ok) process.exit(1);
