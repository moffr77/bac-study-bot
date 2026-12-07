// Baccalaureate study bot - Cloudflare Worker, Telegram webhook.
// Single file. The question bank array is substituted in by build.py.

// Questions live in D1 (table q). Only a small index of servable question numbers is bundled.
__DATA_BLOCK__
const DEBUG_TOKEN = 'REPLACE_WITH_A_LONG_RANDOM_STRING';

const TRACKS = [
  { k: 'arts-humanities', n: 'أدبي' },
  { k: 'business', n: 'إدارة وأعمال' },
  { k: 'engineering-computerscience', n: 'هندسة وعلوم حاسب' },
  { k: 'medicine-lifesciences', n: 'طب وعلوم حياة' },
];
const TRACK_NAME = Object.fromEntries(TRACKS.map(t => [t.k, t.n]));
const LABELS = ['أ', 'ب', 'ج', 'د', 'هـ'];

// Official structure: three core subjects for every track plus the track's own subjects.
const SUBJ = {
  ar: 'اللغة العربية', hist: 'التاريخ المصري', fl1: 'اللغة الأجنبية الأولى',
  chem: 'الكيمياء', prog: 'البرمجة والذكاء الاصطناعي', math: 'الرياضيات', phys: 'الفيزياء',
  acc: 'المحاسبة', bus: 'إدارة الأعمال', psy: 'علم النفس', fl2: 'اللغات الأجنبية الثانية',
};
const CORE = ['ar', 'hist', 'fl1'];
const SPECIAL = {
  'engineering-computerscience': ['chem', 'prog'],
  'medicine-lifesciences': ['math', 'phys'],
  'business': ['acc', 'bus'],
  'arts-humanities': ['psy', 'fl2'],
};
const LANG_AR = { ar: 'عربي', en: 'إنجليزي', fr: 'فرنسي', de: 'ألماني', es: 'إسباني', it: 'إيطالي', zh: 'صيني' };

// ---------- telegram helpers ----------
function api(env, method, payload) {
  return fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  }).then(r => r.json()).catch(e => ({ ok: false, error: String(e) }));
}
const send = (env, chat_id, text, keyboard, extra) =>
  api(env, 'sendMessage', Object.assign({
    chat_id, text, parse_mode: 'HTML', disable_web_page_preview: true,
    reply_markup: keyboard ? { inline_keyboard: keyboard } : undefined,
  }, extra || {}));

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');


const APP_URL = 'https://bakaloria.mofarag.workers.dev/';
const EXAM_URL = 'https://emtehen.mofarag.workers.dev';
const APK_URL = 'https://apk.mofarag.workers.dev';
const YT_URL = 'https://www.youtube.com/@%D8%A8%D9%83%D8%A7%D9%84%D9%88%D8%B1%D9%8A%D8%A7-%D8%B56%D8%B3';
const CAPS =
  '<b>أنا بوت مذاكرة البكالوريا المصرية، الصف الثاني الثانوي</b>\n\n' +
  '• بامتحنك في أي مادة من كتب التقييمات الرسمية، وأقولك صح ولا غلط وليه.\n' +
  '• لو اخترت مادة، اسألني سؤال في منهجها وأجاوبك عليه.\n' +
  '• بحفظ تقدمك: كل سؤال حليته، وصح كام وغلط كام.\n' +
  '• في الجروب: لو مشرف رد على سؤال بكلمة "غلط" السؤال بيتقفل للكل، ولو رد "الإجابة ب" بغيّر الإجابة الصح.\n\n' +
  'الأوامر: /start تختار مسارك، /quiz سؤال، /progress نتيجتك، /subjects تغير المادة، /exam مادة عدد (مثال: /exam كيمياء 10) ينزل استفتاء في الجروب.\n' +
  'وأي وقت تكتب سؤال بالعادي، أنا أجاوبك.\n\n' +
  '📱 تطبيق بكالوريا (شات مفتوح للمذاكرة): ' + APP_URL + '\n' +
  '📝 امتحن نفسك (اختبار ذاتي): ' + EXAM_URL + '\n' +
  '▶️ قناتنا على يوتيوب: ' + YT_URL;

const AI_CAP = 10;
const APP_RE = /^(?:(?:فين|ايه|إيه|عايز|عاوز|ابعت|هات|هاتلي|ابعتلي|لينك|رابط|ادينا|اديني|يا|بكالوريا|بوت)\s+)*(?:التطبيق|تطبيق|الموقع|موقع|الابليكيشن|ابليكيشن|الابلكيشن|الاب|اب|الويب|ويب|الابلكيشن)(?:\s+(?:بتاعكم|بتاعك|بتاع بكالوريا|بتاع البكالوريا|بتاعنا|فين|ده|دا|ايه|إيه))*\s*[؟?!.]*$/;
const EXAM_RE = /^(?:(?:فين|ايه|إيه|عايز|عاوز|ابعت|ابعتلي|هات|هاتلي|لينك|رابط|يا|بكالوريا|بوت)\s+)*(?:امتحن نفسي|امتحن نفسك|امتحان|امتحانات|الامتحان|الامتحانات|اختبرني|اختبار|الاختبار|الاختبارات|اختبر نفسي)(?:\s+(?:بتاعكم|بتاعك|فين|ده|دا|ايه|إيه|ذاتي))*\s*[؟?!.]*$/;
const CAPS_RE = /(بتعمل ايه|بتعمل إيه|تعمل ايه|تعمل إيه|قدراتك|مميزاتك|انت مين|إنت مين|مين انت|مساعدة|بتساعد في ايه|بتساعد في إيه|help)/i;

// ---------- per-request context (isolate globals are shared between requests, so keep state per request) ----------
const b64 = bytes => { let s = ''; for (const x of bytes) s += String.fromCharCode(x); return btoa(s); };
const unb64 = s => { const bin = s ? atob(s) : ''; const u = new Uint8Array(Math.ceil(NBITS / 8)); for (let i = 0; i < bin.length && i < u.length; i++) u[i] = bin.charCodeAt(i); return u; };
const hasBit = (u, n) => (u[n >> 3] >> (n & 7)) & 1;
const setBit = (u, n) => { u[n >> 3] |= 1 << (n & 7); };
const cairoDay = () => new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10);

// ---------- D1 circuit breaker: after 3 failures skip D1 for 60s (quality degrades, never an error) ----------
let DB_OFF_UNTIL = 0, DB_FAILS = 0;
const dbOff = () => Date.now() < DB_OFF_UNTIL;
function dbFail() { if (++DB_FAILS >= 3) { DB_OFF_UNTIL = Date.now() + 60000; DB_FAILS = 0; } }
function dbOk() { DB_FAILS = 0; }

// ---------- user state (D1, one row per chat: one read in, one write per answer) ----------
async function getState(env, chat) {
  const key = String(chat);
  if (env._u.has(key)) return env._u.get(key);
  let row = null;
  if (!dbOff()) {
    try { row = await env.DB.prepare('SELECT * FROM u WHERE chat=?').bind(key).first(); dbOk(); }
    catch (e) { dbFail(); }
  }
  const st = {
    chat: key, track: row ? row.track : null, spec: row ? row.spec : null, sub: row ? row.sub : null,
    bits: unb64(row ? row.seen : ''), right: row ? row.r : 0, wrong: row ? row.w : 0,
    aid: row ? row.aid : null, ain: row ? row.ain : 0, gm: row ? row.gm : 0, bt: row ? (row.bt || 0) : 0, isNew: !row,
  };
  env._u.set(key, st);
  return st;
}
async function putState(env, chat, st) {
  if (dbOff()) return;
  try { await putStateNow(env, chat, st); dbOk(); } catch (e) { dbFail(); }
}
async function putStateNow(env, chat, st) {
  await env.DB.prepare(
    'INSERT INTO u(chat,track,spec,sub,seen,r,w,aid,ain,gm,bt,ts) VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ' +
    'ON CONFLICT(chat) DO UPDATE SET track=excluded.track,spec=excluded.spec,sub=excluded.sub,seen=excluded.seen,r=excluded.r,w=excluded.w,aid=excluded.aid,ain=excluded.ain,gm=excluded.gm,bt=excluded.bt,ts=excluded.ts'
  ).bind(String(chat), st.track || null, st.spec || null, st.sub || null, b64(st.bits), st.right, st.wrong, st.aid || null, st.ain || 0, st.gm || 0, st.bt || 0, Date.now()).run();
}

// ---------- moderation store (KV, cached in the isolate for 30 s) ----------
let MODS = null, MODS_AT = 0;
async function getMods(env) {
  if (MODS && Date.now() - MODS_AT < 30000) return MODS;
  try {
    const [d, f] = await Promise.all([env.QUIZ.get('dis2', 'json'), env.QUIZ.get('fix2', 'json')]);
    MODS = { dis: d || {}, fix: f || {} };
  } catch (e) { MODS = { dis: {}, fix: {} }; }
  MODS_AT = Date.now();
  return MODS;
}
async function setDisabled(env, n, off) {
  const d = (await env.QUIZ.get('dis2', 'json')) || {};
  if (off) d[n] = 1; else delete d[n];
  await env.QUIZ.put('dis2', JSON.stringify(d));
  MODS = null;
}
async function setFix(env, n, fix) {
  const f = (await env.QUIZ.get('fix2', 'json')) || {};
  f[n] = fix;
  await env.QUIZ.put('fix2', JSON.stringify(f));
  MODS = null;
}

// ---------- subjects ----------
function subjectCounts(dis) {
  const c = Object.create(null);
  for (const k of Object.keys(INDEX)) { let m = 0; for (const n of INDEX[k]) if (!dis[n]) m++; c[k] = m; }
  return c;
}
function variantsOf(sid, counts) {
  return Object.keys(counts).filter(k => k.startsWith(sid + '|') && counts[k] > 0).map(k => k.split('|')[1]);
}

// ---------- question flow ----------
const QTTL = 2592000; // 30 days: a served question never changes once it is in the bank
function loadQ(env, n) {
  const q = BANK[n];
  return q ? Object.assign({}, q) : null;
}

async function pickQuestion(env, st) {
  const mods = await getMods(env);
  const all = (INDEX[st.sub] || []).filter(n => !mods.dis[n]);
  if (!all.length) return null;
  let pool = all.filter(n => !hasBit(st.bits, n));
  if (!pool.length) { for (const n of all) st.bits[n >> 3] &= ~(1 << (n & 7)); pool = all; } // finished the set: start over
  return loadQ(env, pool[Math.floor(Math.random() * pool.length)]);
}

const optsText = (q, mark) => q.o.map((o, i) => `${mark ? (mark[i] || '▫️') + ' ' : ''}${o.l}) ${esc(o.t).slice(0, 420)}`).join('\n');

function questionMessage(q) {
  const head = `<b>${esc(SUBJ[q.sid] || q.sa)}</b>${q.pg ? ' — صفحة ' + q.pg : ''}\n`;
  const pass = q.ps ? `<blockquote>${esc(q.ps).slice(0, 900)}</blockquote>\n\n` : '';
  const body = pass + esc(q.q).slice(0, 1800);
  const kb = [q.o.map((o, i) => ({ text: o.l, callback_data: `a:${q.n}:${i}` }))];
  kb.push([{ text: 'سؤال تاني', callback_data: 'n:' + q.sid + '|' + (q.lg || 'ar') }]);
  return { text: head + '\n' + body + '\n\n' + optsText(q) + `\n\n<i>#${q.n}</i>`, kb };
}

async function serveQuestion(env, chat, st) {
  if (!st.sub) return onSubs(env, chat);
  const q = await pickQuestion(env, st);
  if (!q) { st.sub = null; await putState(env, chat, st); return onSubs(env, chat); }
  const m = questionMessage(q);
  return send(env, chat, m.text, m.kb);
}

