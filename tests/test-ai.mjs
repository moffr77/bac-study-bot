// Provider-fallback tests: Gemini down, Workers AI then Groq then OpenRouter, and the clean message when all fail.
import fs from 'node:fs';
const dir = '/downloads/recover';
const src = fs.readFileSync(`${dir}/dist/worker.test.js`, 'utf8');
const probe = `/tmp/worker.ai.${Date.now()}.mjs`;
fs.writeFileSync(probe, src + '\nexport { loadQ, findQuestion, aiText, aiFallback, aiChain, aiVisionChain, cleanAI, aiVisionFallback };\n');
const W = await import(probe);

let pass = 0, fail = 0;
const check = (name, cond, extra = '') => { if (cond) { pass++; console.log(`  PASS  ${name}`); } else { fail++; console.log(`  FAIL  ${name} ${extra}`); } };

// ---- cleanAI units ----
check('cleanAI strips a preamble', W.cleanAI('الجواب: الرابطة الأيونية انتقال إلكترون (صفحة 42).').startsWith('الرابطة'));
check('cleanAI turns a NOTFOUND tail into NOTFOUND', W.cleanAI('نص عادي NOTFOUND NOTFOUND NOTFOUND') === 'نص عادي' || W.cleanAI('NOTFOUND NOTFOUND') === 'NOTFOUND');
check('cleanAI keeps a bare NOTFOUND', W.cleanAI('NOTFOUND') === 'NOTFOUND');
check('cleanAI treats "غير موجود" as NOTFOUND', W.cleanAI('غير موجود في النصوص') === 'NOTFOUND');
const rep = 'الرابطة الأيونية تنشأ من انتقال إلكترون من فلز إلى لا فلز. ';
const cleaned = W.cleanAI(rep.repeat(6));
check('cleanAI cuts a repeated tail', cleaned.length < rep.repeat(6).length && cleaned.length > 0, String(cleaned.length));
check('cleanAI leaves a clean answer alone', W.cleanAI('الرابطة التساهمية مشاركة إلكترونات (صفحة 12).') === 'الرابطة التساهمية مشاركة إلكترونات (صفحة 12).');

// ---- shared fetch plumbing ----
let hits = [];
const g401 = () => ({ ok: false, status: 401, json: async () => ({}), text: async () => '' });
const oaiOk = (txt) => ({ ok: true, json: async () => ({ choices: [{ message: { content: txt } }] }) });
const route = (rules) => async (url, opts) => {
  const u = String(url);
  hits.push({ u, auth: opts && opts.headers && opts.headers.authorization, body: opts && typeof opts.body === 'string' ? JSON.parse(opts.body) : null });
  for (const [pat, fn] of rules) if (u.includes(pat)) return fn(u, opts);
  return { ok: false, status: 404, json: async () => ({}), text: async () => '' };
};
const aiCalls = [];
const AIok = { run: async (model) => { aiCalls.push(model); return { response: 'الرابطة الأيونية انتقال إلكترون (صفحة 42).' }; } };
const AIthrows = { run: async () => { throw new Error('binding down'); } };

// ---- Gemini memo: a 401 stops us asking Google again for 10 minutes ----
hits = [];
globalThis.fetch = route([['generativelanguage', g401]]);
const memo1 = await W.aiText({ AI: AIok, GEMINI_KEY: 'x' }, 'سؤال');
const googleHits1 = hits.filter(h => h.u.includes('generativelanguage')).length;
hits = [];
const memo2 = await W.aiText({ AI: AIok, GEMINI_KEY: 'x' }, 'سؤال');
const googleHits2 = hits.filter(h => h.u.includes('generativelanguage')).length;
check('first call tries Gemini once per model', googleHits1 > 0, String(googleHits1));
check('after a 401 Gemini is skipped entirely', googleHits2 === 0, String(googleHits2));
check('the answer still comes back from Workers AI', memo1 && memo1.includes('الأيونية') && memo2 && memo2.includes('الأيونية'), String(memo2));

// ---- Workers AI first ----
aiCalls.length = 0;
hits = [];
const out1 = await W.aiText({ AI: AIok }, 'نصوص الكتاب: ... سؤال الطالب: ايه الفرق؟');
check('aiText falls through to Workers AI', out1 && out1.includes('الرابطة الأيونية'), String(out1));
check('Workers AI used the first open model', aiCalls[0] === '@cf/meta/llama-3.3-70b-instruct-fp8-fast', String(aiCalls[0]));
check('no provider key needed for Workers AI', !hits.some(h => h.u.includes('groq') || h.u.includes('openrouter')), JSON.stringify(hits.map(h => h.u)));

