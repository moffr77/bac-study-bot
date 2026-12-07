// node make-upload.mjs dist/worker.js  -> up/chunk_*.js, up/assemble.js, up/put.js, up/expected.json
import fs from 'node:fs'; import zlib from 'node:zlib'; import crypto from 'node:crypto';
const file = process.argv[2]; const buf = fs.readFileSync(file);
const sha = crypto.createHash('sha256').update(buf).digest('hex');
const gz = zlib.gzipSync(buf, { level: 9 }); const b64 = gz.toString('base64');
fs.rmSync('/downloads/recover/up', { recursive: true, force: true }); fs.mkdirSync('/downloads/recover/up', { recursive: true });
const SZ = 90000; let n = 0;
for (let i = 0; i < b64.length; i += SZ, n++)
  fs.writeFileSync(`/downloads/recover/up/chunk_${String(n).padStart(3,'0')}.js`, `window.__up = window.__up || []; window.__up[${n}] = "${b64.slice(i, i + SZ)}"; return {i:${n}, have: window.__up.filter(Boolean).length};`);
fs.writeFileSync('/downloads/recover/up/assemble.js', `
const parts = window.__up; if (parts.length !== ${n} || parts.some(p => !p)) return {error:'missing chunks', have: parts.filter(Boolean).length, want: ${n}};
const bin = atob(parts.join('')); const u8 = new Uint8Array(bin.length); for (let i=0;i<bin.length;i++) u8[i]=bin.charCodeAt(i);
const ds = new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip')));
const out = new Uint8Array(await ds.arrayBuffer());
const h = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', out))).map(x=>x.toString(16).padStart(2,'0')).join('');
window.__workerBytes = out;
return {bytes: out.length, sha256: h, expected: '${sha}', match: h === '${sha}'};`);
fs.writeFileSync('/downloads/recover/up/put.js', `
if (!window.__workerBytes) return {error:'run assemble.js first'};
const meta = {main_module:'worker.js', compatibility_date:'2025-01-01', keep_bindings:['secret_text','d1','kv_namespace','plain_text']};
const fd = new FormData();
fd.append('metadata', new Blob([JSON.stringify(meta)], {type:'application/json'}));
fd.append('worker.js', new Blob([window.__workerBytes], {type:'application/javascript+module'}), 'worker.js');
const r = await fetch('/api/v4/accounts/YOUR_ACCOUNT_ID/workers/scripts/bac-study-bot', {method:'PUT', body: fd});
const j = await r.json().catch(()=>null);
return {status:r.status, success: j && j.success, errors: j && j.errors, etag: j && j.result && j.result.etag, size: window.__workerBytes.length};`);
fs.writeFileSync('/downloads/recover/up/expected.json', JSON.stringify({file, bytes: buf.length, sha256: sha, gzBytes: gz.length, chunks: n}));
console.log({file, bytes: buf.length, gzBytes: gz.length, chunks: n, sha256: sha});