// ---------- AI layer: models x keys, never a dead end ----------
// Order: fast, good-at-Arabic models first, slower heavier ones as deeper fallbacks.
const MODELS = [
  ['gemini-3.5-flash-lite', 25000],
  ['gemini-3.1-flash-lite-preview', 25000],
  ['gemini-flash-lite-latest', 25000],
  ['gemma-4-31b-it', 40000],
  ['gemma-4-26b-a4b-it', 30000],
  ['gemini-3.8-flash', 50000],
  ['gemini-3.7-flash', 50000],
  ['gemini-flash-latest', 50000],
  ['gemini-3.1-flash-lite', 25000],
];

// ---------- second provider: Cloudflare Workers AI (open models on the same account) ----------
// Chain: Google Gemini first (best Arabic), then these open models, then a clean message. No single provider.
const AI_SYS = 'أنت مساعد مذاكرة لمنهج البكالوريا المصرية، الصف الثاني الثانوي. جاوب بالعربي المصري البسيط وبس من النصوص اللي في رسالة المستخدم. ماتستخدمش أي معلومة من برّه النصوص. اكتب رقم الصفحة بين قوسين بالشكل (صفحة 12). في حدود ١٢٠ كلمة. لو الإجابة مش موجودة في النصوص اكتب NOTFOUND وبس. متكتبش مقدمات ومتكررش أي جملة.';
const WA_TEXT = ['@cf/meta/llama-3.3-70b-instruct-fp8-fast', '@cf/mistralai/mistral-small-3.1-24b-instruct'];
const WA_VISION = '@cf/meta/llama-3.2-11b-vision-instruct';

function cleanAI(t) {
  let s = String(t || '').replace(/^\s*(الجواب|الإجابة)\s*[:：]\s*/i, '').trim();
  if (!s) return '';
  if (/^.{0,40}?\bNOTFOUND\b/i.test(s)) return 'NOTFOUND';
  if (/^.{0,40}?غير\s+موجود/.test(s)) return 'NOTFOUND';
  for (let guard = 0; guard < 4; guard++) {
    const w = s.split(/\s+/);
    let cut = false;
    for (let len = 6; len <= 24; len++) {
      if (w.length <= len * 2) break;
      const tail = w.slice(-len).join(' ');
      const body = w.slice(0, -len).join(' ');
      if (body.endsWith(tail)) { s = body.trim(); cut = true; break; }
    }
    if (!cut) break;
  }
  if ((s.match(/NOTFOUND/g) || []).length > 1) s = s.split(/NOTFOUND/)[0].trim();
  return s.slice(0, 1600);
}

function withTimeout(p, ms) {
  let timer;
  const t = new Promise(res => { timer = setTimeout(() => res(null), ms); });
  try { return Promise.race([p, t]); } finally { clearTimeout(timer); }
}

async function aiFallback(env, prompt, budgetMs) {
  if (!env || !env.AI || typeof env.AI.run !== 'function') return null;
  const t0 = Date.now();
  const total = budgetMs || 20000;
  for (const model of WA_TEXT) {
    const left = total - (Date.now() - t0);
    if (left < 3000) return null;
    try {
      const out = await withTimeout(env.AI.run(model, {
        messages: [{ role: 'system', content: AI_SYS }, { role: 'user', content: String(prompt).slice(0, 12000) }],
        max_tokens: 700, temperature: 0.2,
      }), Math.min(12000, left));
      const raw = out && (out.response || (out.choices && out.choices[0] && (out.choices[0].message ? out.choices[0].message.content : out.choices[0].text)));
      const txt = cleanAI(raw);
      if (txt) return txt;
    } catch (e) {}
  }
  return null;
}

async function aiVisionFallback(env, prompt, mime, dataB64) {
  if (!env || !env.AI || typeof env.AI.run !== 'function') return null;
  if (!dataB64 || String(dataB64).length > 2600000) return null;
  try {
    const bin = atob(String(dataB64));
    const img = new Array(bin.length);
    for (let i = 0; i < bin.length; i++) img[i] = bin.charCodeAt(i);
    const out = await withTimeout(env.AI.run(WA_VISION, { prompt: String(prompt).slice(0, 1200), image: img, max_tokens: 500 }), 25000);
    const raw = out && (out.response || out.description || (out.choices && out.choices[0] && out.choices[0].message && out.choices[0].message.content));
    const txt = String(raw || '').trim();
    if (txt.length < 10 || !/[\u0600-\u06FF]/.test(txt)) return null;
    return txt.slice(0, 1200);
  } catch (e) { return null; }
}

function keysOf(env) {
  const ks = [env.GEMINI_KEY, env.GEMINI_KEY_2, env.GEMINI_KEY_3].filter(Boolean);
  const off = ks.length ? Math.floor(Math.random() * ks.length) : 0;
  return ks.slice(off).concat(ks.slice(0, off));
}

// ---------- extra providers: Groq and OpenRouter (OpenAI-compatible endpoints, free tiers) ----------
// Chain: Gemini -> Workers AI -> Groq -> OpenRouter -> clean message. No single provider, no single key.
let GEMINI_DEAD_UNTIL = 0;
const PROVIDERS = [
  { name: 'groq', key: 'GROQ_KEY', url: 'https://api.groq.com/openai/v1/chat/completions', models: ['openai/gpt-oss-120b', 'qwen/qwen3.8-27b'], vision: [] },
  { name: 'openrouter', key: 'OPENROUTER_KEY', url: 'https://openrouter.ai/api/v1/chat/completions', models: ['openrouter/free', 'google/gemma-4-31b-it:free'], vision: ['google/gemma-4-26b-a4b-it:free'] },
];

async function aiOpenAI(env, prov, model, prompt, ms, imageB64, mime) {
  const key = env && env[prov.key];
  if (!key) return null;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const userContent = imageB64
      ? [{ type: 'text', text: String(prompt).slice(0, 4000) }, { type: 'image_url', image_url: { url: 'data:' + mime + ';base64,' + imageB64 } }]
      : String(prompt).slice(0, 12000);
    const r = await fetch(prov.url, {
      method: 'POST', signal: ctl.signal,
      headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key },
      body: JSON.stringify({ model, messages: [{ role: 'system', content: AI_SYS }, { role: 'user', content: userContent }], max_tokens: 700, temperature: 0.2 }),
    });
    if (!r.ok) return null;
    const j = await r.json();
    const raw = j && j.choices && j.choices[0] && j.choices[0].message && j.choices[0].message.content;
    return cleanAI(raw);
  } catch (e) { return null; } finally { clearTimeout(timer); }
}

async function aiChain(env, prompt, budgetMs) {
  const t0 = Date.now();
  const total = budgetMs || 20000;
  const wa = await aiFallback(env, prompt, Math.min(total, 12000));
  if (wa) return wa;
  for (const prov of PROVIDERS) {
    if (!env || !env[prov.key]) continue;
    for (const model of prov.models) {
      const left = total - (Date.now() - t0);
      if (left < 3000) return null;
      const out = await aiOpenAI(env, prov, model, prompt, Math.min(12000, left));
      if (out) return out;
    }
  }
  return null;
}

async function aiVisionChain(env, prompt, mime, dataB64) {
  const wa = await aiVisionFallback(env, prompt, mime, dataB64);
  if (wa) return wa;
  for (const prov of PROVIDERS) {
    if (!env || !env[prov.key] || !prov.vision || !prov.vision.length) continue;
    for (const model of prov.vision) {
      const out = await aiOpenAI(env, prov, model, prompt, 15000, dataB64, mime);
      if (out) return out;
    }
  }
  return null;
}

async function aiText(env, prompt, maxMs) {
  const keys = keysOf(env);
  if (!keys.length) return (await aiChain(env, prompt)) || null;
  const t0 = Date.now();
  let attempts = 0;
  for (const [model, ms] of (Date.now() < GEMINI_DEAD_UNTIL ? [] : MODELS)) {
    for (const key of keys) {
      if (attempts >= 28 || Date.now() - t0 > (maxMs || 80000)) { return null; }
      attempts++;
      const remain = (maxMs || 80000) - (Date.now() - t0);
      if (remain <= 2000) return null;
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), Math.min(ms, remain));
      let r;
      try {
        r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
          method: 'POST', signal: ctl.signal,
          headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }] }),
        });
      } catch (e) { clearTimeout(timer); break; } // timeout or network: this model is too slow now, next model
      clearTimeout(timer);
      if (r.status === 429 || r.status === 403) continue; // this key is exhausted on this model: next key
      if (r.status === 401) { GEMINI_DEAD_UNTIL = Date.now() + 600000; break; } // key/project dead: stop asking for 10 min
      if (!r.ok) break; // 400/404/5xx: next model
      try {
        const j = await r.json();
        const txt = (j.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('').trim();
        if (txt) return txt;
      } catch {}
      break;
    }
  }

  const wa = await aiChain(env, prompt);
  if (wa) return wa;
  return null;
}

// ---------- answer key: a lookup, never a live model ----------
async function getAnswer(env, q) {
  const mods = await getMods(env);
  const fix = mods.fix[q.n];
  if (fix && fix.k) return { answer: fix.k, explanation: fix.ex || 'التصحيح ده من مشرف الجروب.' };
  if (q.k) return { answer: q.k, explanation: q.ev || '' };
  return null;
}

// ---------- handlers ----------
async function onStart(env, chat) {
  const kb = TRACKS.map(t => [{ text: t.n, callback_data: 't:' + t.k }]);
  return send(env, chat,
    '<b>أهلاً بيك 👋</b>\nأنا بوت مذاكرة البكالوريا المصرية، الصف الثاني الثانوي.\n' +
    'الأسئلة من كتب التقييمات اللي أصدرتها الوزارة، وأنا اللي بحدد الإجابة الصح وأشرحها.\n\n' +
    'اختار مسارك، أو اكتب أي سؤال في المنهج وأنا أجاوبك:', kb.concat([[{ text: 'تطبيق بكالوريا 📱', url: APP_URL }, { text: 'امتحن نفسك 📝', url: EXAM_URL }, { text: 'تطبيقات بكالوريا 📥', url: APK_URL }], [{ text: 'قناة اليوتيوب ▶️', url: YT_URL }]]));
}

async function onTrack(env, chat, track) {
  if (!SPECIAL[track]) return onStart(env, chat);
  const st = await getState(env, chat);
  if (st.track !== track) st.spec = null;
  st.track = track; st.sub = null;
  const counts = subjectCounts((await getMods(env)).dis);
  const has = sid => variantsOf(sid, counts).length > 0;
  if (!st.spec || !SPECIAL[track].includes(st.spec)) {
    await putState(env, chat, st);
    const kb = SPECIAL[track].filter(has).map(sid => [{ text: SUBJ[sid], callback_data: 'p:' + sid }]);
    return send(env, chat, `مسار <b>${TRACK_NAME[track] || track}</b>. اختار مادتك التخصصية (واحدة بس):`, kb);
  }
  await putState(env, chat, st);
  const list = [...CORE, st.spec].filter(has);
  const kb = list.map(sid => [{ text: SUBJ[sid], callback_data: 's:' + sid }]);
  kb.push([{ text: 'غيّر المادة التخصصية', callback_data: 'chg' }]);
  return send(env, chat, `مسار <b>${TRACK_NAME[track] || track}</b>. اختار المادة:`, kb);
}

async function onSpec(env, chat, sid) {
  const st = await getState(env, chat);
  if (!st.track || !SPECIAL[st.track].includes(sid)) return onStart(env, chat);
  st.spec = sid; await putState(env, chat, st);
  return onTrack(env, chat, st.track);
}

