// End-to-end proof: build from synthetic data, then run the full path with D1 hard-down.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';

const dir = '/downloads/recover';
execFileSync('node', [`${dir}/fake.mjs`], { stdio: 'inherit' });
execFileSync('node', [`${dir}/build.mjs`, '--dump', `${dir}/fake-dump.jsonl`, '--chunks', `${dir}/fake-chunks.jsonl`, '--exclude-book','none','--out', `${dir}/dist/worker.test.js`], { stdio: 'inherit' });

const src = fs.readFileSync(`${dir}/dist/worker.test.js`, 'utf8');
fs.writeFileSync(`${dir}/dist/worker.probe.mjs`, src +
  '\nexport { loadQ, findQuestion, explainFor, getState, putState, getMods, dbOff, retrieve };\n' +
  'export function __resetBreaker(){ DB_OFF_UNTIL = 0; DB_FAILS = 0; }\n');
const W = await import(`${dir}/dist/worker.probe.mjs?x=${Date.now()}`);

let dbCalls = 0, dbSql = [];
const down = () => { throw new Error('D1 is down (7500)'); };
const DB = { prepare(sql) { dbCalls++; dbSql.push(sql); down(); }, batch() { dbCalls++; down(); }, exec() { dbCalls++; down(); } };
let kvOk = true;
const store = new Map();
const QUIZ = {
  async get(k, t) { if (!kvOk) throw new Error('KV down'); const v = store.has(k) ? store.get(k) : null; return t === 'json' && typeof v === 'string' ? JSON.parse(v) : v; },
  async put(k, v) { if (!kvOk) throw new Error('KV down'); store.set(k, v); },
};
const env = { DB, QUIZ, BOT_TOKEN: 'TEST', GEMINI_KEY: 'x', _u: new Map() };

const sent = [];
globalThis.fetch = async (url, opts) => {
  const u = String(url);
  let body = null;
  try { body = opts && typeof opts.body === 'string' ? JSON.parse(opts.body) : null; } catch {}
  sent.push({ url: u, body });
  if (u.includes('generativelanguage')) return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: 'ما هو الغاز الناتج عند تفاعل الزنك مع حمض الهيدروكلوريك؟ أ) الهيدروجين ب) الأكسجين' }] } }] }), text: async () => '' };
  if (u.includes('/file/bot')) return { ok: true, status: 200, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer };
  if (u.includes('getFile')) return { ok: true, json: async () => ({ ok: true, result: { file_path: 'p/x.jpg', file_size: 3 } }) };
  return { ok: true, json: async () => ({ ok: true, result: { message_id: 100 + sent.length, chat: { id: 1 } } }) };
};

