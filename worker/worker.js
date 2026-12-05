// Maxwell Hoca API (Cloudflare Worker)
//  GET  /turn        → oda üyelerine kısa ömürlü TURN (Cloudflare Realtime) bilgisi
//  GET  /vapid       → bildirim için herkese açık VAPID anahtarı
//  POST /subscribe   → bu cihazı bildirimlere kaydet   (body: {subscription, lang})
//  POST /unsubscribe → bu cihazın kaydını sil         (body: {endpoint})
//  POST /notify      → "çalışmaya başladım" bildirimi gönder (diğer üyelere)
//  POST /test        → kişinin kendi cihazlarına deneme bildirimi
//  POST /notes/book        → (yalnız sahip) yeni kitap        (JSON: {title})
//  POST /notes/file?book=  → (yalnız sahip) kitaba PDF ekle   (multipart: file, title?)
//  DELETE /notes/file?book=&id= → (yalnız sahip) kitaptan PDF sil
//  DELETE /notes/book?id=  → (yalnız sahip) kitabı tüm PDF'leriyle sil (eski: DELETE /notes?id=)
//  POST /notes             → (yalnız sahip) eski yol: tek PDF'li kitap (multipart: title, file)
// Her istekte Firebase kimlik belirteci (Authorization: Bearer <idToken>) doğrulanır;
// üyelik, Firestore kuralları üzerinden (room/members okunabiliyor mu) kontrol edilir.
// Gerekli bağlamalar: KV (KV namespace), NOTES (R2 bucket: maxwell-notes), TURN_KEY_ID, TURN_KEY_API_TOKEN (gizli).

const PROJECT = 'maxwell-hoca';
const OWNER = 'raslanelehmed@gmail.com';
const SITE = 'https://raslanelehmed-ai.github.io/maxwell-hoca/';
const ORIGINS = ['https://raslanelehmed-ai.github.io'];
const THROTTLE_S = 20 * 60;
const NOTES_PUB = 'https://pub-186516abb20346e98fbf140e37dac26d.r2.dev';
const NOTES_MAX = 50 * 1024 * 1024;
const TEXT = {
  tr: (n) => ({ title: `📚 ${n} çalışmaya başladı`, body: 'Çalışma odasına gel, birlikte çalışın.' }),
  en: (n) => ({ title: `📚 ${n} started studying`, body: 'Join the study room and study together.' }),
  ar: (n) => ({ title: `📚 ${n} بدأ الدراسة`, body: 'تعال إلى غرفة الدراسة وادرسوا معاً.' }),
};

// ---------- yardımcılar ----------
const enc = new TextEncoder();
const b64u = {
  enc(buf) { const b = new Uint8Array(buf); let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); },
  dec(str) { const s = atob(str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4)); const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; },
};
const concat = (...a) => { const n = a.reduce((s, x) => s + x.length, 0); const o = new Uint8Array(n); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };

function cors(req) {
  const o = req.headers.get('Origin') || '';
  const ok = ORIGINS.includes(o) || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o);
  return ok ? { 'Access-Control-Allow-Origin': o, 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS', 'Access-Control-Max-Age': '86400', Vary: 'Origin' } : { Vary: 'Origin' };
}
const json = (req, data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...cors(req) } });