async function startSubject(env, chat, key) {
  const st = await getState(env, chat);
  st.sub = key; await putState(env, chat, st);
  const [sid, lg] = key.split('|');
  const counts = subjectCounts((await getMods(env)).dis);
  if (!counts[key]) return send(env, chat, 'مفيش أسئلة في المادة دي لسه.');
  const others = variantsOf(sid, counts).filter(x => x !== lg);
  const okb = others.length ? others.map(x => [{ text: `نسخة ${LANG_AR[x] || x}`, callback_data: `s:${sid}|${x}` }]) : null;
  await send(env, chat, `تمام، <b>${esc(SUBJ[sid] || sid)}</b> (${LANG_AR[lg] || lg}). يلا بينا.`, okb);
  return serveQuestion(env, chat, st);
}

async function onSubject(env, chat, sid) {
  const counts = subjectCounts((await getMods(env)).dis);
  const vs = variantsOf(sid, counts);
  if (!vs.length) return send(env, chat, 'مفيش أسئلة في المادة دي لسه.');
  if (vs.length === 1) return startSubject(env, chat, sid + '|' + vs[0]);
  if (vs.includes('ar')) return startSubject(env, chat, sid + '|ar');
  const kb = vs.map(lg => [{ text: `${LANG_AR[lg] || lg} — ${counts[sid + '|' + lg]} سؤال`, callback_data: `s:${sid}|${lg}` }]);
  return send(env, chat, `<b>${SUBJ[sid]}</b>. اختار اللغة:`, kb);
}

// ---------- on-demand explanation for imported items: grounded in the book, cached once ----------
function exTokens(txt) {
  const raw = normTxt(String(txt || '')).split(/[^\p{L}\p{N}]+/u).filter(w => w.length >= 3 && !STOP.has(w));
  const out = [];
  for (const w of raw) { out.push(w); const st = stem(w); if (st && st !== w) out.push(st); }
  return [...new Set(out)];
}
async function exChunks(env, sid, txt) {
  const toks = exTokens(txt).slice(0, 14);
  if (!toks.length) return [];
  const match = toks.map(t => '"' + t.replace(/"/g, '') + '"' + (t.length >= 3 ? '*' : '')).join(' OR ');
  let rows = [];
  try {
    rows = (await env.DB.prepare('SELECT c.id AS id, c.book AS book, c.page AS page, c.text AS text, bm25(cf) AS s FROM cf JOIN chunks c ON c.id = cf.rowid WHERE cf MATCH ? AND cf.sid = ? ORDER BY s LIMIT 24').bind(match, sid).all()).results || [];
  } catch (e) { rows = []; }
  if (!rows.length) {
    const longest = [...toks].sort((a, b) => b.length - a.length).slice(0, 3);
    const w = longest.map(() => 'text LIKE ?').join(' OR ');
    try { rows = (await env.DB.prepare('SELECT id, book, page, text FROM chunks WHERE sid=? AND (' + w + ') ORDER BY id LIMIT 12').bind(sid, ...longest.map(t => '%' + t + '%')).all()).results || []; } catch (e) { rows = []; }
  }
  if (!rows.length) return bundleChunks(sid, toks, 24);
  const need = 1;
  const scored = [];
  for (const r of rows) {
    const nt = normTxt(r.text);
    let hit = 0;
    for (const t of toks) if (nt.includes(t)) hit++;
    if (hit >= need) scored.push({ r, hit });
  }
  scored.sort((a, b) => b.hit - a.hit);
  return scored.map(x => x.r);
}
function exWindows(text, size, step) {
  const t = String(text || '');
  const sz = size || 900, st = step || 700;
  const out = [];
  for (let i = 0; i < t.length; i += st) { out.push(t.slice(i, i + sz)); if (i + sz >= t.length) break; }
  return out.length ? out : [t];
}
function exPenalty(w) {
  const s = String(w || '');
  let p = 0;
  if (/Answer\s+the\s+Following|Exercise\s*\d|Answer\s*:|أجب\s+عن|تمارين|التدريب/i.test(s)) p -= 6;
  if (/(\.{4,}|…{3,}|_{4,})/.test(s)) p -= 6;
  const opt = (s.match(/(?:^|\n)\s*(?:[A-Da-d]|أ|ب|ج|د)\s*[.)\-:]\s+/g) || []).length;
  if (opt > 1) p -= 3 * (opt - 1);
  return p;
}
async function explainFor(env, q, correct) {
  const qt = String(q.qt || '').trim();
  if (qt) return { t: qt, s: 'كتاب الطالب — اقتباس مباشر' };
  return 'NO_TEXT';
  const ck = 'ex:' + q.id;
  try { const k = await env.QUIZ.get('qa:' + q.id); if (k) { const j = JSON.parse(k); if (j && j.t) return j; } } catch (e) {}
  const hit = await env.DB.prepare('SELECT a FROM qa WHERE k=?').bind(ck).first().catch(() => null);
  if (hit && hit.a) {
    if (hit.a === 'NONE') return 'NO_TEXT';
    try { const j = JSON.parse(hit.a); if (j && j.t) return j; } catch { return null; }
  }
  const wantAr = /[\u0600-\u06FF]/.test(String(q.q || ''));
  let chunks = await exChunks(env, q.sid, q.q);
  if (!chunks.length && q.u) chunks = await exChunks(env, q.sid, String(q.u) + ' ' + String(q.l || ''));
  chunks = chunks.filter(c => /[\u0600-\u06FF]/.test(String(c.text || '')) === wantAr).slice(0, 5);
  const markNone = () => env.DB.prepare('INSERT OR REPLACE INTO qa(k,a,ts) VALUES(?,?,?)').bind(ck, 'NONE', Date.now()).run().catch(() => {});
  if (!chunks.length) { await markNone(); return 'NO_TEXT'; }
  const right = q.o.find(o => correct === o.l || correct.startsWith(o.l)) || { t: '' };
  const qToks = exTokens(String(q.q || '') + ' ' + (q.o || []).map(o => o.t).join(' ')).slice(0, 30);
  const wins = [];
  for (const c of chunks) for (const w of exWindows(c.text)) {
    const nw = normTxt(w);
    let hit = 0;
    for (const t of qToks) if (nw.includes(t)) hit++;
    wins.push({ c, w, sc: hit + exPenalty(w) });
  }
  wins.sort((a, b) => b.sc - a.sc);
  const picked = []; let used = 0;
  for (const x of wins) { if (used >= 6000) break; picked.push(x); used += x.w.length; if (picked.length >= 6) break; }
  const ctx = picked.map(x => '[' + x.c.book + ' - صفحة ' + x.c.page + ']\n' + x.w).join('\n\n');
  const prompt =
    'أنت مساعد مذاكرة لمنهج البكالوريا المصرية، الصف الثاني الثانوي. اشرح للطالب ليه الإجابة الصح هي اللي تحت، وبس من النصوص المقتبسة من الكتاب تحت. ماتستخدمش أي معلومة من بره النصوص، وماتخمنش. اكتب ٢-٤ جمل بالعربي المصري البسيط، واذكر رقم الصفحة بين قوسين بعد كل معلومة بالشكل (صفحة 12). لو النصوص مش كفاية لتوضيح ليه الإجابة صح، اكتب NOTFOUND بس.\n\n' +
    'السؤال:\n' + String(q.q || '') + '\n\n' +
    'الاختيارات:\n' + q.o.map(o => o.l + ') ' + o.t).join('\n') + '\n\n' +
    'الإجابة الصح: ' + correct + ') ' + right.t + '\n\n' +
    'نصوص الكتاب:\n' + ctx;
  const out = await aiText(env, prompt, 20000);
  if (!out) return null;
  const t = out.trim().replace(/\s+/g, ' ');
  if (/^NOTFOUND\b/i.test(t) || t.length < 30) { return null; }
  const pages = [...new Set(chunks.map(c => c.page))].sort((a, b) => a - b).join('، ');
  const rec = { t: t.slice(0, 700), s: chunks[0].book + ' — صفحات: ' + pages };
  await env.DB.prepare('INSERT OR REPLACE INTO qa(k,a,ts) VALUES(?,?,?)').bind(ck, JSON.stringify(rec), Date.now()).run().catch(() => {});
  try { await env.QUIZ.put('qa:' + q.id, JSON.stringify(rec), { expirationTtl: QTTL }); } catch (e) {}
  return rec;
}

async function onAnswer(env, chat, n, idx) {
  n = Number(n);
  const [st, q, mods] = await Promise.all([getState(env, chat), loadQ(env, n), getMods(env)]);
  if (!q) return;
  const chosen = q.o[Number(idx)];
  if (!chosen) return;
  const next = [[{ text: 'سؤال تاني', callback_data: 'n:' + q.sid + '|' + (q.lg || 'ar') }, { text: 'غير المادة', callback_data: 'subs' }]];
  if (mods.dis[n]) return send(env, chat, 'السؤال ده اتقفل لأنه فيه غلط. جرّب سؤال تاني.', next);
  const key = await getAnswer(env, q);
  if (!key || !key.answer) {
    await send(env, chat, `معلش، السؤال ده مفيش له إجابة مسجلة. راجع الكتاب صفحة ${q.pg || '?'}.`, next);
    setBit(st.bits, n); await putState(env, chat, st);
    return;
  }
  const correct = String(key.answer).trim();
  const isRight = correct === chosen.l || correct.startsWith(chosen.l);
  setBit(st.bits, n);
  if (isRight) st.right++; else st.wrong++;
  await putState(env, chat, st);
  const head = isRight ? '✅ <b>صح</b>' : `❌ <b>غلط</b> — الإجابة الصح: <b>${esc(correct)}</b>`;
  const mark = q.o.map(o => (correct === o.l || correct.startsWith(o.l)) ? '✅' : (o.l === chosen.l ? '❌' : '▫️'));
  const body = `\n\n${optsText(q, mark)}\n\n${esc(key.explanation || '')}\n\n<i>${esc(SUBJ[q.sid] || q.sa)}${q.pg ? ' — صفحة ' + q.pg : ''}</i>`;
  const sent = await send(env, chat, head + body, next);
  if (!key.explanation) {
    try {
      const ex = await explainFor(env, q, correct);
      if (ex === 'NO_TEXT') {
        const uu = String(q.u || '').trim(), ll = String(q.l || '').trim();
        const where = uu && ll ? `الوحدة: ${uu} — الدرس: ${ll}` : uu ? `الوحدة: ${uu}` : ll ? `الدرس: ${ll}` : '';
        await send(env, chat, where ? `📖 الشرح في الكتاب — ${esc(where)}` : 'الشرح مش متاح للسؤال ده — بنك الأسئلة فيه الإجابة الصح، بس شرحها من الكتاب لسه مش متوفر.', next);
      }
      else if (ex) await send(env, chat, '<b>ليه؟</b>\n' + esc(ex.t) + '\n\n<i>' + esc(ex.s) + '</i>', next);
    } catch (e) {}
  }
  return sent;
}

async function onProgress(env, chat) {
  const st = await getState(env, chat);
  const total = st.right + st.wrong;
  const pct = total ? Math.round((st.right / total) * 100) : 0;
  const sid = st.sub ? st.sub.split('|')[0] : null;
  return send(env, chat,
    `<b>تقدمك</b>\nحليت: ${total} سؤال\nصح: ${st.right}\nغلط: ${st.wrong}\nالنسبة: ${pct}%\nالمادة: ${esc(SUBJ[sid] || 'لسه مفيش')}`);
}

async function onSubs(env, chat) {
  const st = await getState(env, chat);
  if (!st.track) return onStart(env, chat);
  return onTrack(env, chat, st.track);
}

// ---------- moderator corrections (groups only, plain Arabic, reply to a question) ----------
const normAr = t => String(t).replace(/[\u064B-\u065F\u0670\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/\s+/g, ' ').trim();
const RE_OFF = /^(?:السؤال )?(?:غلط|خطا|غلطه|اقفل|اقفله|احذف|احذفه|شيل|شيله)(?: السؤال)?[ !.]*$/;
const RE_ON = /^(?:افتح|فعل|رجع|رجعه)(?:ه)?(?: السؤال)?[ !.]*$/;
const RE_FIX = /^(?:الاجابه|الصح|الصحيحه|صححها|صحح|صحيح)(?: الصحيحه)?(?: هي| هو)?\s*[:\-]?\s*(ا|ب|ج|د)(?:\s*[:\-.،]\s*|\s+)?([\s\S]*)$/;
const NORM_LABELS = ['ا', 'ب', 'ج', 'د'];

async function isModerator(env, chat, uid) {
  const r = await api(env, 'getChatMember', { chat_id: chat, user_id: uid });
  const s = r && r.result && r.result.status;
  return s === 'creator' || s === 'administrator';
}

async function handleModerator(env, msg) {
  const chat = msg.chat.id;
  const rep = msg.reply_to_message;
  if (!rep || !rep.from || !rep.from.is_bot) return false;
  const t = normAr(msg.text);
  const isOff = RE_OFF.test(t), isOn = RE_ON.test(t), fixM = t.match(RE_FIX);
  if (!isOff && !isOn && !fixM) return false;
  const mm = /#(\d+)\s*$/.exec(rep.text || '');
  const q = mm && await loadQ(env, Number(mm[1]));
  if (!q) return false;
  if (!msg.from || !(await isModerator(env, chat, msg.from.id))) return false;
  const reply = txt => send(env, chat, txt, null, { reply_to_message_id: msg.message_id });
  if (isOff) { await setDisabled(env, q.n, true); await reply('تمام، السؤال ده اتقفل للكل.'); return true; }
  if (isOn) { await setDisabled(env, q.n, false); await reply('تمام، السؤال ده رجع تاني.'); return true; }
  const i = NORM_LABELS.indexOf(fixM[1]);
  if (i < 0 || i >= q.o.length) return false;
  // Take the explanation from the original words (not the normalized copy).
  const ot = msg.text.trim().split(/\s+/), nt = t.split(' ');
  let li = nt.findIndex((w, k) => k > 0 && new RegExp('^' + fixM[1] + '(?:[:\\-.،]|$)').test(w));
  if (li < 0) li = 1;
  const rest = ot.slice(li + 1).join(' ').replace(/^[:\-.،\s]+/, '').trim() || ot[li].replace(/^[^:\-.،]*[:\-.،]/, '').trim();
  const fix = { k: LABELS[i] };
  if (rest) fix.ex = rest.slice(0, 600);
  await setFix(env, q.n, fix);
  await reply(`تمام، الإجابة الصح للسؤال ده بقت (${LABELS[i]}).`);
  return true;
}

// ---------- group batch mode: any member asks, the bot posts native quiz polls ----------
const BATCH_RE = /^(?:يا\s+)?بكالوريا\s+(?:ي?(?:نزل|نزلي|انزل|نزلوا|ابعت|ابعتي|ابعتلي|ابعتوا|هات|هاتي|هاتلي|هاتوا|ارسل|ارسلي|ادي|ادينا|اديني|اعطني|اعطينا)\w*)\s*([\s\S]*)$/;
const BATCH_GAP = globalThis.__FAST ? 0 : 1500, BATCH_MAX = 20, BATCH_DEFAULT = 10, BATCH_COOLDOWN = 120000;
const AR_DIGITS = s => s.replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d));
// tolerant subject resolution: official name, informal name, with or without "ال", language names
const deAl = t => String(t).replace(/(^|\s)ال/g, '$1');
const SUBJ_ROOTS = [
  ['hist', ['تاريخ']],
  ['ar', ['عربي', 'لغه عربيه']],
  ['chem', ['كيميا']],
  ['phys', ['فيزياء', 'فيزيا', 'فزياء']],
  ['math', ['رياضه', 'رياضيات', 'ماث']],
  ['prog', ['برمجه', 'ذكاء']],
  ['acc', ['محاسبه', 'اكاونت']],
  ['bus', ['ادار', 'اعمال', 'بيزنس', 'بزنس']],
  ['psy', ['علم نفس', 'نفس']],
  ['fl2', ['لغات اجنبيه ثانيه', 'لغه اجنبيه ثانيه', 'لغه ثانيه', 'لغه تانيه', 'لغات تانيه']],
  ['fl1', ['لغه اجنبيه اولي', 'لغه اولي', 'لغه اجنبيه', 'لغه انجليزيه', 'لغه فرنسيه']],
];
const LANG_WORDS = [['en', ['انجليزي', 'انجليزيه', 'انكليزي', 'english']], ['fr', ['فرنسي', 'فرنساوي', 'فرنسيه', 'french']], ['de', ['الماني', 'المانيه']], ['es', ['اسباني', 'اسبانيه']], ['it', ['ايطالي', 'ايطاليا']]];
function resolveSubject(text) {
  const t = deAl(normAr(AR_DIGITS(text)));
  let lg = null;
  for (const [l, words] of LANG_WORDS) if (words.some(w => t.includes(w))) { lg = l; break; }
  let sid = null;
  for (const [s, words] of SUBJ_ROOTS) if (words.some(w => t.includes(w))) { sid = s; break; }
  if (sid === 'fl1' && lg && !['en', 'fr'].includes(lg)) sid = 'fl2';
  if (!sid && lg) sid = ['en', 'fr'].includes(lg) ? 'fl1' : 'fl2';
  return { sid, lg };
}
const NUM_IN = /(?:^|\s)(\d{1,3})(?!\d)/;
const NUM_WORDS = { 'سؤالين': 2, 'سؤالان': 2, 'اتنين': 2, 'اثنين': 2, 'اثنان': 2, 'ثلاث': 3, 'ثلاثه': 3, 'تلات': 3, 'تلاته': 3, 'اربع': 4, 'اربعه': 4, 'خمس': 5, 'خمسه': 5, 'ست': 6, 'سته': 6, 'سبع': 7, 'سبعه': 7, 'تمان': 8, 'تمانيه': 8, 'ثمان': 8, 'ثمانيه': 8, 'تسع': 9, 'تسعه': 9, 'عشر': 10, 'عشره': 10 };
function numIn(t) {
  const m = NUM_IN.exec(t);
  if (m) return m;
  for (const w of String(t).split(/\s+/)) if (Object.prototype.hasOwnProperty.call(NUM_WORDS, w)) return [w, String(NUM_WORDS[w])];
  return null;
}
const QUIZ_WORD = /(?:^|[\s\d])(?:سؤال|سؤالين|سؤالان|اسئله|استفتاء|استفتاءات|كويز|quiz|mcq)(?=\s|$|[.!؟?،,])/;
function parseBatch(text) {
  const m = BATCH_RE.exec(normAr(AR_DIGITS(text)));
  if (!m) return null;
  const rest = m[1] || '';
  const num = numIn(rest);
  const count = num ? Math.min(BATCH_MAX, Math.max(1, Number(num[1]))) : BATCH_DEFAULT;
  const r = resolveSubject(rest);
  return { count, sid: r.sid, lg: r.lg, natural: false };
}
// natural form: a number AND a quiz word AND a recognised subject, anywhere, any order, no prefix needed
function parseBatchNatural(text) {
  const t = normAr(AR_DIGITS(text));
  if (!QUIZ_WORD.test(t)) return null;
  const num = numIn(t);
  if (!num) return null;
  const r = resolveSubject(t);
  if (!r.sid) return null;
  return { count: Math.min(BATCH_MAX, Math.max(1, Number(num[1]))), sid: r.sid, lg: r.lg, natural: true };
}
// bare send-verb + subject, no count needed: "نزل تاريخ" -> default count
const SEND_VERB = /(?:^|\s)(?:نزل|نزلي|انزل|نزلوا|ابعت|ابعتي|ابعتلي|هات|هاتي|هاتلي|هاتوا|ارسل|ارسلي|ادي|اديني|ادينا|اعطني|اعطينا)(?=\s|$)/;
function parseBatchVerb(text) {
  const t = normAr(AR_DIGITS(text));
  if (!SEND_VERB.test(t)) return null;
  const r = resolveSubject(t);
  if (!r.sid) return null;
  const num = numIn(t);
  return { count: num ? Math.min(BATCH_MAX, Math.max(1, Number(num[1]))) : BATCH_DEFAULT, sid: r.sid, lg: r.lg, natural: true };
}
// ---------- plain Egyptian Arabic commands (no slash, no English) ----------
const ARA_HELP =
  '<b>تكلم معايا عربي عادي، من غير سلاش:</b>\n' +
  '• «ابدأ» أو «القائمة» — اختيار المسار والمواد\n' +
  '• «المواد» أو «غير المادة» — تختار مادة\n' +
  '• «سؤال» أو «امتحني» — سؤال جديد\n' +
  '• «تقدمي» أو «نتيجتي» — نتيجتك\n' +
  '• «نزّل 10 اسئله كيمياء» — امتحان (في الجروب اكتب «يا بكالوريا» قبلها)\n' +
  '• «امتحن نفسك» — اختبار المنهج كامل';
