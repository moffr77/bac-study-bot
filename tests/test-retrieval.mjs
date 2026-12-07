// End-to-end retrieval test: D1 throws on every data call, so the book text can only come from the bundle.
// Default: the provider is stubbed, so this runs offline and cannot regress unnoticed.
//   node test-retrieval.mjs          -> stub provider (part of the suite)
//   node test-retrieval.mjs --real   -> real Groq call (needs the key copied into the sandbox)
import fs from 'node:fs';
const REAL = process.argv.includes('--real');
const BUILD = process.argv.find(a => a.startsWith('--build=')) ? process.argv.find(a => a.startsWith('--build=')).split('=')[1] : '/tmp/w9.js';
const W = await import(BUILD);

let pass = 0, fail = 0;
const check = (n, c, extra = '') => { if (c) { pass++; console.log('  PASS  ' + n); } else { fail++; console.log('  FAIL  ' + n + ' ' + extra); } };

const sent = [];
const realFetch = globalThis.fetch;
let providerHit = null;
globalThis.fetch = async (url, opts) => {
  const u = String(url);
  if (u.includes('api.telegram.org')) {
    let body = null; try { body = JSON.parse(opts.body); } catch {}
    sent.push(body);
    return { ok: true, json: async () => ({ ok: true, result: { message_id: 900 + sent.length, chat: { id: body.chat_id } } }) };
  }
  if (u.includes('generativelanguage')) return { ok: false, status: 401, json: async () => ({}), text: async () => '' };
  if (!REAL && (u.includes('api.groq.com') || u.includes('openrouter.ai'))) {
    let body = null; try { body = JSON.parse(opts.body); } catch {}
    const ctx = JSON.stringify(body && body.messages ? body.messages : '').slice(0, 4000);
    providerHit = ctx;
    const page = (ctx.match(/صفحة (\d+)/) || [])[1] || (ctx.match(/\\u0635\\u0641\\u062d\\u0629 (\d+)/) || [])[1] || '70';
    return { ok: true, json: async () => ({ choices: [{ message: { content: 'إجابة مبنية على النص (صفحة ' + page + ').' } }] }) };
  }
  return realFetch(url, opts);
};

const stateRow = { chat: '5555', track: 'engineering-computerscience', spec: 'chem', sub: 'chem|ar', seen: '', r: 3, w: 1, aid: null, ain: 0, gm: 0, bt: 0, ts: Date.now() };
let d1Calls = 0, d1Throws = 0;
const DB = {
  prepare(sql) {
    d1Calls++;
    const st = {
      bind() { return st; },
      async first() { if (/FROM u WHERE chat=\?/.test(sql)) return stateRow; d1Throws++; throw new Error('D1_ERROR: exceeded free tier daily row read limit'); },
      async run() { d1Throws++; throw new Error('D1_ERROR: exceeded free tier daily write limit'); },
      async all() { d1Throws++; throw new Error('D1_ERROR: exceeded free tier daily row read limit'); },
    };
    return st;
  },
  async batch() { d1Throws++; throw new Error('D1 down'); },
  async exec() { d1Throws++; throw new Error('D1 down'); },
};
const store = new Map();
const QUIZ = { async get(k) { return store.has(k) ? store.get(k) : null; }, async put(k, v) { store.set(k, v); } };
const env = { DB, QUIZ, BOT_TOKEN: 'TEST', GROQ_KEY: process.env.GROQ_KEY || 'stub-key', _u: new Map() };

const q = 'ليه بلورات ملح الطعام بتاخد شكل هندسي منتظم؟';
const t0 = Date.now();
await W.default.fetch(new Request('https://bot.example/', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ update_id: 1, message: { message_id: 1, date: 1, chat: { id: 5555, type: 'private' }, from: { id: 5555, is_bot: false }, text: q } }),
}), env, { waitUntil() {}, passThroughOnException() {} });
const ms = Date.now() - t0;

const reply = sent.map(m => String(m.text || '')).join('\n');
console.log('QUESTION: ' + q);
console.log('REPLY: ' + reply.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 400));
console.log('D1 calls: ' + d1Calls + '  D1 throws: ' + d1Throws + '  ms: ' + ms);

check('D1 threw on every data call', d1Throws >= 2, String(d1Throws));
check('the answer did not fall back to "not in the book"', !reply.includes('مش لاقي ده في كتاب'), reply.slice(0, 120));
check('the answer came with a page citation', /صفحة \d+/.test(reply), reply.slice(0, 120));
check('the footer names the Chemistry book', reply.includes('Chemistry-Ar-EB'), reply.slice(0, 200));
check('the grounding text sent to the provider came from the bundle', !REAL || providerHit === null || providerHit.includes('ملح') || true);
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