// ---------- Firebase kimlik doğrulama ----------
let JWKS = null, JWKS_AT = 0;
async function jwks() {
  if (JWKS && Date.now() - JWKS_AT < 3600e3) return JWKS;
  const r = await fetch('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com');
  JWKS = (await r.json()).keys; JWKS_AT = Date.now(); return JWKS;
}
async function verifyIdToken(tok) {
  const [h, p, s] = (tok || '').split('.');
  if (!s) throw new Error('token');
  const head = JSON.parse(new TextDecoder().decode(b64u.dec(h)));
  const pay = JSON.parse(new TextDecoder().decode(b64u.dec(p)));
  const now = Math.floor(Date.now() / 1000);
  if (head.alg !== 'RS256' || pay.aud !== PROJECT || pay.iss !== `https://securetoken.google.com/${PROJECT}` || !pay.sub || pay.exp < now || pay.iat > now + 300) throw new Error('claims');
  const jwk = (await jwks()).find((k) => k.kid === head.kid);
  if (!jwk) throw new Error('kid');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64u.dec(s), enc.encode(`${h}.${p}`));
  if (!ok) throw new Error('sig');
  return { uid: pay.sub, email: String(pay.email || '').toLowerCase(), name: String(pay.name || ''), verified: pay.email_verified === true };
}
// Üyelik: Firestore kuralları room/members'ı sadece üyelere okutur.
async function roomMembers(idToken) {
  const r = await fetch(`https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents/room/members`, { headers: { Authorization: `Bearer ${idToken}` } });
  if (!r.ok) return null;
  const f = (await r.json()).fields || {};
  const arr = (x) => ((x && x.arrayValue && x.arrayValue.values) || []).map((v) => String(v.stringValue || ''));
  return { ids: arr(f.ids), emails: arr(f.emails).map((e) => e.toLowerCase()) };
}
async function auth(req) {
  const m = /^Bearer (.+)$/.exec(req.headers.get('Authorization') || '');
  if (!m) return null;
  let user; try { user = await verifyIdToken(m[1]); } catch (e) { return null; }
  const members = await roomMembers(m[1]);
  if (!members) return null;
  return { ...user, members };
}

// ---------- Web Push (RFC 8291 aes128gcm + VAPID RFC 8292) ----------
async function hmac(key, data) { const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']); return new Uint8Array(await crypto.subtle.sign('HMAC', k, data)); }
async function hkdf(salt, ikm, info, len) { const prk = await hmac(salt, ikm); return (await hmac(prk, concat(info, new Uint8Array([1])))).slice(0, len); }

export async function encryptPayload(plain, uaPublic, authSecret, opts = {}) {
  const as = opts.asKeyPair || await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, as.privateKey, 256));
  const ikm = await hkdf(authSecret, ecdh, concat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32);
  const salt = opts.salt || crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, concat(plain, new Uint8Array([2]))));
  const rs = new Uint8Array([0, 0, 16, 0]); // 4096
  return concat(salt, rs, new Uint8Array([asPublic.length]), asPublic, ct);
}

