// Kütüphane testi için sahte sunucu: gerçek worker/worker.js'i bellek içi R2 ile çalıştırır.
// Google'ın imza anahtarları yerine kendi test anahtarımızı kullanır (gerçek Firebase'e dokunmaz).
// Kullanım: node tests/fake_api.mjs  → http://127.0.0.1:8787  (R2 dosyaları: /__r2/<anahtar>, test belirteci: /__token?email=...)
import http from 'node:http';
import { webcrypto as crypto } from 'node:crypto';
import worker from '../worker/worker.js';

const PORT = Number(process.env.PORT || 8787);
const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const jwk = { ...(await crypto.subtle.exportKey('jwk', kp.publicKey)), kid: 'test', alg: 'RS256', use: 'sig' };
const b64u = (b) => Buffer.from(b).toString('base64url');
async function token(email) {
  const now = Math.floor(Date.now() / 1000);
  const h = b64u(JSON.stringify({ alg: 'RS256', kid: 'test', typ: 'JWT' }));
  const p = b64u(JSON.stringify({ iss: 'https://securetoken.google.com/maxwell-hoca', aud: 'maxwell-hoca', sub: 'u1', iat: now, exp: now + 3600, email, email_verified: true }));
  const s = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', kp.privateKey, new TextEncoder().encode(`${h}.${p}`));
  return `${h}.${p}.${b64u(s)}`;
}
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, o) => {
  if (String(u).startsWith('https://www.googleapis.com/service_accounts/')) return new Response(JSON.stringify({ keys: [jwk] }));
  return realFetch(u, o);
};
const store = new Map();
const R2 = {
  async get(k) { const v = store.get(k); return v ? { text: async () => new TextDecoder().decode(v.body), arrayBuffer: async () => v.body } : null; },
  async put(k, body) { const b = typeof body === 'string' ? new TextEncoder().encode(body) : new Uint8Array(body); store.set(k, { body: b }); },
  async delete(k) { store.delete(k); },
};
const env = { NOTES: R2, KV: { get: async () => null, put: async () => {}, list: async () => ({ keys: [], list_complete: true }) } };

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const cors = { 'Access-Control-Allow-Origin': '*' };
  if (url.pathname === '/__token') { res.writeHead(200, cors); return res.end(await token(url.searchParams.get('email') || 'raslanelehmed@gmail.com')); }
  if (url.pathname === '/__keys') { res.writeHead(200, { ...cors, 'Content-Type': 'application/json' }); return res.end(JSON.stringify([...store.keys()])); }
  if (url.pathname.startsWith('/__r2/')) {
    const v = store.get(decodeURIComponent(url.pathname.slice(6)));
    if (!v) { res.writeHead(404, cors); return res.end('not found'); }
    res.writeHead(200, { ...cors, 'Content-Type': url.pathname.endsWith('.pdf') ? 'application/pdf' : 'application/json' }); return res.end(Buffer.from(v.body));
  }
  const chunks = []; for await (const c of req) chunks.push(c);
  const body = ['GET', 'HEAD', 'OPTIONS'].includes(req.method) ? undefined : Buffer.concat(chunks);
  const headers = new Headers(); for (const [k, v] of Object.entries(req.headers)) headers.set(k, Array.isArray(v) ? v.join(',') : v);
  headers.set('Origin', 'https://raslanelehmed-ai.github.io');
  const r = await worker.fetch(new Request(`https://maxwell-hoca-api.raslanelehmed.workers.dev${url.pathname}${url.search}`, { method: req.method, headers, body }), env);
  const h = Object.fromEntries(r.headers); h['access-control-allow-origin'] = '*'; h['access-control-allow-methods'] = 'GET, POST, DELETE, OPTIONS'; h['access-control-allow-headers'] = 'Authorization, Content-Type';
  res.writeHead(r.status, h); res.end(Buffer.from(await r.arrayBuffer()));
}).listen(PORT, '127.0.0.1', () => console.log(`fake api on ${PORT}`));