// ---- Groq answers when Workers AI is down ----
hits = [];
globalThis.fetch = route([['generativelanguage', g401], ['api.groq.com', () => oaiOk('الرابطة التساهمية مشاركة إلكترونات (صفحة 12).')]]);
const out2 = await W.aiText({ AI: AIthrows, GROQ_KEY: 'gk-test' }, 'سؤال');
const groqHit = hits.find(h => h.u.includes('api.groq.com'));
check('Groq answers when Workers AI is down', out2 && out2.includes('التساهمية'), String(out2));
check('Groq is called with the bearer key and the free model', !!groqHit && groqHit.auth === 'Bearer gk-test' && groqHit.body.model === 'openai/gpt-oss-120b', JSON.stringify(groqHit && groqHit.body && groqHit.body.model));

// ---- OpenRouter answers when Groq is down too ----
hits = [];
globalThis.fetch = route([
  ['generativelanguage', g401],
  ['api.groq.com', () => ({ ok: false, status: 500, json: async () => ({}), text: async () => '' })],
  ['openrouter.ai', () => oaiOk('الرابطة الأيونية (صفحة 42).')],
]);
const out3 = await W.aiText({ AI: AIthrows, GROQ_KEY: 'gk', OPENROUTER_KEY: 'or-test' }, 'سؤال');
const orHit = hits.find(h => h.u.includes('openrouter.ai'));
check('OpenRouter answers when Groq is down', out3 && out3.includes('الأيونية'), String(out3));
check('OpenRouter tries the free router first', !!orHit && orHit.body.model === 'openrouter/free', JSON.stringify(orHit && orHit.body && orHit.body.model));

// ---- no keys at all: the provider is skipped, not called ----
hits = [];
globalThis.fetch = route([['generativelanguage', g401]]);
const out4 = await W.aiText({ AI: AIthrows }, 'سؤال');
check('providers without a key are never called', !hits.some(h => h.u.includes('groq') || h.u.includes('openrouter')), JSON.stringify(hits.map(h => h.u)));
check('aiText returns null when every provider fails', out4 === null, String(out4));

