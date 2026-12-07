// Per-track / per-subject coverage table from a build log.
// usage: node table.mjs <build-log>   (prints the table Main asked for)
import fs from 'node:fs';
const log = fs.readFileSync(process.argv[2] || '/tmp/bl.txt', 'utf8');
const t = fs.readFileSync('/downloads/recover/worker.template.js', 'utf8');
function grab(n) {
  const i = t.indexOf('const ' + n + ' = ');
  const j = t.indexOf('{', i);
  let d = 0;
  for (let k = j; k < t.length; k++) { if (t[k] === '{') d++; else if (t[k] === '}') { d--; if (!d) return t.slice(j, k + 1); } }
  return '{}';
}
const SUBJ = new Function('return ' + grab('SUBJ'))();
const SPECIAL = new Function('return ' + grab('SPECIAL'))();
const CORE = ['ar', 'hist', 'fl1'];
const rows = log.split('\n').filter(l => l.startsWith('SUBJ ')).map(l => {
  const p = l.slice(5).split(' | ');
  return { sid: p[0], q: Number(p[1]), c: Number(p[2]), books: p[3] || '' };
});
const found = new Set(rows.map(r => r.sid));
console.log('track | subject | part-1 questions | part-1 chunks | has content');
for (const [tr, subs] of Object.entries(SPECIAL)) {
  for (const s of [...CORE, ...subs]) {
    const r = rows.find(x => x.sid === s + '|ar') || rows.find(x => x.sid === s) || { q: 0, c: 0, books: '' };
    console.log(`${tr} | ${SUBJ[s] || s} (${s}) | ${r.q} | ${r.c} | ${r.q > 0 ? 'yes' : 'NO'}`);
  }
}
const zero = rows.filter(r => r.q === 0).map(r => r.sid);
console.log('--- subjects with zero part-1 questions: ' + (zero.length ? zero.join(', ') : 'none'));
const noGround = rows.filter(r => r.q > 0 && r.c === 0).map(r => r.sid);
console.log('--- subjects with questions but no grounding text: ' + (noGround.length ? noGround.join(', ') : 'none'));
console.log('--- books seen: ' + [...new Set(rows.flatMap(r => r.books.split(', ').filter(Boolean)))].join(' | '));
