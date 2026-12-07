// Build the single-file worker from the template + a D1 dump + the chunk index.
//   node build.mjs --dump dump.jsonl --chunks chunks.jsonl --out dist/worker.js
// dump rows:   {"n":0,"id":"...","data":"{...}","k":"أ","ev":"...","qt":"..."}
// chunk rows:  {"book":"...","subject":"chem","language":"ar","part":1,"page":12,"text":"..."}
import fs from 'node:fs';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, v, i, arr) => {
  if (v.startsWith('--')) a.push([v.slice(2), arr[i + 1]]);
  return a;
}, []));
const DUMP = args.dump, CHUNKS = args.chunks, OUT = args.out || 'dist/worker.js', TEMPLATE = args.template || '/downloads/recover/worker.template.js';
if (!DUMP || !CHUNKS) { console.error('usage: node build.mjs --dump d.jsonl --chunks c.jsonl [--out dist/worker.js]'); process.exit(2); }

const EXB = args['exclude-book'];
if (EXB === undefined) { console.error('REFUSING: pass --exclude-book <regex matching booklet book names> (or the word none). Booklets must never enter the grounding index. List book names first: jq -r .book chunks.jsonl | sort -u'); process.exit(2); }
const EXRE = EXB === 'none' ? null : new RegExp(EXB, 'i');
const chunkSid = c => String(c.subject ?? c.sid ?? '');
const chunkSidLg = c => { const b = chunkSid(c); return b.includes('|') ? b : b + '|' + (c.language || 'ar'); };
const PART = args.part && args.part !== 'all' ? Number(args.part) : null;
const MERGE = args.merge && args.merge !== 'none' ? String(args.merge).split(',').map(x => x.trim()).filter(Boolean) : [];
const SUBMAP = args['subject-map'] ? JSON.parse(fs.readFileSync(args['subject-map'], 'utf8')) : {};
const ASSUME = args['assume-part'] && args['assume-part'] !== 'none' ? Number(args['assume-part']) : null;
const ALLOW_NEW = args['allow-new'] ? Number(args['allow-new']) : 0;

const tpl = fs.readFileSync(TEMPLATE, 'utf8');
const a = tpl.indexOf('const STOP = new Set(');
const bMark = tpl.indexOf('async function retrieve(');
if (a < 0 || bMark < 0) { console.error('cannot locate helper block in template'); process.exit(2); }
const helperSrc = tpl.slice(a, bMark);
const H = new Function(helperSrc + '\nreturn {STOP, AR_MAP, normTxt, cutPre, stem, tokensOf};')();
const { normTxt, tokensOf } = H;

const rows = fs.readFileSync(DUMP, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
const baseChunks = CHUNKS === 'none' ? [] : fs.readFileSync(CHUNKS, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
let merged = [];
for (const f of MERGE) {
  const lines = fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l));
  const perBook = {};
  for (const c of lines) { c._merged = true; perBook[c.book] = (perBook[c.book] || 0) + 1; }
  merged = merged.concat(lines);
  console.log(`merge ${f}: ${lines.length} chunks | ` + Object.entries(perBook).map(([b, n]) => b + '=' + n).join(' | '));
}
const allChunks = baseChunks.concat(merged);
if (Object.keys(SUBMAP).length) {
  const counts = {};
  for (const c of allChunks) {
    const cur = String(c.subject ?? c.sid ?? '');
    if (Object.prototype.hasOwnProperty.call(SUBMAP, cur)) {
      counts[cur + '->' + SUBMAP[cur]] = (counts[cur + '->' + SUBMAP[cur]] || 0) + 1;
      c.subject = SUBMAP[cur];
    }
  }
  console.log('subject map: ' + (Object.keys(counts).length ? Object.entries(counts).map(([k, n]) => k + '=' + n).join(' | ') : 'nothing matched'));
}
let chunks = EXRE ? allChunks.filter(c => !EXRE.test(String(c.book || ''))) : allChunks;
console.log(`booklet exclusion: ${allChunks.length - chunks.length} chunks dropped by /${EXB}/; books kept: ${[...new Set(chunks.map(c => c.book))].slice(0, 40).join(' | ')}`);
if (PART !== null) {
  const before = chunks.length;
  const noPart = chunks.filter(c => c.part === undefined || c.part === null || c.part === '').length;
  const partOf = c => (c.part === undefined || c.part === null || c.part === '') ? ASSUME : Number(c.part);
  chunks = chunks.filter(c => partOf(c) === PART);
  if (noPart && ASSUME !== null) console.log(`part filter: ${noPart} chunk rows had no part field and were treated as part ${ASSUME}`);
  console.log(`part filter: chunks kept ${chunks.length}, dropped ${before - chunks.length} (rows with no part field: ${noPart})`);
  if (noPart) console.log('WARNING: some chunk rows carry no part field; they were dropped by the part filter');
}
console.log(`dump rows: ${rows.length}   chunks: ${chunks.length}`);

