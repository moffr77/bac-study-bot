import sys

P = '/downloads/recover/worker.template.js'
s = open(P, encoding='utf-8').read()
# step 0 (always, idempotent): a missing Google key must not stop the chain from reaching Workers AI
if 'return (await aiFallback(env, prompt)) || null;' not in s:
    a = "  const keys = keysOf(env);\n  if (!keys.length) return null;"
    assert s.count(a) == 1, ('aiText guard', s.count(a))
    s = s.replace(a, "  const keys = keysOf(env);\n  if (!keys.length) return (await aiFallback(env, prompt)) || null;")
    open(P, 'w', encoding='utf-8').write(s)
    print('aiText: no-key guard now falls through to Workers AI')
if 'return (await aiVisionFallback(env, prompt, mime, dataB64)) || null;' not in s:
    b = "  const key = env.GEMINI_KEY;\n  if (!key) return null;"
    assert s.count(b) == 1, ('aiVision guard', s.count(b))
    s = s.replace(b, "  const key = env.GEMINI_KEY;\n  if (!key) return (await aiVisionFallback(env, prompt, mime, dataB64)) || null;")
    open(P, 'w', encoding='utf-8').write(s)
    print('aiVision: no-key guard now falls through to Workers AI')

# early-exit only when the real helper bodies are present; the step-0 guards also mention aiFallback
if 'async function aiFallback(' in s and 'async function aiVisionFallback(' in s:
    print('already applied')
    sys.exit(0)

HELPERS = r'''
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

function keysOf(env) {'''

old_keys = "function keysOf(env) {"
assert s.count(old_keys) == 1, s.count(old_keys)
s = s.replace(old_keys, HELPERS.lstrip('\n'))

old_tail = """  return null;
}

// ---------- answer key: a lookup, never a live model ----------"""
new_tail = """  const wa = await aiFallback(env, prompt);
  if (wa) return wa;
  return null;
}

// ---------- answer key: a lookup, never a live model ----------"""
assert s.count(old_tail) == 1, s.count(old_tail)
s = s.replace(old_tail, new_tail)

old_vis = """  return null;
}
const b64enc = buf =>"""
new_vis = """  const wa = await aiVisionFallback(env, prompt, mime, dataB64);
  if (wa) return wa;
  return null;
}
const b64enc = buf =>"""
assert s.count(old_vis) == 1, s.count(old_vis)
s = s.replace(old_vis, new_vis)

open(P, 'w', encoding='utf-8').write(s)
print('ai fallback applied to', P, len(s), 'chars')