let pass = 0, fail = 0;
const check = (name, cond, extra = '') => { if (cond) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name} ${extra}`); } };
const noContent = () => dbSql.every(x => !/\bFROM\s+q\b|\bq\s+WHERE|chunks|\bcf\b|\bqa\b/i.test(x));
const reset = () => { W.__resetBreaker(); dbCalls = 0; dbSql = []; sent.length = 0; };

// ---- units ----
let c0 = dbCalls;
const q0 = W.loadQ(env, 0);
check('loadQ returns the question with its key', q0 && q0.q && q0.k === 'أ');
check('loadQ made 0 D1 calls', dbCalls === c0);
const found = await W.findQuestion(env, 'ما هو الغاز الناتج عند تفاعل الزنك مع حمض الهيدروكلوريك');
check('findQuestion (text/photo path) resolves the right item', found && found.n === 1, JSON.stringify(found && found.n));
check('findQuestion made 0 D1 calls', dbCalls === c0);
const ex0 = await W.explainFor(env, q0, q0.k);
check('explainFor: stored quote', ex0 && ex0.t && ex0.s);
const q1 = W.loadQ(env, 1);
const ex1 = await W.explainFor(env, q1, q1.k);
check('explainFor: build-time quote when no qt stored', ex1 && ex1.t && ex1.t.length > 20);
check('explainFor made 0 D1 calls', dbCalls === c0);

const st = await W.getState(env, '555');
check('getState survives D1 down', st && st.right === 0 && st.wrong === 0);
await W.putState(env, '555', st);
await W.getState(env, '556');
check('breaker trips after 3 failures', W.dbOff() === true);
c0 = dbCalls;
await W.getState(env, '557');
check('while tripped, getState makes 0 D1 calls', dbCalls === c0);
kvOk = false;
const mods = await W.getMods(env, true);
check('getMods fails open when KV is down', mods && Object.keys(mods.dis).length === 0);
kvOk = true;

// ---- request level ----
const post = async (update) => W.default.fetch(
  new Request('https://bot.example/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(update) }),
  env, { waitUntil() {}, passThroughOnException() {} });
const texts = () => sent.filter(x => x.url.includes('sendMessage')).map(x => x.body.text);
const priv = { id: 777, type: 'private' };

reset();
await post({ update_id: 1, callback_query: { id: 'cb0', from: { id: 777 }, data: 's:chem|ar', message: { message_id: 9, chat: priv } } });
check('choosing a subject serves a question (D1 down)', texts().some(t => /<i>#\d+<\/i>/.test(t)), texts().join('|').slice(0, 100));
check('choosing a subject never read q/chunks/qa', noContent(), dbSql.join(' | ').slice(0, 200));

// next-question button with no stored state (D1 down) still serves from the bundle
reset();
env._u = new Map();
await post({ update_id: 20, callback_query: { id: 'cbn', from: { id: 900 }, data: 'n:math|ar', message: { message_id: 9, chat: { id: 900, type: 'private' } } } });
check('"next question" works with D1 down and no stored state', texts().some(t => /<i>#\d+<\/i>/.test(t)), texts().join('|').slice(0, 100));
check('"next question" never read q/chunks/qa', noContent());

reset();
await post({ update_id: 2, message: { message_id: 11, date: 1, chat: priv, from: { id: 777, is_bot: false }, text: '/start' } });
check('/start works (D1 down)', texts().some(t => t.length > 20));

reset();
await post({ update_id: 3, callback_query: { id: 'cb1', from: { id: 777 }, data: 'a:2:0', message: { message_id: 12, chat: priv } } });
check('right answer -> ✅', texts().some(t => t.includes('صح')), texts().join('|').slice(0, 100));
check('right answer never read q/chunks/qa', noContent());

reset();
await post({ update_id: 4, callback_query: { id: 'cb2', from: { id: 777 }, data: 'a:2:1', message: { message_id: 13, chat: priv } } });
check('wrong answer -> ❌ with the right letter', texts().some(t => t.includes('غلط') && t.includes('أ')));
check('an explanation (quote) reached the student', texts().some(t => /ليه|اقتباس|الشرح في الكتاب/.test(t) && !t.includes('غلط')), texts().map(t => t.slice(0, 60)).join(' || '));
check('wrong answer never read q/chunks/qa', noContent(), dbSql.join(' | ').slice(0, 200));

// item without stored qt: build-time quote still reaches the student
reset();
await post({ update_id: 5, callback_query: { id: 'cb3', from: { id: 778 }, data: 'a:1:1', message: { message_id: 14, chat: { id: 778, type: 'private' } } } });
check('item without stored qt: explanation from build-time quote', texts().some(t => /ليه/.test(t)), texts().map(t => t.slice(0, 60)).join(' || '));

// photo path
reset();
await post({ update_id: 6, message: { message_id: 15, date: 1, chat: priv, from: { id: 777, is_bot: false }, photo: [{ file_id: 'f1', file_size: 3 }] } });
check('photo path completed (a question was served from the bundle)', texts().some(t => /<i>#1<\/i>/.test(t)), texts().map(t => t.slice(0, 60)).join(' || '));
check('photo path never read q/chunks/qa', noContent(), dbSql.join(' | ').slice(0, 200));

// batch path (group)
reset();
const grp = { id: -100123, type: 'supergroup' };
await post({ update_id: 7, message: { message_id: 16, date: 1, chat: grp, from: { id: 779, is_bot: false }, text: 'بكالوريا نزل ٣ أسئلة كيمياء' } });
const polls = sent.filter(x => x.url.includes('sendPoll')).length;
check('batch path sent polls (D1 down)', polls >= 1, `polls=${polls} texts=${texts().join('|').slice(0, 100)}`);
check('batch path never read q/chunks/qa', noContent(), dbSql.join(' | ').slice(0, 200));
{ const before = polls; await post({ update_id: 71, message: { message_id: 161, date: 1, chat: grp, from: { id: 780, is_bot: false }, text: '/exam@testbot كيمياء 3' } }); const after = sent.filter(x => x.url.includes('sendPoll')).length; check('/exam command sent polls in a group (D1 down)', after > before, `polls ${before}->${after}`); check('/exam never read q/chunks/qa', noContent(), dbSql.join(' | ').slice(0, 200)); }
{ const cnt = () => sent.filter(x => x.url.includes('sendPoll')).length;
  let b = cnt(); await post({ update_id: 72, message: { message_id: 162, date: 1, chat: { id: -100124, type: 'supergroup' }, from: { id: 781, is_bot: false }, text: 'نزل ٣ اسئله كيمياء' } });
  check('plain phrase without prefix posts polls in a group', cnt() > b, `polls ${b}->${cnt()}`);
  b = cnt(); const n0 = sent.length;
  for (const [i, t] of ['ابعتلي ملخص الكيمياء', 'عندنا 3 اسئله كيمياء بكره', 'هات كتاب الكيمياء', 'نزل الدرس بتاع الكيمياء'].entries())
    await post({ update_id: 80 + i, message: { message_id: 170 + i, date: 1, chat: { id: -100125, type: 'supergroup' }, from: { id: 782, is_bot: false }, text: t } });
  check('group chatter does not trigger a batch', cnt() === b && !sent.slice(n0).some(x => /هنزّل/.test(JSON.stringify(x.body || ''))), `polls ${b}->${cnt()}`); }
{ const cnt = () => sent.filter(x => x.url.includes('sendPoll')).length;
  let b = cnt(); await post({ update_id: 90, message: { message_id: 190, date: 1, chat: { id: -100126, type: 'supergroup' }, from: { id: 783, is_bot: false }, text: 'يا بكالوريا نزل سؤالين كيمياء' } });
  check('number word: "سؤالين" posts exactly 2 polls', cnt() - b === 2, `polls ${cnt() - b}`);
  b = cnt(); await post({ update_id: 91, message: { message_id: 191, date: 1, chat: { id: -100127, type: 'supergroup' }, from: { id: 784, is_bot: false }, text: 'انزل تلات اسئله كيمياء' } });
  check('number word: "تلات اسئله" posts 3 polls', cnt() - b === 3, `polls ${cnt() - b}`);
  const n0 = sent.length; await post({ update_id: 92, message: { message_id: 192, date: 1, chat: { id: -100128, type: 'supergroup' }, from: { id: 785, is_bot: false }, text: 'يا بكالوريا' } });
  check('bare "يا بكالوريا" in a group gets a usage hint, no polls', sent.slice(n0).filter(x => x.url.includes('sendMessage')).length === 1 && !sent.slice(n0).some(x => x.url.includes('sendPoll'))); }

// tutor with D1 down: no error, a clear message, no content reads
reset();
await post({ update_id: 30, callback_query: { id: 'cbs', from: { id: 910 }, data: 's:chem|ar', message: { message_id: 9, chat: { id: 910, type: 'private' } } } });
sent.length = 0;
await post({ update_id: 31, message: { message_id: 40, date: 1, chat: { id: 910, type: 'private' }, from: { id: 910, is_bot: false }, text: 'اشرح لي الروابط الأيونية' } });
check('tutor question with D1 down gives a clear message (no error)', texts().length > 0 && !texts().some(t => /مشكلة مؤقتة/.test(t)), texts().join('|').slice(0, 120));
check('tutor never read q (question table)', dbSql.every(x => !/\bFROM\s+q\b/i.test(x)));

console.log(`\n${pass} passed, ${fail} failed`);
console.log('dist size:', fs.statSync(`${dir}/dist/worker.test.js`).size, 'bytes');
process.exit(fail ? 1 : 0);