const ARA_TRACK_WORDS = [
  ['ادبي', 'arts-humanities'], ['اداره واعمال', 'business'], ['اداره و اعمال', 'business'],
  ['بيزنس', 'business'], ['هندسه وعلوم حاسب', 'engineering-computerscience'],
  ['هندسه و علوم حاسب', 'engineering-computerscience'], ['هندسه', 'engineering-computerscience'],
  ['طب وعلوم حياه', 'medicine-lifesciences'], ['طب و علوم حياه', 'medicine-lifesciences'],
  ['علوم حياه', 'medicine-lifesciences'], ['طب', 'medicine-lifesciences'],
];
const ARA_START = /^(?:ابدا|ابدا من الاول|ابدا المذاكره|يلا نبدا|نبدا|القائمه|المنيو|منيو|البدايه|سجلني|عايز ابدا|اختار مساري|مسار جديد|غير المسار|رجعت|من الاول|الرئيسيه)$/;
const ARA_SUBS = /^(?:المواد|قائمه المواد|مواد|غير الماده|اغير الماده|عايز اغير الماده|اختار ماده|ماده تانيه|غير الماده التخصصيه|اختار مادتي)$/;
const ARA_QUIZ = /^(?:سؤال|سؤال جديد|سؤال تاني|سؤال كمان|هات سؤال|هاتلي سؤال|عايز سؤال|اسالني|اسالني سؤال|امتحني|كمل|يلا سؤال|اختبرني سؤال)$/;
const ARA_PROGRESS = /^(?:تقدمي|نتيجتي|درجاتي|مستواي|انا فين|كام حليت|احصائياتي|النتيجه|نتيجتي ايه)$/;
const ARA_HELP_RE = /^(?:المساعده|اوامرك|الاوامر|اوامر البوت|ازاي استخدمك|ازاي استعمل البوت|تقدر تعمل ايه)$/;
function arabicIntent(text, isGroup) {
  let t = normAr(AR_DIGITS(text)).replace(/[؟?!.،]+$/, '').trim();
  const m = /^(?:يا\s+)?بكالوريا\s+([\s\S]+)$/.exec(t);
  if (m) t = m[1].trim();
  else if (isGroup) return null;
  if (ARA_START.test(t)) return { k: 'start' };
  if (ARA_SUBS.test(t)) return { k: 'subs' };
  if (ARA_QUIZ.test(t)) return { k: 'quiz' };
  if (ARA_PROGRESS.test(t)) return { k: 'progress' };
  if (ARA_HELP_RE.test(t)) return { k: 'help' };
  if (/(?:^|\s)(?:مسار|مساري)(?:\s|$)/.test(t) || /^(?:انا|عايز|ادخل|سجل)/.test(t)) {
    const tr = ARA_TRACK_WORDS.find(([w]) => t === w || t.endsWith(' ' + w));
    if (tr) return { k: 'track', v: tr[1] };
  }
  const sb = /^(?:ماده|عايز ماده|اختار ماده|انا في ماده)\s+([\s\S]+)$/.exec(t);
  if (sb) return { k: 'subject', v: sb[1] };
  return null;
}
async function runArabic(env, msg, a) {
  const chat = msg.chat.id;
  if (a.k === 'start') return onStart(env, chat);
  if (a.k === 'subs') return onSubs(env, chat);
  if (a.k === 'quiz') { const st = await getState(env, chat); return serveQuestion(env, chat, st); }
  if (a.k === 'progress') return onProgress(env, chat);
  if (a.k === 'help') return send(env, chat, CAPS + '\n\n' + ARA_HELP);
  if (a.k === 'track') return onTrack(env, chat, a.v);
  if (a.k === 'subject') {
    const r = resolveSubject(a.v);
    if (!r.sid) return send(env, chat, 'مش لاقي المادة دي. المواد: ' + Object.values(SUBJ).join('، '));
    return onSubject(env, chat, r.sid);
  }
  return null;
}
function parseBatchGroup(text) {
  const t = normAr(AR_DIGITS(text));
  if (!SEND_VERB.test(t) || !QUIZ_WORD.test(t)) return null;
  const r = resolveSubject(t);
  if (!r.sid) return null;
  const num = numIn(t);
  return { count: num ? Math.min(BATCH_MAX, Math.max(1, Number(num[1]))) : BATCH_DEFAULT, sid: r.sid, lg: r.lg, natural: true };
}
function batchIntro(sid, asked, avail, shown, withEv) {
  const name = '<b>' + esc(SUBJ[sid]) + '</b>';
  const head = asked > avail
    ? `مفيش ${asked} سؤال في ${name}، فيه ${avail} بس. هنزّل ${shown}.`
    : `تمام، هنزّل ${shown} سؤال في ${name}.`;
  return head + (withEv ? ' جاوبوا على الأسئلة وهتظهر الإجابة مع الشرح.' : ' جاوبوا على الأسئلة وهتظهر الإجابة الصح.');
}
function batchKeys(sid, lg, counts) {
  const keys = Object.keys(counts).filter(k => k.startsWith(sid + '|') && counts[k] > 0);
  if (lg) { const e = keys.filter(k => k.endsWith('|' + lg)); if (e.length) return e; }
  const ar = keys.filter(k => k.endsWith('|ar'));
  return ar.length ? ar : keys;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function postPoll(env, chat, q, key) {
  const idx = q.o.findIndex(o => key.answer === o.l || String(key.answer).startsWith(o.l));
  const okPoll = idx >= 0 && q.o.length >= 2 && q.o.length <= 10 && !q.ps && q.q.length <= 300 && q.o.every(o => o.t.length <= 100);
  let last = '';
  if (okPoll) {
    const expl = ((key.explanation || '') + (q.pg ? ` (صفحة ${q.pg})` : '')).slice(0, 200);
    for (let t = 0; t < 3; t++) {
      const r = await api(env, 'sendPoll', {
        chat_id: chat, question: q.q, options: q.o.map(o => o.t), type: 'quiz', correct_option_id: idx,
        explanation: expl, is_anonymous: false,
      });
      if (r && r.ok) return { ok: true, err: '' };
      last = (r && (r.description || r.error_code || 'poll_failed')) || 'poll_failed';
      const ra = r && r.parameters && r.parameters.retry_after;
      if (ra && ra <= 20) { await sleep((ra + 1) * 1000); continue; }
      break;
    }
  } else {
    last = 'not_poll_safe';
  }
  const m = questionMessage(q);
  const r = await send(env, chat, m.text, m.kb);
  if (r && r.ok) return { ok: true, err: '' };
  return { ok: false, err: last || ((r && (r.description || r.error_code)) || 'send_failed') };
}

async function handleBatch(env, msg, req) {
  const chat = msg.chat.id;
  const st = await getState(env, chat);
  const mods = await getMods(env);
  const counts = subjectCounts(mods.dis);
  let sid = req.sid, lg = req.lg;
  if (!sid && st.sub) { sid = st.sub.split('|')[0]; lg = lg || st.sub.split('|')[1]; }
  const reply = txt => send(env, chat, txt, null, { reply_to_message_id: msg.message_id });
  if (!sid) {
    return reply('تحب أنزل أسئلة في أنهي مادة؟ مثال: يا بكالوريا نزل 10 اسئلة في التاريخ');
  }
  const keys = batchKeys(sid, lg, counts);
  if (!keys.length) {
    const have = [...new Set(Object.keys(counts).filter(k => counts[k] > 0).map(k => k.split('|')[0]))];
    let list = have;
    if (st.track && SPECIAL[st.track]) list = have.filter(s => CORE.includes(s) || SPECIAL[st.track].includes(s));
    return reply('مش لاقي المادة دي. المواد المتاحة: ' + list.map(s => SUBJ[s]).join('، ') + '.\nمثال: يا بكالوريا نزل 10 اسئلة في التاريخ');
  }
  const wait = st.bt + BATCH_COOLDOWN - Date.now();
  if (wait > 0) return reply(`استنى شوية، آخر دفعة نزلت من أقل من دقيقتين. جرّب تاني بعد ${Math.ceil(wait / 1000)} ثانية.`);
  st.bt = Date.now(); st.sub = keys[0];
  // pick unseen first, then start over when the group has seen everything
  const all = keys.flatMap(k => INDEX[k]).filter(n => !mods.dis[n]);
  const avail = all.length;
  if (!avail) return reply('مفيش أسئلة متاحة في المادة دي دلوقتي.');
  let pool = all.filter(n => !hasBit(st.bits, n));
  if (pool.length < req.count) { for (const n of all) st.bits[n >> 3] &= ~(1 << (n & 7)); pool = all; }
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  const picked = pool.slice(0, Math.min(req.count, pool.length));
  for (const n of picked) setBit(st.bits, n);
  await putState(env, chat, st);
  const qs = picked.map(n => loadQ(env, n)).filter(Boolean);
  const withEv = qs.some(q => String(q.ev || '').trim());
  await send(env, chat, batchIntro(sid, req.count, avail, qs.length, withEv), null, { reply_to_message_id: msg.message_id });
  const t0 = Date.now();
  let done = 0, stopped = '';
  const fails = [];
  for (const q of qs) {
    if (Date.now() - t0 > 50000) { stopped = 'time'; break; }
    const key = await getAnswer(env, q);
    if (!key || !key.answer) { fails.push(q.id + ':nokey'); continue; }
    const r = await postPoll(env, chat, q, key);
    if (r.ok) done++; else fails.push(q.id + ':' + String(r.err).slice(0, 60));
    await sleep(BATCH_GAP);
  }
  const log = { at: Date.now(), chat: String(chat), text: String(msg.text || '').slice(0, 120), asked: req.count, avail, picked: picked.length, rows: qs.length, done, stopped, fails: fails.slice(0, 10) };
  try { await env.QUIZ.put('bl:' + chat, JSON.stringify(log), { expirationTtl: 604800 }); } catch {}
  if (done < qs.length) {
    const why = stopped === 'time' ? ' (تليجرام كان بيبطّأ الإرسال)' : '';
    await send(env, chat, `نزلت ${done} سؤال من ${qs.length}${why}. جرّب تاني بعد شوية.`);
  }
  return true;
}

// ---------- free question (tutor): answers only from the book text (D1 chunks, FTS5) ----------
const STOP = new Set(["a", "an", "and", "are", "as", "at", "avec", "be", "by", "ce", "ces", "cet", "cette", "comment", "dans", "de", "des", "du", "est", "et", "for", "from", "how", "in", "is", "it", "la", "le", "les", "of", "on", "or", "par", "pour", "pourquoi", "qu", "que", "quoi", "sur", "that", "the", "these", "this", "those", "to", "un", "une", "what", "which", "who", "whom", "whose", "why", "with", "اذ", "اذا", "اذكر", "اجاب", "صحيح", "وفقا", "طبقا", "الاتيه", "اتي", "يلي", "مما", "عباره", "عبارات", "تاليه", "تالي", "بالنسبه", "خاصه", "عامه", "ازاي", "اشرح", "اشرحلي", "اعطني", "التي", "الذي", "الذين", "اللي", "الى", "الي", "ان", "انه", "انها", "او", "اي", "ايه", "بعد", "بعض", "بين", "تكون", "تلك", "ثم", "حتي", "حيث", "خلال", "دا", "ده", "دي", "ذلك", "شرح", "عرف", "على", "علي", "عن", "عند", "غير", "فقط", "في", "قبل", "قد", "قوله", "قولي", "كان", "كانت", "كل", "كما", "كيف", "لا", "لك", "لكن", "لم", "لماذا", "لن", "لي", "ليا", "ليه", "ما", "ماذا", "مثل", "مع", "معني", "من", "نحو", "هذا", "هذه", "هل", "هم", "هو", "هي", "والي", "وضح", "وما", "وهو", "وهي", "يعني", "يكون"]);
const AR_MAP = { 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ة': 'ه', 'ى': 'ي', '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9' };
const normTxt = s => String(s).normalize('NFD').toLowerCase().replace(/[\u0300-\u036f\u064b-\u065f\u0670\u0640]/g, '').normalize('NFC').replace(/[أإآٱةى٠-٩]/g, c => AR_MAP[c]);
const PRE = ['وال', 'بال', 'كال', 'فال', 'لل', 'ال'];
const SUF = ['هما', 'تين', 'ات', 'ون', 'ين', 'ان', 'ها', 'هم', 'هن', 'كم', 'كن', 'نا', 'تي', 'يه', 'ه', 'ي', 'ك', 'ت'];
function cutPre(w) { for (const p of PRE) if (w.length - p.length >= 2 && w.startsWith(p)) return w.slice(p.length); return w; }
function stem(w) {
  w = cutPre(w);
  for (let k = 0; k < 2; k++) {
    let hit = false;
    for (const x of SUF) if (w.length - x.length >= 3 && w.endsWith(x)) { w = w.slice(0, -x.length); hit = true; break; }
    if (!hit) break;
  }
  return w;
}
function tokensOf(s) {
  const out = [];
  for (const raw0 of normTxt(s).split(/[^\p{L}\p{N}]+/u)) {
    if (!raw0) continue;
    const raw = cutPre(raw0);
    const w = stem(raw0);
    if (w.length < 2 || STOP.has(w) || STOP.has(raw)) continue;
    out.push(w);
  }
  return out;
}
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

async function retrieve(env, sid, toks) {
  if (!toks.length) return [];
  if (dbOff()) return bundleRetrieve(sid, toks);
  const match = toks.map(t => '"' + t.replace(/"/g, '') + '"' + (t.length >= 4 ? '*' : '')).join(' OR ');
  let rows = [];
  try {
    rows = (await env.DB.prepare(
      'SELECT c.id AS id, c.book AS book, c.page AS page, c.text AS text, bm25(cf) AS s FROM cf JOIN chunks c ON c.id = cf.rowid WHERE cf MATCH ? AND cf.sid = ? ORDER BY s LIMIT 24'
    ).bind(match, sid).all()).results || [];
  } catch { return bundleRetrieve(sid, toks); }
  const need = toks.length >= 3 ? 2 : 1;
  const scored = [];
  for (const r of rows) {
    const nt = normTxt(r.text);
    let hit = 0;
    for (const t of toks) if (nt.includes(t)) hit++;
    if (hit >= need) scored.push({ r, hit });
  }
  scored.sort((a, b) => b.hit - a.hit || a.r.s - b.r.s);
  const top = scored.slice(0, 4).map(x => x.r);
  return top.length ? top : bundleRetrieve(sid, toks);
}
const NOT_IN_BOOK = 'مش لاقي ده في كتاب المادة، ومبحبش أجاوب من غير مصدر. جرّب تصيغ السؤال بكلمات الكتاب. لو سؤالك عام استخدم تطبيق بكالوريا: ' + APP_URL;
async function onAsk(env, chat, text) {
  const st = await getState(env, chat);
  if (!st.sub) {
    return send(env, chat, 'اختار مادة الأول من /subjects وبعدين اسألني في منهجها. للدردشة الحرة: ' + APP_URL, [[{ text: 'تطبيق بكالوريا 📱', url: APP_URL }]]);
  }
  const sid = st.sub.split('|')[0];
  const toks = [...new Set(tokensOf(text))].slice(0, 12);
  const ckey = sid + '|' + [...toks].sort().join(' ');
  const noBook = [[{ text: 'تطبيق بكالوريا 📱', url: APP_URL }, { text: 'امتحنّي', callback_data: 'n' }]];
  if (!toks.length) return send(env, chat, NOT_IN_BOOK, noBook);
  let hit = null;
  if (!dbOff()) { try { hit = await env.DB.prepare('SELECT a FROM qa WHERE k=?').bind(ckey).first(); dbOk(); } catch (e) { dbFail(); } }
  const again = [[{ text: 'اسأل تاني', callback_data: 'ask' }, { text: 'امتحنّي', callback_data: 'n' }]];
  if (hit) return send(env, chat, hit.a === 'NOTFOUND' ? NOT_IN_BOOK : hit.a, hit.a === 'NOTFOUND' ? noBook : again);
  if (dbOff()) return send(env, chat, 'الأسئلة الحرة واقفة مؤقتًا. كمّل امتحانات: دوس /quiz.', [[{ text: 'امتحنّي', callback_data: 'n:' + st.sub }]]);
  const chunks = await retrieve(env, sid, toks);
  if (!chunks.length) return send(env, chat, NOT_IN_BOOK, noBook);
  const day = cairoDay();
  if (st.aid !== day) { st.aid = day; st.ain = 0; }
  if (st.ain >= AI_CAP) {
    return send(env, chat, `وصلت للحد اليومي للأسئلة الحرة (${AI_CAP} أسئلة). بكرة يتجدد، وفي الوقت ده كمّل امتحانات.`, [[{ text: 'امتحنّي', callback_data: 'n' }]]);
  }
  st.ain++;
  await putState(env, chat, st);
  const ctx = chunks.map(c => `[${c.book} - صفحة ${c.page}]\n${String(c.text).slice(0, 1200)}`).join('\n\n');
  const prompt =
    'أنت مساعد مذاكرة لمنهج البكالوريا المصرية، الصف الثاني الثانوي. جاوب على سؤال الطالب بالعربي المصري البسيط، وبس من النصوص المقتبسة من الكتاب تحت.\n' +
    'قواعد: ماتستخدمش أي معلومة مش موجودة في النصوص. اكتب رقم الصفحة بين قوسين بعد كل معلومة، بالشكل (صفحة 12). في حدود 120 كلمة.\n' +
    'لو الإجابة مش موجودة في النصوص رد بكلمة NOTFOUND بس.\n\n' +
    'نصوص الكتاب:\n' + ctx + '\n\nسؤال الطالب:\n' + text;
  await api(env, 'sendChatAction', { chat_id: chat, action: 'typing' });
  const answer = await aiText(env, prompt);
  if (!answer) {
    return send(env, chat, 'الذكاء الاصطناعي مشغول دلوقتي ومقدرتش أجاوب على سؤالك. جرّب تاني بعد شوية، وفي الوقت ده دوس /quiz وكمّل أسئلة.',
      [[{ text: 'امتحنّي', callback_data: 'n' }]]);
  }
  const clean = answer.trim();
  let final, kb;
  if (/^NOTFOUND\b/i.test(clean)) { final = 'NOTFOUND'; }
  else {
    const pages = [...new Set(chunks.map(c => c.page))].sort((x, y) => x - y);
    final = (esc(clean).slice(0, 3300) + `\n\n<i>${esc(chunks[0].book)} - صفحات: ${pages.join('، ')}</i>`);
  }
  if (!dbOff()) { try { await env.DB.prepare('INSERT OR REPLACE INTO qa(k,a,ts) VALUES(?,?,?)').bind(ckey, final, Date.now()).run(); } catch (e) { dbFail(); } }
  if (final === 'NOTFOUND') return send(env, chat, NOT_IN_BOOK, noBook);
  return send(env, chat, final, again);
}

// ---------- photo / file: read it, then match the bank or answer from the book ----------
const VISION_MODELS = [['gemini-3.5-flash-lite', 30000], ['gemini-3.1-flash-lite-preview', 30000], ['gemini-flash-lite-latest', 30000], ['gemma-4-31b-it', 45000], ['gemma-4-26b-a4b-it', 35000]];
async function aiVision(env, prompt, mime, dataB64) {
  const key = env.GEMINI_KEY;
  if (!key) return (await aiVisionChain(env, prompt, mime, dataB64)) || null;
  for (const [model, ms] of (Date.now() < GEMINI_DEAD_UNTIL ? [] : VISION_MODELS)) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), ms);
    try {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST', signal: ctl.signal,
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }, { inline_data: { mime_type: mime, data: dataB64 } }] }] }),
      });
      clearTimeout(timer);
      if (r.status === 401) { GEMINI_DEAD_UNTIL = Date.now() + 600000; break; }
      if (r.status === 429 || r.status === 403 || !r.ok) continue;
      const j = await r.json();
      const txt = (j.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('').trim();
      if (txt) return txt;
    } catch { clearTimeout(timer); continue; }
  }
  const wa = await aiVisionChain(env, prompt, mime, dataB64);
  if (wa) return wa;
  return null;
}
const b64enc = buf => { const b = new Uint8Array(buf); let s = ''; const CH = 0x8000; for (let i = 0; i < b.length; i += CH) s += String.fromCharCode.apply(null, b.subarray(i, i + CH)); return btoa(s); };
async function tgFile(env, fileId) {
  const r = await api(env, 'getFile', { file_id: fileId });
  if (!r || !r.ok || !r.result || !r.result.file_path) return null;
  const res = await fetch(`https://api.telegram.org/file/bot${env.BOT_TOKEN}/${r.result.file_path}`);
  if (!res.ok) return null;
  const buf = await res.arrayBuffer();
  return { buf, size: buf.byteLength };
}
const IMG_CAP = 10;
async function imgCap(env, chat) {
  const k = `img:${chat}:${cairoDay()}`;
  const cur = Number((await env.QUIZ.get(k)) || 0);
  if (cur >= IMG_CAP) return false;
  await env.QUIZ.put(k, String(cur + 1), { expirationTtl: 90000 });
  return true;
}
async function findQuestion(env, text) {
  const toks = [...new Set(tokensOf(text))].filter(t => t.length >= 3);
  if (toks.length < 2) return null;
  const hits = Object.create(null);
  for (const t of toks) {
    const arr = TOK[t];
    if (!arr) continue;
    for (let i = 0; i < arr.length; i++) hits[arr[i]] = (hits[arr[i]] || 0) + 1;
  }
  let best = null, bestScore = 0;
  for (const key in hits) {
    const n = Number(key);
    const cnt = TOK_COUNT[n] || 1;
    const score = hits[key] / Math.max(3, Math.min(toks.length, cnt));
    if (score >= 0.55 && score > bestScore) { bestScore = score; best = n; }
  }
  return best === null ? null : loadQ(env, best);
}
async function serveFound(env, chat, q) {
  const m = questionMessage(q);
  const r = await send(env, chat, m.text, m.kb);
  const mid = r && r.result && r.result.message_id;
  if (mid) await env.QUIZ.put(`m:${chat}:${mid}`, q.id, { expirationTtl: 604800 });
  return r;
}
async function onMedia(env, msg) {
  const chat = msg.chat.id;
  const doc = msg.document;
  if (doc && doc.file_size && doc.file_size > 20 * 1024 * 1024) return send(env, chat, 'الملف أكبر من 20 ميجا، مش هقدر أقراه. ابعت أول كام صفحة بس.');
  if (!(await imgCap(env, chat))) return send(env, chat, `وصلت للحد اليومي للصور (${IMG_CAP} صور في اليوم). يتجدد بكرة، أو اكتب السؤال كتابة وأنا أجاوبك.`);
  await send(env, chat, msg.photo ? 'بقرا الصورة…' : 'بقرا الملف…');
  let file = null, mime = null;
  if (msg.photo) { const p = msg.photo[msg.photo.length - 1]; file = await tgFile(env, p.file_id); mime = 'image/jpeg'; }
  else if (doc) { file = await tgFile(env, doc.file_id); mime = doc.mime_type || 'application/pdf'; }
  if (!file) return send(env, chat, 'مقدرتش أنزّل الملف. ابعت تاني.');
  if (file.size > 18 * 1024 * 1024) return send(env, chat, 'الملف كبير على القراءة. ابعت صورة أو أول كام صفحة.');
  const isPdf = String(mime).includes('pdf');
  const prompt = isPdf
    ? 'اقرأ أول 5 صفحات من الملف فقط، واستخرج نص أول سؤال موجود فيها كما هو، بدون شرح وبدون إجابة، ثم اكتب سطرا اخيرا بالشكل: صفحة N'
    : 'استخرج نص السؤال الموجود في الصورة كما هو، بالعربي، بدون شرح وبدون إجابة. لو في اختيارات اكتبها بعد السؤال.';
  const read = await aiVision(env, prompt, mime, b64enc(file.buf));
  if (!read) return send(env, chat, 'مقدرتش أقرا الملف دلوقتي (الموديل مشغول). جرّب تاني بعد شوية أو اكتب السؤال كتابة.');
  const text = read.trim().slice(0, 1500);
  const found = await findQuestion(env, text);
  if (found) { await send(env, chat, 'لقيت السؤال ده في بنك الأسئلة 👇'); return serveFound(env, chat, found); }
  const pg = (text.match(/صفحة\s*(\d+)/) || [])[1];
  await send(env, chat, 'السؤال ده مش في بنك الأسئلة، فجاوبته من الكتاب' + (pg ? ` (صفحة ${pg})` : '') + ':');
  return onAsk(env, chat, text);
}

