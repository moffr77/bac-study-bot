import sys

P = '/downloads/recover/worker.template.js'
s = open(P, encoding='utf-8').read()

if 'aiChain' in s:
    print('already applied')
    sys.exit(0)

BLOCK = r'''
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

'''

# Gemini skipped for 10 minutes after a 401, so a dead project costs nothing per message
a = 'for (const [model, ms] of MODELS) {'
assert s.count(a) == 1, ('MODELS loop', s.count(a))
s = s.replace(a, 'for (const [model, ms] of (Date.now() < GEMINI_DEAD_UNTIL ? [] : MODELS)) {')

b = 'for (const [model, ms] of VISION_MODELS) {'
assert s.count(b) == 1, ('VISION loop', s.count(b))
s = s.replace(b, 'for (const [model, ms] of (Date.now() < GEMINI_DEAD_UNTIL ? [] : VISION_MODELS)) {')

c = '      if (!r.ok) break; // 400/404/5xx: next model'
assert s.count(c) == 1, ('aiText !ok', s.count(c))
s = s.replace(c, "      if (r.status === 401) { GEMINI_DEAD_UNTIL = Date.now() + 600000; break; } // key/project dead: stop asking for 10 min\n" + c)

d = '      if (r.status === 429 || r.status === 403 || !r.ok) continue;'
assert s.count(d) == 1, ('aiVision !ok', s.count(d))
s = s.replace(d, "      if (r.status === 401) { GEMINI_DEAD_UNTIL = Date.now() + 600000; break; }\n" + d)

# the two call sites now go through the full chain
e = '  const wa = await aiFallback(env, prompt);'
assert s.count(e) == 1, ('aiText call site', s.count(e))
s = s.replace(e, '  const wa = await aiChain(env, prompt);')

f = '  const wa = await aiVisionFallback(env, prompt, mime, dataB64);'
assert s.count(f) == 1, ('aiVision call site', s.count(f))
s = s.replace(f, '  const wa = await aiVisionChain(env, prompt, mime, dataB64);')

g = 'if (!keys.length) return (await aiFallback(env, prompt)) || null;'
assert s.count(g) == 1, ('aiText no-key guard', s.count(g))
s = s.replace(g, 'if (!keys.length) return (await aiChain(env, prompt)) || null;')

h = 'if (!key) return (await aiVisionFallback(env, prompt, mime, dataB64)) || null;'
assert s.count(h) == 1, ('aiVision no-key guard', s.count(h))
s = s.replace(h, 'if (!key) return (await aiVisionChain(env, prompt, mime, dataB64)) || null;')

anchor = 'async function aiText(env, prompt, maxMs) {'
assert s.count(anchor) == 1, ('aiText anchor', s.count(anchor))
s = s.replace(anchor, BLOCK.lstrip('\n') + anchor)

open(P, 'w', encoding='utf-8').write(s)
print('provider chain applied to', P, len(s), 'chars')