const bySid = new Map();
const inv = new Map();
for (const c of chunks) {
  const sid = chunkSid(c);
  if (!bySid.has(sid)) bySid.set(sid, []);
  const arr = bySid.get(sid);
  const toks = new Set(tokensOf(String(c.text || '')));
  arr.push({ book: c.book, page: c.page, text: String(c.text || ''), ar: /[\u0600-\u06FF]/.test(String(c.text || '')) });
  const i = arr.length - 1;
  for (const t of toks) {
    const k = sid + '\u0000' + t;
    let list = inv.get(k);
    if (!list) { list = []; inv.set(k, list); }
    list.push(i);
  }
}
console.log(`chunk index: ${bySid.size} subjects, ${inv.size} distinct (subject,token) keys`);

const PEN = w => {
  let p = 0;
  if (/Answer\s+the\s+Following|Exercise\s*\d|Answer\s*:|أجب\s+عن|تمارين|التدريب/i.test(w)) p -= 6;
  if (/(\.{4,}|…{3,}|_{4,})/.test(w)) p -= 6;
  const opt = (w.match(/(?:^|\n)\s*(?:[A-Da-d]|أ|ب|ج|د)\s*[.)\-:]\s+/g) || []).length;
  if (opt > 1) p -= 3 * (opt - 1);
  return p;
};

function bestQuote(sid, stem, optsText) {
  const arr = bySid.get(sid);
  if (!arr) return '';
  const toks = [...new Set(tokensOf(stem + ' ' + optsText))].filter(t => t.length >= 3).slice(0, 16);
  if (!toks.length) return '';
  const wantAr = /[\u0600-\u06FF]/.test(stem);
  const score = new Map();
  for (const t of toks) {
    const list = inv.get(sid + '\u0000' + t);
    if (!list) continue;
    for (const i of list) { if (arr[i].ar !== wantAr) continue; score.set(i, (score.get(i) || 0) + 1); }
  }
  if (!score.size) return '';
  const top = [...score.entries()].sort((x, y) => y[1] - x[1]).slice(0, 3).map(e => e[0]);
  let best = null;
  for (const i of top) {
    const t = arr[i].text;
    for (let p = 0; p < t.length; p += 700) {
      const w = t.slice(p, p + 900);
      const nw = normTxt(w);
      let hit = 0;
      for (const t2 of toks) if (nw.includes(t2)) hit++;
      const sc = hit + PEN(w);
      if (!best || sc > best.sc) best = { sc, w, book: arr[i].book, page: arr[i].page };
      if (p + 900 >= t.length) break;
    }
  }
  if (!best || best.sc <= 0) return '';
  let q = best.w.replace(/\s+/g, ' ').trim();
  if (q.length > 320) { q = q.slice(0, 320); const sp = q.lastIndexOf(' '); if (sp > 200) q = q.slice(0, sp); }
  return q;
}