// ---------- force-join gate ----------
const CHANNEL_LINK = 'https://t.me/REPLACE_WITH_YOUR_CHANNEL_INVITE';
const GM = new Map(); // uid -> expiry ms, isolate-level cache
let GATE_ID = null, GATE_AT = 0;
async function gateOk(env, uid, chat) {
  if (!GATE_ID || Date.now() - GATE_AT > 300000) { GATE_ID = (await env.QUIZ.get('gate:id')) || ''; GATE_AT = Date.now(); }
  if (!GATE_ID) return true; // channel id not confirmed yet: fail open
  const now = Date.now();
  if ((GM.get(uid) || 0) > now) return true;
  const priv = String(chat) === String(uid);
  let st = null;
  if (priv) { st = await getState(env, chat); if (st.gm > now) { GM.set(uid, st.gm); return true; } }
  const r = await api(env, 'getChatMember', { chat_id: Number(GATE_ID), user_id: uid });
  if (!r || !r.ok) {
    if (now - (GM.get('err') || 0) > 60000) { GM.set('err', now); await env.QUIZ.put('gate:err', JSON.stringify({ at: now, r: r && (r.description || r.error) }), { expirationTtl: 86400 }); }
    return false; // fail closed (the bot is confirmed admin of the channel)
  }
  const s = r.result && r.result.status;
  const ok = s === 'creator' || s === 'administrator' || s === 'member' || (s === 'restricted' && r.result.is_member);
  if (ok) {
    const until = now + 600000; GM.set(uid, until);
    if (priv) { st.gm = until; try { await putState(env, chat, st); } catch {} }
  }
  return ok;
}
async function gateBlock(env, chat) {
  return send(env, chat, 'لازم تشترك في القناة الأول عشان تستخدم البوت، وبعدين دوس "اشتركت".',
    [[{ text: 'اشترك في القناة', url: CHANNEL_LINK }], [{ text: 'اشتركت ✅', callback_data: 'chk' }]]);
}

