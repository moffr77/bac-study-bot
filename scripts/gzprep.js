const src = window.__dumpText !== undefined ? new TextEncoder().encode(window.__dumpText) : window.__workerBytes;
const st = new Blob([src]).stream().pipeThrough(new CompressionStream('gzip'));
const ab = await new Response(st).arrayBuffer();
const gz = new Uint8Array(ab);
let s = '';
for (let i = 0; i < gz.length; i += 32768) { s += String.fromCharCode.apply(null, gz.subarray(i, i + 32768)); }
window.__pull = btoa(s);
const dg = await crypto.subtle.digest('SHA-256', src);
const h = Array.from(new Uint8Array(dg)).map(x => x.toString(16).padStart(2, '0')).join('');
return {rawBytes: src.length, b64len: window.__pull.length, sha256: h, slices60k: Math.ceil(window.__pull.length / 60000)};