// servable allowlist from the live worker's own INDEX (what students could get before); optional for synthetic tests
let OLD = null, OLD_NBITS = 0;
if (args['index-from']) {
  const old = fs.readFileSync(args['index-from'], 'utf8');
  const m = old.match(/^const INDEX = (.*);$/m);
  if (!m) { console.error('cannot read INDEX from ' + args['index-from']); process.exit(2); }
  OLD = new Set(Object.values(JSON.parse(m[1])).flat());
  const mb = old.match(/^const NBITS = (\d+);$/m);
  OLD_NBITS = mb ? Number(mb[1]) : 7287;
  console.log(`allowlist from ${args['index-from']}: ${OLD.size} servable question numbers, NBITS ${OLD_NBITS}`);
}
let qrows = rows;
if (args['no-q-part']) { console.log(`part filter: questions kept ${rows.length}, dropped 0 (--no-q-part: the live q table has no part column, so every stored question is served; only chunks are filtered by part)`); }
else if (PART !== null) {
  const hasPart = rows.some(r => r.part !== undefined && r.part !== null && r.part !== '');
  if (hasPart) {
    const before = rows.length;
    const partOfQ = r => (r.part === undefined || r.part === null || r.part === '') ? ASSUME : Number(r.part);
    const noPartQ = rows.filter(r => r.part === undefined || r.part === null || r.part === '').length;
    qrows = rows.filter(r => partOfQ(r) === PART);
    if (noPartQ && ASSUME !== null) console.log(`part filter: ${noPartQ} question rows had no part field and were treated as part ${ASSUME}`);
    console.log(`part filter: questions kept ${qrows.length}, dropped ${before - qrows.length} (by q.part)`);
  } else {
    const pages = new Set(chunks.map(c => chunkSid(c) + '|' + c.page));
    const keep = [], drop = [];
    for (const r of rows) {
      let d = null; try { d = JSON.parse(r.data); } catch {}
      const key = d ? (d.sid + '|' + (d.lg || 'ar') + '|' + d.pg) : null;
      (key && pages.has(key) ? keep : drop).push(r);
    }
    qrows = keep;
    console.log(`part filter: questions kept ${keep.length}, dropped ${drop.length} (no q.part column: matched by subject+page against part-${PART} chunks; ${drop.length} could not be attributed)`);
  }
}
const badKey = [], notAllowed = [];
const INDEX = {}, BANK = {}, TOK = {}, TOK_COUNT = {};
let nb = 0, withQt = 0, withEv = 0, noQuote = 0;
for (const r of qrows) {
  const d = JSON.parse(r.data);
  const n = Number(r.n);
  if (!Number.isFinite(n)) continue;
  if (n + 1 > nb) nb = n + 1;
  const lg = d.lg || 'ar';
  const key = d.sid + '|' + lg;
  // hard gate: the stored key must be one of the question's own option letters (أ/ب/ج/د), never Latin, never empty
  const okKey = typeof r.k === 'string' && (d.o || []).some(o => o.l === r.k.trim()) && /^[أبجدهـ]$/.test(r.k.trim());
  if (!okKey) { badKey.push(r.id); continue; }
  if (OLD && !OLD.has(n) && !(ALLOW_NEW && n >= ALLOW_NEW)) { notAllowed.push(n); }
  else (INDEX[key] = INDEX[key] || []).push(n);
  let quote = String(r.qt || '').trim();
  if (!quote && d.src !== 'exam' && d.src !== 'portal') { quote = bestQuote(d.sid, String(d.q || ''), (d.o || []).map(o => o.t).join(' ')); if (!quote) noQuote++; }
  if (!quote) noQuote++;
  const ev = String(r.ev || '');
  if (ev.trim()) withEv++;
  if (quote) withQt++;
  BANK[n] = Object.assign({}, d, { n, id: r.id, k: r.k, ev, qt: quote });
  const tk = [...new Set(tokensOf(String(d.q || '')))];
  for (const t of tk) (TOK[t] = TOK[t] || []).push(n);
  TOK_COUNT[n] = tk.length;
}
for (const k of Object.keys(INDEX)) INDEX[k].sort((x, y) => x - y);
console.log(`GATE bad/missing key -> excluded: ${badKey.length}${badKey.length ? ' e.g. ' + badKey.slice(0, 8).join(',') : ''}`);
console.log(`allowlist: rows in dump but not servable in old INDEX (kept out of INDEX): ${notAllowed.length}${OLD ? '' : ' (no allowlist given)'}`);
if (OLD) { const have = new Set(Object.values(INDEX).flat()); const lost = [...OLD].filter(n => !have.has(n)); if (PART === null) console.log(`allowlisted numbers missing from dump or failing the key gate: ${lost.length}${lost.length ? ' e.g. ' + lost.slice(0, 10).join(',') : ''}`); else console.log(`allowlisted numbers missing after part filter: ${lost.length} (informational: part-${PART} filtering removes the rest by design)`); }
console.log(`INDEX servable total: ${Object.values(INDEX).flat().length}`);
console.log(`bank: ${Object.keys(BANK).length}   subjects: ${Object.keys(INDEX).length}   NBITS: ${nb}`);
const perSidChunks = {};
for (const c of chunks) { const sid = chunkSidLg(c); perSidChunks[sid] = (perSidChunks[sid] || 0) + 1; }
const perSidBooks = {};
for (const c of chunks) { const sid = chunkSidLg(c); (perSidBooks[sid] = perSidBooks[sid] || new Set()).add(c.book); }
function grabObj(src, name) {
  const i = src.indexOf('const ' + name + ' = ');
  if (i < 0) return null;
  const j = src.indexOf('{', i);
  if (j < 0) return null;
  let d = 0;
  for (let k = j; k < src.length; k++) {
    if (src[k] === '{') d++;
    else if (src[k] === '}') { d--; if (!d) return src.slice(j, k + 1); }
  }
  return null;
}
const subjSrc = grabObj(tpl, 'SUBJ');
if (subjSrc) { try { const S = new Function('return ' + subjSrc)(); const unknown = [...new Set(chunks.map(c => chunkSid(c).split('|')[0]))].filter(x => !(x in S)); console.log(`subject codes not in the bot's SUBJ map: ${unknown.length ? unknown.join(',') : 'none'}`); if (unknown.length && !args['allow-unknown-subject']) { console.error('STOP: chunk rows carry subject codes the bot has no button for: ' + unknown.join(', ') + ' (map them with --subject-map or pass --allow-unknown-subject)'); process.exit(2); } } catch (e) { console.log('subject code check skipped: ' + String(e).slice(0, 60)); } }
console.log('--- subject table (sid | questions | chunks | books) ---');
for (const sid of Object.keys(INDEX).sort()) console.log(`SUBJ ${sid} | ${INDEX[sid].length} | ${perSidChunks[sid] || 0} | ${[...(perSidBooks[sid] || [])].join(', ')}`);
for (const sid of Object.keys(perSidChunks).filter(x => !INDEX[x]).sort()) console.log(`SUBJ ${sid} | 0 | ${perSidChunks[sid]} | ${[...(perSidBooks[sid] || [])].join(', ')}`);
console.log('--- end subject table ---');
console.log(`quotes: ${withQt} have one (${((100 * withQt) / Object.keys(BANK).length).toFixed(1)}%), ${noQuote} none (fall back to "الشرح في الكتاب")`);
console.log(`ev (stored explanation): ${withEv}   tokens: ${Object.keys(TOK).length}`);