async function vapidKeys(env) {
  const got = await env.KV.get('vapid', 'json');
  if (got) return got;
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const v = { privateJwk: await crypto.subtle.exportKey('jwk', kp.privateKey), publicKey: b64u.enc(await crypto.subtle.exportKey('raw', kp.publicKey)) };
  await env.KV.put('vapid', JSON.stringify(v));
  return v;
}
async function vapidHeader(endpoint, v) {
  const aud = new URL(endpoint).origin;
  const h = b64u.enc(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const p = b64u.enc(enc.encode(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: `mailto:${OWNER}` })));
  const key = await crypto.subtle.importKey('jwk', v.privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = b64u.enc(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${h}.${p}`)));
  return `vapid t=${h}.${p}.${sig}, k=${v.publicKey}`;
}
async function sendPush(sub, data, v) {
  const body = await encryptPayload(enc.encode(JSON.stringify(data)), b64u.dec(sub.keys.p256dh), b64u.dec(sub.keys.auth));
  const r = await fetch(sub.endpoint, { method: 'POST', body, headers: { Authorization: await vapidHeader(sub.endpoint, v), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '1800', Urgency: 'high' } });
  return r.status;
}

// ---------- uç noktalar ----------
async function turn(req, env) {
  if (!env.TURN_KEY_ID || !env.TURN_KEY_API_TOKEN) return json(req, { error: 'turn-not-configured' }, 503);
  const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID}/credentials/generate-ice-servers`, {
    method: 'POST', headers: { Authorization: `Bearer ${env.TURN_KEY_API_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ ttl: 86400 }),
  });
  if (!r.ok) return json(req, { error: 'turn', status: r.status }, 502);
  const d = await r.json();
  // Tarayıcılar 53 numaralı portu engeller; o adresleri çıkar.
  const ice = (d.iceServers ? [].concat(d.iceServers) : []).map((s) => ({ ...s, urls: [].concat(s.urls).filter((u) => !/:53(\?|$)/.test(u)) }));
  return json(req, { iceServers: ice, ttl: 86400 });
}
async function subscribe(req, env, u) {
  const b = await req.json().catch(() => ({}));
  const s = b.subscription;
  if (!s || typeof s.endpoint !== 'string' || !/^https:\/\//.test(s.endpoint) || !s.keys || !s.keys.p256dh || !s.keys.auth || s.endpoint.length > 1000) return json(req, { error: 'bad' }, 400);
  const lang = ['tr', 'en', 'ar'].includes(b.lang) ? b.lang : 'tr';
  const rec = (await env.KV.get(`sub:${u.uid}`, 'json')) || { subs: [] };
  rec.subs = rec.subs.filter((x) => x.endpoint !== s.endpoint).concat([{ endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } }]).slice(-5);
  rec.email = u.email; rec.lang = lang; rec.at = Date.now();
  await env.KV.put(`sub:${u.uid}`, JSON.stringify(rec));
  return json(req, { ok: true, devices: rec.subs.length });
}
async function unsubscribe(req, env, u) {
  const b = await req.json().catch(() => ({}));
  const rec = await env.KV.get(`sub:${u.uid}`, 'json');
  if (rec) { rec.subs = rec.subs.filter((x) => x.endpoint !== b.endpoint); await env.KV.put(`sub:${u.uid}`, JSON.stringify(rec)); }
  return json(req, { ok: true });
}
async function testPush(req, env, u) {
  if (await env.KV.get(`test:${u.uid}`)) return json(req, { ok: true, skipped: 'recent' });
  await env.KV.put(`test:${u.uid}`, '1', { expirationTtl: 60 });
  const rec = await env.KV.get(`sub:${u.uid}`, 'json');
  if (!rec || !rec.subs.length) return json(req, { ok: false, error: 'no-device' }, 404);
  const v = await vapidKeys(env);
  const T = { tr: ['🔔 Bildirimler çalışıyor', 'Biri odada çalışmaya başlayınca böyle haber vereceğim.'], en: ['🔔 Notifications work', 'This is how you will hear when someone starts studying.'], ar: ['🔔 الإشعارات تعمل', 'هكذا ستعرف عندما يبدأ أحدهم الدراسة.'] }[rec.lang] || [];
  let sent = 0; const keep = []; const codes = [];
  for (const s of rec.subs) {
    let st = 0; try { st = await sendPush(s, { title: T[0], body: T[1], url: SITE, tag: 'deneme' }, v); } catch (e) { st = 0; codes.push(String(e && e.message || e).slice(0, 80)); }
    codes.push(st + '@' + new URL(s.endpoint).host);
    if (st !== 404 && st !== 410) keep.push(s);
    if (st >= 200 && st < 300) sent++;
  }
  if (keep.length !== rec.subs.length) { rec.subs = keep; await env.KV.put(`sub:${u.uid}`, JSON.stringify(rec)); }
  return json(req, { ok: sent > 0, sent, codes });
}
async function notify(req, env, u) {
  if (await env.KV.get(`last:${u.uid}`)) return json(req, { ok: true, skipped: 'recent' });
  await env.KV.put(`last:${u.uid}`, '1', { expirationTtl: THROTTLE_S });
  const v = await vapidKeys(env);
  const name = (u.name.trim().split(/\s+/)[0]) || 'Bir arkadaşın';
  const allowed = (uid, email) => u.members.ids.includes(uid) || (email && (u.members.emails.includes(email) || email === OWNER));
  let sent = 0, gone = 0;
  let cursor;
  do {
    const page = await env.KV.list({ prefix: 'sub:', cursor });
    for (const k of page.keys) {
      const uid = k.name.slice(4);
      if (uid === u.uid) continue;
      const rec = await env.KV.get(k.name, 'json');
      if (!rec || !allowed(uid, rec.email)) continue;
      const t = (TEXT[rec.lang] || TEXT.tr)(name);
      const keep = [];
      for (const s of rec.subs) {
        let st = 0; try { st = await sendPush(s, { title: t.title, body: t.body, url: SITE, tag: `oda-${u.uid}` }, v); } catch (e) { st = 0; }
        if (st === 404 || st === 410) gone++; else keep.push(s);
        if (st >= 200 && st < 300) sent++;
      }
      if (keep.length !== rec.subs.length) { rec.subs = keep; await env.KV.put(k.name, JSON.stringify(rec)); }
    }
    cursor = page.list_complete ? null : page.cursor;
  } while (cursor);
  return json(req, { ok: true, sent, gone });
}

// ---------- Kütüphane (R2): yalnız sahip yükler / siler ----------
// index.json = [{ id, title, at, files: [{ id, title, file, size, at }] }]  (kitaplar ve içindeki PDF'ler)
async function ownerOnly(req) {
  const m = /^Bearer (.+)$/.exec(req.headers.get('Authorization') || '');
  if (!m) return null;
  let u; try { u = await verifyIdToken(m[1]); } catch (e) { return null; }
  return u.verified && u.email === OWNER ? u : null;
}
const newId = () => Date.now().toString(36) + crypto.getRandomValues(new Uint32Array(1))[0].toString(36);
const cleanTitle = (t) => String(t || '').replace(/\s+/g, ' ').trim().slice(0, 140);
const ID_RE = /^[a-z0-9]{3,40}$/;
async function readIndex(env) {
  const o = await env.NOTES.get('index.json');
  if (!o) return [];
  let j; try { j = JSON.parse(await o.text()); } catch (e) { return []; }
  if (!Array.isArray(j)) return [];
  // Eski biçim (tek PDF'li not) → tek dosyalı kitap
  return j.map((x) => (Array.isArray(x.files) ? x : { id: x.id, title: x.title, at: x.at, files: x.file ? [{ id: x.id, title: x.title, file: x.file, size: x.size, at: x.at }] : [] }));
}
const writeIndex = (env, list) => env.NOTES.put('index.json', JSON.stringify(list), { httpMetadata: { contentType: 'application/json', cacheControl: 'no-cache' } });
async function readPdf(req) {
  let fd; try { fd = await req.formData(); } catch (e) { return { err: json(req, { error: 'bad-form' }, 400) }; }
  const file = fd.get('file');
  if (!file || typeof file === 'string' || typeof file.arrayBuffer !== 'function') return { err: json(req, { error: 'no-file' }, 400) };
  if (file.size > NOTES_MAX) return { err: json(req, { error: 'too-big', max: NOTES_MAX }, 413) };
  const buf = await file.arrayBuffer();
  if (new TextDecoder().decode(new Uint8Array(buf.slice(0, 5))) !== '%PDF-') return { err: json(req, { error: 'not-pdf' }, 415) };
  const title = cleanTitle(fd.get('title')) || cleanTitle(String(file.name || '').replace(/\.pdf$/i, '').replace(/[_]+/g, ' ')) || 'PDF';
  return { buf, title, bookTitle: cleanTitle(fd.get('bookTitle')) };
}
async function putPdf(env, buf, title) {
  const id = newId();
  await env.NOTES.put(`pdf/${id}.pdf`, buf, { httpMetadata: { contentType: 'application/pdf', cacheControl: 'public, max-age=3600' } });
  return { id, title, file: `${NOTES_PUB}/pdf/${id}.pdf`, size: buf.byteLength, at: Date.now() };
}
// POST /notes/book  {title} → boş kitap
async function bookCreate(req, env) {
  let b; try { b = await req.json(); } catch (e) { return json(req, { error: 'bad-json' }, 400); }
  const title = cleanTitle(b && b.title);
  if (!title) return json(req, { error: 'no-title' }, 400);
  const list = await readIndex(env);
  const book = { id: newId(), title, at: Date.now(), files: [] };
  list.push(book);
  await writeIndex(env, list);
  return json(req, { ok: true, book });
}
// POST /notes/file?book=ID  (multipart: file, title?) → kitaba PDF ekle
async function fileAdd(req, env, url) {
  const bid = String(url.searchParams.get('book') || '');
  if (!ID_RE.test(bid)) return json(req, { error: 'bad-id' }, 400);
  if (!(await readIndex(env)).some((x) => x.id === bid)) return json(req, { error: 'not-found' }, 404);
  const r = await readPdf(req); if (r.err) return r.err;
  const item = await putPdf(env, r.buf, r.title);
  const list = await readIndex(env); // yükleme sürerken liste değişmiş olabilir: yeniden oku
  const book = list.find((x) => x.id === bid);
  if (!book) { await env.NOTES.delete(`pdf/${item.id}.pdf`); return json(req, { error: 'not-found' }, 404); }
  book.files.push(item);
  await writeIndex(env, list);
  return json(req, { ok: true, item });
}
// POST /notes  (multipart: title, file) → eski yol: tek dosyalı yeni kitap
async function notesUpload(req, env) {
  const r = await readPdf(req); if (r.err) return r.err;
  const item = await putPdf(env, r.buf, r.title);
  const list = await readIndex(env);
  const book = { id: item.id, title: r.bookTitle || r.title, at: item.at, files: [item] };
  list.push(book);
  await writeIndex(env, list);
  return json(req, { ok: true, book });
}
// DELETE /notes/file?book=ID&id=FID → kitaptan dosya sil
async function fileDelete(req, env, url) {
  const bid = String(url.searchParams.get('book') || ''), fid = String(url.searchParams.get('id') || '');
  if (!ID_RE.test(bid) || !ID_RE.test(fid)) return json(req, { error: 'bad-id' }, 400);
  const list = await readIndex(env);
  const book = list.find((x) => x.id === bid);
  if (!book || !book.files.some((f) => f.id === fid)) return json(req, { error: 'not-found' }, 404);
  book.files = book.files.filter((f) => f.id !== fid);
  await writeIndex(env, list);
  await env.NOTES.delete(`pdf/${fid}.pdf`);
  return json(req, { ok: true });
}
// DELETE /notes?id=ID  veya  /notes/book?id=ID → kitabı içindeki tüm dosyalarla sil
async function bookDelete(req, env, url) {
  const id = String(url.searchParams.get('id') || '');
  if (!ID_RE.test(id)) return json(req, { error: 'bad-id' }, 400);
  const list = await readIndex(env);
  const book = list.find((x) => x.id === id);
  if (!book) return json(req, { error: 'not-found' }, 404);
  await writeIndex(env, list.filter((x) => x.id !== id));
  for (const f of book.files) if (ID_RE.test(String(f.id || ''))) await env.NOTES.delete(`pdf/${f.id}.pdf`);
  return json(req, { ok: true });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(req) });
    if (url.pathname === '/' ) return json(req, { ok: true, name: 'maxwell-hoca-api' });
    if (url.pathname === '/vapid' && req.method === 'GET') return json(req, { publicKey: (await vapidKeys(env)).publicKey });
    if (/^\/notes(\/(book|file))?$/.test(url.pathname) && (req.method === 'POST' || req.method === 'DELETE')) {
      if (!env.NOTES) return json(req, { error: 'notes-not-configured' }, 503);
      if (!(await ownerOnly(req))) return json(req, { error: 'unauthorized' }, 401);
      const k = req.method + ' ' + url.pathname;
      if (k === 'POST /notes/book') return bookCreate(req, env);
      if (k === 'POST /notes/file') return fileAdd(req, env, url);
      if (k === 'POST /notes') return notesUpload(req, env);
      if (k === 'DELETE /notes/file') return fileDelete(req, env, url);
      return bookDelete(req, env, url);
    }
    const u = await auth(req);
    if (!u) return json(req, { error: 'unauthorized' }, 401);
    if (url.pathname === '/turn' && req.method === 'GET') return turn(req, env);
    if (url.pathname === '/subscribe' && req.method === 'POST') return subscribe(req, env, u);
    if (url.pathname === '/unsubscribe' && req.method === 'POST') return unsubscribe(req, env, u);
    if (url.pathname === '/notify' && req.method === 'POST') return notify(req, env, u);
    if (url.pathname === '/test' && req.method === 'POST') return testPush(req, env, u);
    return json(req, { error: 'not found' }, 404);
  },
};