// ---------- entry ----------
export default {
  async fetch(request, env0) {
    const env = Object.create(env0); env._u = new Map();
    const durl = new URL(request.url);
    if (durl.pathname === '/debug/q' || durl.pathname === '/debug/list' || durl.pathname === '/debug/explain' || durl.pathname === '/debug/diag' || durl.pathname === '/debug/ai' || durl.pathname === '/debug/batch' || durl.pathname === '/debug/batchlog' || durl.pathname === '/debug/ret') {
      const tok = durl.searchParams.get('token') || request.headers.get('x-debug-token') || '';
      if (tok !== DEBUG_TOKEN) return new Response('forbidden', { status: 403 });
      if (durl.pathname === '/debug/ret') {
        const sid = durl.searchParams.get('sid') || '';
        const txt = durl.searchParams.get('q') || '';
        const tt = durl.searchParams.get('t') || '';
        const CT = tt === '2' ? 'chunks2' : tt === '3' ? 'chunks3' : 'chunks';
        const CF = tt === '2' ? 'cf2' : tt === '3' ? 'cf3' : 'cf';
        const mk = toks => toks.map(t => '"' + t.replace(/"/g, '') + '"' + (t.length >= 3 ? '*' : '')).join(' OR ');
        const wantAr = /[\u0600-\u06FF]/.test(txt);
        const out = { ok: true, sid, t: CT, q: txt.slice(0, 120) };
        const ta = exTokens(txt).slice(0, 14);
        out.ex_tokens = ta.slice(0, 8);
        try { const c = await env.DB.prepare(`SELECT count(*) c FROM ${CF} WHERE ${CF} MATCH ? AND ${CF}.sid=?`).bind(mk(ta), sid).first(); out.ex_fts = c ? c.c : 0; } catch (e) { out.ex_fts = -2; out.ex_err = String(e).slice(0, 120); }
        if (out.ex_fts > 0) {
          const rs = (await env.DB.prepare(`SELECT c.book AS book, c.page AS page, c.text AS text FROM ${CF} JOIN ${CT} c ON c.id = ${CF}.rowid WHERE ${CF} MATCH ? AND ${CF}.sid = ? ORDER BY bm25(${CF}) LIMIT 24`).bind(mk(ta), sid).all()).results || [];
          const f = rs.filter(r => /[\u0600-\u06FF]/.test(String(r.text || '')) === wantAr);
          out.ex_rows = rs.length; out.ex_after_lang = f.length;
          out.ex_top = f.slice(0, 3).map(r => ({ book: r.book, page: r.page, len: String(r.text || '').length, snip: String(r.text || '').slice(0, 90) }));
        } else { out.ex_rows = 0; out.ex_after_lang = 0; out.ex_top = []; }
        const tb = [...new Set(tokensOf(txt))].slice(0, 12);
        out.ask_tokens = tb.slice(0, 8);
        try { const c = await env.DB.prepare(`SELECT count(*) c FROM ${CF} WHERE ${CF} MATCH ? AND ${CF}.sid=?`).bind(mk(tb), sid).first(); out.ask_fts = c ? c.c : 0; } catch (e) { out.ask_fts = -2; }
        let hits = 0;
        if (out.ask_fts > 0) {
          const rs = (await env.DB.prepare(`SELECT c.book AS book, c.page AS page, c.text AS text FROM ${CF} JOIN ${CT} c ON c.id = ${CF}.rowid WHERE ${CF} MATCH ? AND ${CF}.sid = ? ORDER BY bm25(${CF}) LIMIT 24`).bind(mk(tb), sid).all()).results || [];
          const need = tb.length >= 3 ? 2 : 1;
          for (const r of rs) { const nt = normTxt(r.text); let h = 0; for (const t of tb) if (nt.includes(t)) h++; if (h >= need) hits++; }
        }
        out.ask_hits = hits;
        return Response.json(out, { headers: { 'cache-control': 'no-store' } });
      }
      if (durl.pathname === '/debug/batchlog') {
        const chat = durl.searchParams.get('chat') || '';
        const raw = await env.QUIZ.get('bl:' + chat);
        return Response.json({ ok: true, chat, log: raw ? JSON.parse(raw) : null }, { headers: { 'cache-control': 'no-store' } });
      }
      if (durl.pathname === '/debug/batch') {
        const text = durl.searchParams.get('text') || '';
        const chat = durl.searchParams.get('chat') || '0';
        const pre = parseBatch(text);
        const nat = pre ? null : (parseBatchNatural(text) || parseBatchVerb(text));
        const req = pre || nat;
        if (!req) return Response.json({ ok: true, text, matched: false }, { headers: { 'cache-control': 'no-store' } });
        const st = await getState(env, chat);
        const mods = await getMods(env);
        const counts = subjectCounts(mods.dis);
        let sid = req.sid, lg = req.lg, fromState = false;
        if (!sid && st.sub) { sid = st.sub.split('|')[0]; lg = lg || st.sub.split('|')[1]; fromState = true; }
        const keys = sid ? batchKeys(sid, lg, counts) : [];
        const all = keys.flatMap(k => INDEX[k]).filter(n => !mods.dis[n]);
        const take = Math.min(req.count, all.length);
        const sample = all.slice(0, Math.min(take, 3));
        const items = [];
        if (sample.length) {
          const marks = sample.map(() => '?').join(',');
          const rows = (await env.DB.prepare(`SELECT n,id,data,k,ev,qt FROM q WHERE n IN (${marks})`).bind(...sample).all()).results || [];
          for (const r of rows) {
            const q = Object.assign(JSON.parse(r.data), { n: r.n, id: r.id });
            const ans = (r.k || '').trim();
            const idx = q.o.findIndex(o => ans === o.l || ans.startsWith(o.l));
            const okPoll = idx >= 0 && q.o.length >= 2 && q.o.length <= 10 && !q.ps && q.q.length <= 300 && q.o.every(o => o.t.length <= 100);
            items.push({ id: q.id, sid: q.sid, okPoll, correct_index: idx, options: q.o.length, expl_len: String(r.ev || '').length, question: String(q.q || '').slice(0, 70) });
          }
        }
        return Response.json({ ok: true, text, matched: true, matcher: pre ? 'prefix' : 'natural', asked: req.count, sid,
          subject: sid ? SUBJ[sid] : null, lg, from_state: fromState, keys: keys.length, available: all.length, planned: take,
          short: req.count > all.length, cooldown_left_ms: Math.max(0, (st.bt || 0) + BATCH_COOLDOWN - Date.now()),
          intro_preview: sid ? batchIntro(sid, req.count, all.length, take, items.some(i => i.expl_len > 0)) : null, items }, { headers: { 'cache-control': 'no-store' } });
      }
      if (durl.pathname === '/debug/list') {
        const sid = durl.searchParams.get('sid') || '';
        const n = Math.min(Math.max(Number(durl.searchParams.get('n') || 10) || 10, 1), 60);
        const off = Math.max(Number(durl.searchParams.get('offset') || 0) || 0, 0);
        const rs = (await env.DB.prepare("SELECT n,id,data,k,ev,qt FROM q WHERE data LIKE ? ORDER BY n LIMIT ? OFFSET ?").bind('%"sid":"' + sid + '"%', n, off).all()).results || [];
        const total = await env.DB.prepare("SELECT count(*) c FROM q WHERE data LIKE ?").bind('%"sid":"' + sid + '"%').first();
        return Response.json({ ok: true, sid, served_in_subject: total ? total.c : 0, offset: off, returned: rs.length, questions: rs.map(r => {
          let q = {}; try { q = JSON.parse(r.data); } catch {}
          return { id: r.id, n: r.n, page: q.pg || null, has_passage: !!q.ps, key_source: r.k ? 'bank' : null, explanation_empty: !(r.ev || ''), stem: String(q.q || '').slice(0, 70) };
        }) }, { headers: { 'cache-control': 'no-store' } });
      }
      if (durl.pathname === '/debug/ai') {
        const model = durl.searchParams.get('m') || 'gemini-flash-lite-latest';
        const ks = [env.GEMINI_KEY, env.GEMINI_KEY_2, env.GEMINI_KEY_3].filter(Boolean);
        const out = [];
        for (let i = 0; i < ks.length; i++) {
          const t0 = Date.now();
          let st = 0, body = '';
          try {
            const r = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + model + ':generateContent', {
              method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': ks[i] },
              body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'قل تمام' }] }] }),
              signal: AbortSignal.timeout(15000),
            });
            st = r.status; body = (await r.text()).slice(0, 900);
          } catch (e) { st = -1; body = String(e).slice(0, 120); }
          out.push({ key: i + 1, status: st, ms: Date.now() - t0, body });
        }
        return Response.json({ ok: true, model, keys: ks.length, results: out }, { headers: { 'cache-control': 'no-store' } });
      }
      if (durl.pathname === '/debug/diag') {
        const kk = durl.searchParams.get('id') || '';
        const rw = await env.DB.prepare('SELECT n,id,data,k,ev,qt FROM q WHERE id = ?1 OR n = ?2').bind(kk, Number(kk) || -1).first();
        if (!rw) return Response.json({ ok: false, error: 'unknown question id' }, { status: 404 });
        const qq = JSON.parse(rw.data); qq.n = rw.n; qq.id = rw.id; qq.qt = rw.qt;
        const corr = String(rw.k || '').trim();
        const toks = exTokens(String(qq.q || '')).slice(0, 14);
        const match = toks.map(t => '"' + t.replace(/"/g, '') + '"' + (t.length >= 3 ? '*' : '')).join(' OR ');
        let ftsRows = -1;
        try { const c = await env.DB.prepare('SELECT count(*) c FROM cf WHERE cf MATCH ? AND cf.sid=?').bind(match, qq.sid).first(); ftsRows = c ? c.c : 0; } catch (e) { ftsRows = -2; }
        const scored = await exChunks(env, qq.sid, qq.q);
        const wantAr = /[\u0600-\u06FF]/.test(String(qq.q || ''));
        const filtered = scored.filter(c => /[\u0600-\u06FF]/.test(String(c.text || '')) === wantAr).slice(0, 5);
        const unitOnly = qq.u ? (await exChunks(env, qq.sid, String(qq.u) + ' ' + String(qq.l || ''))).length : 0;
        const right = qq.o.find(o => corr === o.l || corr.startsWith(o.l)) || { t: '' };
        const ctx = filtered.map(c => '[' + c.book + ' - صفحة ' + c.page + ']\n' + String(c.text).slice(0, 1200)).join('\n\n');
        const prompt = 'أنت مساعد مذاكرة لمنهج البكالوريا المصرية، الصف الثاني الثانوي. اشرح للطالب ليه الإجابة الصح هي اللي تحت، وبس من النصوص المقتبسة من الكتاب تحت. ماتستخدمش أي معلومة من بره النصوص، وماتخمنش. اكتب ٢-٤ جمل بالعربي المصري البسيط، واذكر رقم الصفحة بين قوسين بعد كل معلومة بالشكل (صفحة 12). لو النصوص مش كفاية لتوضيح ليه الإجابة صح، اكتب NOTFOUND بس.\n\n' +
          'السؤال:\n' + String(qq.q || '') + '\n\nالاختيارات:\n' + qq.o.map(o => o.l + ') ' + o.t).join('\n') + '\n\nالإجابة الصح: ' + corr + ') ' + right.t + '\n\nنصوص الكتاب:\n' + ctx;
        let verdict = 'no_text', raw = null, ms = 0, pages = [];
        if (filtered.length) {
          const t0 = Date.now();
          const out = await aiText(env, prompt, 20000);
          ms = Date.now() - t0;
          pages = [...new Set(filtered.map(c => c.page))];
          if (!out) verdict = 'model_failed';
          else if (/^NOTFOUND\b/i.test(out.trim())) verdict = 'model_declined';
          else verdict = 'grounded';
          raw = out ? out.trim().slice(0, 220) : null;
        }
        return Response.json({ ok: true, id: qq.id, sid: qq.sid, tokens: toks.slice(0, 8), fts_rows: ftsRows,
          scored: scored.length, after_lang: filtered.length, unit_lesson_hits: unitOnly,
          verdict, ms, pages, raw, prompt_chars: prompt.length }, { headers: { 'cache-control': 'no-store' } });
      }
      if (durl.pathname === '/debug/explain') {
        const kk = durl.searchParams.get('id') || durl.searchParams.get('n') || '';
        const rw = await env.DB.prepare('SELECT n,id,data,k,ev,qt FROM q WHERE id = ?1 OR n = ?2').bind(kk, Number(kk) || -1).first();
        if (!rw) return Response.json({ ok: false, error: 'unknown question id' }, { status: 404 });
        const qq = JSON.parse(rw.data); qq.n = rw.n; qq.id = rw.id; qq.qt = rw.qt;
        const corr = String(rw.k || '').trim();
        const before = await env.DB.prepare('SELECT a FROM qa WHERE k=?').bind('ex:' + qq.id).first().catch(() => null);
        const t0 = Date.now();
        const ex = await explainFor(env, qq, corr);
        const after = await env.DB.prepare('SELECT a FROM qa WHERE k=?').bind('ex:' + qq.id).first().catch(() => null);
        return Response.json({ ok: true, id: qq.id, sid: qq.sid, correct: corr, unit: qq.u || null,
          cached_before: !!(before && before.a), cached_after: !!(after && after.a), ms: Date.now() - t0,
          explanation: ex && ex.t ? ex.t : null, source: ex && ex.s ? ex.s : null }, { headers: { 'cache-control': 'no-store' } });
      }
      const key = durl.searchParams.get('id') || durl.searchParams.get('n') || '';
      const row = await env.DB.prepare('SELECT n,id,data,k,ev,qt FROM q WHERE id = ?1 OR n = ?2').bind(key, Number(key) || -1).first();
      if (!row) return Response.json({ ok: false, error: 'unknown question id' }, { status: 404 });
      const q = JSON.parse(row.data); q.n = row.n; q.id = row.id;
      const m = questionMessage(q);
      const correct = (row.k || '').trim();
      if (!correct) return Response.json({ ok: true, id: q.id, n: q.n, sid: q.sid, subject: SUBJ[q.sid] || q.sa, page: q.pg || null,
        has_passage: !!q.ps, passage: q.ps || null, stem: q.q, options: q.o.map(o => ({ l: o.l, t: o.t })), question_html: m.text,
        key_source: null, correct: null, key_missing: true, explanation: '', explanation_empty: true,
        answer_html_wrong: '\u0645\u0634 \u0642\u0627\u062f\u0631 \u0623\u0635\u062d\u062d \u0627\u0644\u0633\u0624\u0627\u0644 \u062f\u0647 \u062f\u0644\u0648\u0642\u062a\u064a', answer_html_right: null }, { headers: { 'cache-control': 'no-store' } });
      const rightIdx = q.o.findIndex(o => correct === o.l || correct.startsWith(o.l));
      const wrongIdx = q.o.findIndex(o => !(correct === o.l || correct.startsWith(o.l)));
      const render = idx => {
        const chosen = q.o[idx]; if (!chosen) return null;
        const isRight = correct === chosen.l || correct.startsWith(chosen.l);
        const head = isRight ? '\u2705 <b>\u0635\u062d</b>' : `\u274c <b>\u063a\u0644\u0637</b> \u2014 \u0627\u0644\u0625\u062c\u0627\u0628\u0629 \u0627\u0644\u0635\u062d: <b>${esc(correct)}</b>`;
        const mark = q.o.map(o => (correct === o.l || correct.startsWith(o.l)) ? '\u2705' : (o.l === chosen.l ? '\u274c' : '\u25ab\ufe0f'));
        return head + `\n\n${optsText(q, mark)}\n\n${esc(row.ev || '')}\n\n<i>${esc(SUBJ[q.sid] || q.sa)}${q.pg ? ' \u2014 \u0635\u0641\u062d\u0629 ' + q.pg : ''}</i>`;
      };
      return Response.json({ ok: true, id: q.id, n: q.n, sid: q.sid, subject: SUBJ[q.sid] || q.sa, page: q.pg || null,
        has_passage: !!q.ps, passage: q.ps || null, stem: q.q, options: q.o.map(o => ({ l: o.l, t: o.t })), question_html: m.text,
        key_source: 'bank', correct, explanation: row.ev || '', explanation_empty: !(row.ev || ''),
        answer_html_wrong: render(wrongIdx), answer_html_right: rightIdx >= 0 ? render(rightIdx) : null }, { headers: { 'cache-control': 'no-store' } });
    }
    if (request.method !== 'POST') return new Response('ok');
    let upd;
    try { upd = await request.json(); } catch { return new Response('ok'); }

    try {
    if (upd.my_chat_member && upd.my_chat_member.chat && upd.my_chat_member.chat.type === 'channel') {
      const c = upd.my_chat_member.chat;
      await env.QUIZ.put('ch:' + c.id, JSON.stringify({ title: c.title, status: upd.my_chat_member.new_chat_member && upd.my_chat_member.new_chat_member.status, at: Date.now() }));
      return new Response('ok');
    }
    if (upd.channel_post && upd.channel_post.chat) {
      const c = upd.channel_post.chat;
      await env.QUIZ.put('ch:' + c.id, JSON.stringify({ title: c.title, status: 'post', at: Date.now() }));
      return new Response('ok');
    }
    if (upd.callback_query) {
      if (!(await gateOk(env, upd.callback_query.from.id, upd.callback_query.message.chat.id))) {
        await api(env, 'answerCallbackQuery', { callback_query_id: upd.callback_query.id });
        await gateBlock(env, upd.callback_query.message.chat.id);
        return new Response('ok');
      }
      const cq = upd.callback_query;
      const chat = cq.message.chat.id;
      const data = cq.data || '';
      await api(env, 'answerCallbackQuery', { callback_query_id: cq.id });
      if (data.startsWith('t:')) await onTrack(env, chat, data.slice(2));
      else if (data.startsWith('s:')) { const v = data.slice(2); if (v.includes('|')) await startSubject(env, chat, v); else await onSubject(env, chat, v); }
      else if (data.startsWith('a:')) { const [, nn, i] = data.split(':'); await onAnswer(env, chat, nn, i); }
      else if (data === 'n' || data.startsWith('n:')) { const st = await getState(env, chat); if (data.startsWith('n:') && INDEX[data.slice(2)]) st.sub = data.slice(2); await serveQuestion(env, chat, st); }
      else if (data === 'chk') await onStart(env, chat);
      else if (data === 'subs') await onSubs(env, chat);
      else if (data.startsWith('p:')) await onSpec(env, chat, data.slice(2));
      else if (data === 'chg') { const st = await getState(env, chat); st.spec = null; await putState(env, chat, st); await onTrack(env, chat, st.track); }
      else if (data === 'ask') await send(env, chat, 'اكتب سؤالك وأنا أجاوبك.');
      return new Response('ok');
    }

    const msg = upd.message;
    if (!msg) return new Response('ok');
    const chat = msg.chat.id;
    if (msg.photo || msg.document) {
      if (msg.from && !msg.from.is_bot && !(await gateOk(env, msg.from.id, chat))) { await gateBlock(env, chat); return new Response('ok'); }
      await onMedia(env, msg);
      return new Response('ok');
    }
    if (!msg.text) return new Response('ok');
    const text = msg.text.trim();
    if (msg.from && !msg.from.is_bot && !(await gateOk(env, msg.from.id, chat))) { await gateBlock(env, chat); return new Response('ok'); }
    const cmd = text.split(/\s+/)[0].replace(/@.*$/, '').toLowerCase();

    if (msg.chat.type !== 'private' && /^(?:يا\s+)?بكالوريا\s*[؟?!.]*$/.test(normAr(text))) { await send(env, chat, 'أنا بوت مذاكرة البكالوريا. اكتب مثلًا: نزل 5 اسئله برمجه، أو /exam كيمياء 10، وأنزل استفتاء في المادة.', null, { reply_to_message_id: msg.message_id }); return new Response('ok'); }
    if (!text.startsWith('/')) {
      const req = msg.chat.type === 'private' ? (parseBatch(text) || parseBatchNatural(text) || parseBatchVerb(text)) : (parseBatch(text) || parseBatchGroup(text));
      if (req) { await handleBatch(env, msg, req); return new Response('ok'); }
    }
    if (!text.startsWith('/')) {
      const ara = arabicIntent(text, msg.chat.type !== 'private');
      if (ara) { await runArabic(env, msg, ara); return new Response('ok'); }
    }
    if (msg.chat.type !== 'private' && msg.reply_to_message && !text.startsWith('/')) {
      if (await handleModerator(env, msg)) return new Response('ok');
    }
    if (cmd === '/start') await onStart(env, chat);
    else if (cmd === '/subjects') await onSubs(env, chat);
    else if (cmd === '/quiz') { const st = await getState(env, chat); await serveQuestion(env, chat, st); }
    else if (cmd === '/progress') await onProgress(env, chat);
    else if (cmd === '/exam' || cmd === '/test') { const rest = text.replace(/^\S+\s*/, ''); const req = parseBatch('بكالوريا نزل ' + rest) || { count: BATCH_DEFAULT, sid: null, lg: null, natural: false }; await handleBatch(env, msg, req); }
    else if (cmd === '/help') await send(env, chat, CAPS + '\n\n' + ARA_HELP);
    else if (CAPS_RE.test(text)) await send(env, chat, CAPS + '\n\n' + ARA_HELP);
    else if (text.length < 40 && EXAM_RE.test(normAr(text))) await send(env, chat, '📝 امتحن نفسك: اختبار ذاتي على المنهج.\n' + EXAM_URL, [[{ text: 'امتحن نفسك 📝', url: EXAM_URL }]]);
    else if (text.length < 40 && APP_RE.test(normAr(text))) await send(env, chat, '📱 تطبيق بكالوريا: شات تسأله في أي مادة والإجابة تيجي على طول، وتقدر تحفظ أي إجابة PDF.\n' + APP_URL, [[{ text: 'افتح التطبيق 📱', url: APP_URL }]]);
    else if (msg.chat.type === 'private' || (msg.reply_to_message && msg.reply_to_message.from && msg.reply_to_message.from.is_bot)) await onAsk(env, chat, text);
    return new Response('ok');
    } catch (e) {
      try { const c = (upd.message && upd.message.chat && upd.message.chat.id) || (upd.callback_query && upd.callback_query.message && upd.callback_query.message.chat && upd.callback_query.message.chat.id); if (c) await send(env, c, 'في مشكلة مؤقتة عندي، جرّب تاني بعد شوية.'); } catch (e2) {}
      return new Response('ok');
    }
  },
};