const bookNames = [...new Set(chunks.map(c => String(c.book || '')))];
const bookIdx = new Map(bookNames.map((b, i) => [b, i]));
const CH_BOOK = bookNames, CH_TXT = [], CH_SID = [], CH_TOK = {};
for (let i = 0; i < chunks.length; i++) {
  const c = chunks[i];
  CH_TXT.push([bookIdx.get(String(c.book || '')), Number(c.page) || 0, String(c.text || '')]);
  CH_SID.push(chunkSid(c));
  const toks = new Set();
  for (const w0 of normTxt(String(c.text || '')).split(/[^\p{L}\p{N}]+/u)) {
    if (!w0 || w0.length < 3 || H.STOP.has(w0)) continue;
    toks.add(w0);
    const st = H.stem(w0);
    if (st && st !== w0) toks.add(st);
  }
  for (const t of H.tokensOf(String(c.text || ''))) if (t && t.length >= 2) toks.add(t);
  for (const t of toks) (CH_TOK[t] = CH_TOK[t] || []).push(i);
}
console.log(`bundle grounding: ${CH_TXT.length} chunks, ${Object.keys(CH_TOK).length} tokens, ${CH_BOOK.length} books`);

const block =
  'const INDEX = ' + JSON.stringify(INDEX) + ';\n' +
  'const NBITS = ' + Math.max(nb, OLD_NBITS) + ';\n' +
  'const BANK = ' + JSON.stringify(BANK) + ';\n' +
  'const TOK = ' + JSON.stringify(TOK) + ';\n' +
  'const TOK_COUNT = ' + JSON.stringify(TOK_COUNT) + ';\n' +
  'const CH_BOOK = ' + JSON.stringify(CH_BOOK) + ';\n' +
  'const CH_TXT = ' + JSON.stringify(CH_TXT) + ';\n' +
  'const CH_SID = ' + JSON.stringify(CH_SID) + ';\n' +
  'const CH_TOK = ' + JSON.stringify(CH_TOK) + ';\n';

if (!tpl.includes('__DATA_BLOCK__')) { console.error('template has no __DATA_BLOCK__'); process.exit(2); }
const out = tpl.replace('__DATA_BLOCK__', () => block);
fs.mkdirSync(OUT.replace(/\/[^/]+$/, '') || '.', { recursive: true });
fs.writeFileSync(OUT, out);
const bytes = Buffer.byteLength(out);
console.log(`wrote ${OUT}: ${bytes} bytes (${(bytes / 1048576).toFixed(2)} MiB)  data block ${(Buffer.byteLength(block) / 1048576).toFixed(2)} MiB`);
console.log(`Cloudflare hard limit 64 MiB uncompressed -> ${(100 * bytes / (64 * 1048576)).toFixed(1)}% used`);
if (bytes >= 10 * 1048576) console.log(`WARNING: bundle is ${(bytes / 1048576).toFixed(2)} MiB, over the old 10 MiB mark. Cloudflare's current limit is 64 MiB, so this still deploys.`);
if (bytes >= 64 * 1048576) { console.error('REFUSING: bundle is over Cloudflare\'s 64 MiB uncompressed limit'); process.exit(3); }