// ---- request level: free-text tutor with Gemini dead and Workers AI alive ----
const sent = [];
const chunkRow = { id: 1, book: 'Chemistry-Ar-EB', page: 42, text: 'الرابطة الأيونية تنشأ من انتقال إلكترون أو أكثر من ذرة فلز إلى ذرة لا فلز. أما الرابطة التساهمية فتنشأ من مشاركة زوج من الإلكترونات بين ذرتين لا فلزيتين.' };
const U = new Map();
const makeDB = () => ({
  prepare(sql) {
    let args = [];
    const st = {
      bind(...a) { args = a; return st; },
      async first() {
        if (/FROM u WHERE chat=\?/.test(sql)) { const k = String(args[0]); return U.has(k) ? U.get(k) : null; }
        return null;
      },
      async run() {
        if (/INSERT INTO u/i.test(sql)) {
          const [chat, track, spec, sub, seen, r, w, aid, ain, gm, bt, ts] = args;
          U.set(String(chat), { chat: String(chat), track, spec, sub, seen, r, w, aid, ain, gm, bt, ts });
        }
        return { success: true };
      },
      async all() { return { results: /FROM cf JOIN chunks/.test(sql) ? [chunkRow] : [] }; },
    };
    return st;
  },
  async batch() { return []; }, async exec() { return {}; },
});
const store = new Map();
const QUIZ = { async get(k) { return store.has(k) ? store.get(k) : null; }, async put(k, v) { store.set(k, v); } };
const env = { DB: makeDB(), QUIZ, AI: AIok, BOT_TOKEN: 'TEST', GEMINI_KEY: 'x', _u: new Map() };
const post = (update, e = env) => W.default.fetch(new Request('https://bot.example/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(update) }), e, { waitUntil() {}, passThroughOnException() {} });
const priv = { id: 4242, type: 'private' };
const texts = () => sent.filter(x => x.url.includes('sendMessage')).map(x => x.body.text);
const botReply = (chatId) => ({ ok: true, json: async () => ({ ok: true, result: { message_id: 900 + sent.length, chat: { id: chatId } } }) });

globalThis.fetch = async (url, opts) => {
  const u = String(url);
  let body = null; try { body = opts && typeof opts.body === 'string' ? JSON.parse(opts.body) : null; } catch {}
  sent.push({ url: u, body });
  if (u.includes('generativelanguage')) return g401();
  if (u.includes('api.telegram.org')) return botReply(body && body.chat_id);
  return { ok: true, json: async () => ({ ok: true, result: { message_id: 500 + sent.length, chat: { id: 1 } } }) };
};

// choose a subject first, exactly like a student tapping the button
await post({ update_id: 1, callback_query: { id: 'c1', from: { id: 4242 }, data: 's:chem|ar', message: { message_id: 1, chat: priv } } });
const afterPick = U.get('4242');
check('subject choice is persisted (real D1 row)', !!afterPick && afterPick.sub === 'chem|ar', JSON.stringify(afterPick && afterPick.sub));

sent.length = 0;
await post({ update_id: 2, message: { message_id: 2, date: 1, chat: priv, from: { id: 4242, is_bot: false }, text: 'ايه الفرق بين الرابطة الأيونية والتساهمية؟' } });
const answered = texts().some(t => t.includes('الرابطة الأيونية') && t.includes('صفحة 42'));
check('free-text question answered by Workers AI while Gemini is dead', answered, texts().join(' || ').slice(0, 200));
check('no "AI is busy" message when a fallback answered', !texts().some(t => t.includes('الذكاء الاصطناعي مشغول')), texts().join(' || ').slice(0, 160));

// all providers down at request level: clean Arabic message, no crash
const envDown = Object.assign({}, env, { AI: AIthrows });
sent.length = 0;
await post({ update_id: 3, callback_query: { id: 'c3', from: { id: 4343 }, data: 's:chem|ar', message: { message_id: 3, chat: { id: 4343, type: 'private' } } } }, envDown);
sent.length = 0;
await post({ update_id: 4, message: { message_id: 4, date: 1, chat: { id: 4343, type: 'private' }, from: { id: 4343, is_bot: false }, text: 'اشرح لي الروابط الأيونية' } }, envDown);
check('every provider down: clean Arabic message, no crash', texts().some(t => t.includes('الذكاء الاصطناعي مشغول')), texts().join(' || ').slice(0, 200));

// ---- photo path: Gemini vision dead, Workers AI vision reads the photo, bundle match served ----
const envPhoto = Object.assign({}, env, { AI: { run: async (model, body) => {
  if (body && body.image) return { response: 'ما هو الغاز الناتج عند تفاعل الزنك مع حمض الهيدروكلوريك؟' };
  return { response: 'x' };
} } });
globalThis.fetch = async (url, opts) => {
  const u = String(url);
  let body = null; try { body = opts && typeof opts.body === 'string' ? JSON.parse(opts.body) : null; } catch {}
  sent.push({ url: u, body });
  if (u.includes('generativelanguage')) return g401();
  if (u.includes('getFile')) return { ok: true, json: async () => ({ ok: true, result: { file_path: 'p/x.jpg', file_size: 3 } }) };
  if (u.includes('/file/bot')) return { ok: true, status: 200, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer };
  if (u.includes('api.telegram.org')) return botReply(body && body.chat_id);
  return { ok: true, json: async () => ({ ok: true, result: { message_id: 900 + sent.length, chat: { id: 1 } } }) };
};
sent.length = 0;
await post({ update_id: 5, message: { message_id: 5, date: 1, chat: { id: 4444, type: 'private' }, from: { id: 4444, is_bot: false }, photo: [{ file_id: 'f1', file_size: 3 }] } }, envPhoto);
check('photo path works when only the Workers AI vision model is alive', texts().some(t => t.includes('بنك الأسئلة')), texts().join(' || ').slice(0, 200));

// ---- vision chain: Workers AI vision down, OpenRouter vision answers ----
hits = [];
globalThis.fetch = route([['generativelanguage', g401], ['openrouter.ai', () => oaiOk('ما هو الغاز الناتج عند تفاعل الزنك مع حمض الهيدروكلوريك؟')]]);
const vis = await W.aiVisionChain({ AI: { run: async () => { throw new Error('down'); } }, OPENROUTER_KEY: 'or-test' }, 'اقرا السؤال', 'image/jpeg', 'AAAA');
const visHit = hits.find(h => h.u.includes('openrouter.ai'));
check('OpenRouter vision answers when Workers AI vision is down', vis && vis.includes('الغاز'), String(vis));
check('vision request carries an image_url part', !!visHit && JSON.stringify(visHit.body).includes('image_url'), '');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
