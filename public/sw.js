// Maxwell Hoca uygulama servisi.
// Bilerek hiçbir şeyi önbelleğe almaz: uygulama her açılışta siteden en yeni sürümü yükler.
// Sadece internet yokken boş ekran yerine kısa bir mesaj gösterir.
const OFFLINE = '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<title>Maxwell Hoca</title><body style="margin:0;display:grid;place-items:center;min-height:100vh;background:#14171c;color:#e8eaed;font-family:system-ui,Segoe UI,sans-serif;text-align:center">' +
  '<div><svg width="72" height="72" viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" fill="#F6F3EC"/><circle cx="50" cy="50" r="38" fill="#16213A"/><path fill-rule="evenodd" fill="#F6F3EC" d="M27 32 H73 L50 74 Z M37.5 37.5 L50 61 L60 37.5 Z"/></svg><h2 style="font-weight:500">İnternet bağlantısı yok</h2>' +
  '<p style="color:#9aa0a6">Bağlantı gelince otomatik açılacak.</p><button onclick="location.reload()" style="padding:10px 18px;border-radius:10px;border:0;background:#4f8ef7;color:#fff;font-size:15px">Tekrar dene</button></div>' +
  '<script>addEventListener("online",()=>location.reload())<\/script></body>';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', (e) => {
  if (e.request.mode !== 'navigate') return; // diğer her şey doğrudan internete gider
  e.respondWith(fetch(e.request).catch(() => new Response(OFFLINE, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })));
});

// Bildirimler: sunucudan (Cloudflare Worker) gelen web push mesajlarını gösterir.
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) {}
  const m = d.data || d;
  const title = m.title || 'Maxwell Hoca';
  e.waitUntil(self.registration.showNotification(title, {
    body: m.body || '',
    icon: 'icon-192.png',
    badge: 'icon-192.png',
    tag: m.tag || 'maxwell-room',
    renotify: true,
    data: { url: m.url || './' }
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((ws) => {
    for (const w of ws) { if (w.url.startsWith(self.registration.scope) && 'focus' in w) return w.focus(); }
    return self.clients.openWindow(url);
  }));
});
