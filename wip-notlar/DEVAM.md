# Yarım kalan iş: Bildirimler + TURN (29 Kasım 2026)

## Amaç
1. Biri odada çalışmaya başlayınca diğer üyelere bildirim gitsin (site kapalıyken de).
2. Farklı ağlarda (kütüphane/okul Wi-Fi) görüntü bağlantısı kurulsun → TURN sunucusu.

## Karar geçmişi
- Firebase Cloud Functions denendi: Blaze'e geçildi, ama Google Cloud ücretsiz deneme
  hesabı Türkiye'de **ön ödeme** istedi → kullanıcı Cloudflare'i seçti.
  (`functions/` klasörü bu yüzden kullanılmıyor; referans olarak duruyor.)
- Metered TURN: ücretsiz plan sadece 500 MB → kullanılmıyor (hesap açıldı, boş).
- Seçilen yol: **Cloudflare Worker** `maxwell-hoca-api` + **Cloudflare Realtime TURN** (aylık 1.000 GB ücretsiz).

## Durum
- [x] Firestore kuralına `pushTokens/{uid}` eklendi ve YAYINLANDI (29 Kas 17:26). Zararsız; Worker yolu bunu kullanmıyor.
- [x] Worker kodu: `worker/worker.js` (RFC 8291 test vektörü geçti, 16 birim testi geçti: `wip-notlar/*.mjs`).
- [x] Worker oluşturuldu: https://maxwell-hoca-api.raslanelehmed.workers.dev
      (Cloudflare hesabı 307a61f0ca74fc4befc60c1ffe7d935b). Kod editöre yapıştırıldı, **Deploy'a basıldı** —
      dağıtımın başarılı olup olmadığı DOĞRULANMADI.
- [x] workers.dev ve turn.cloudflare.com kullanıcının ağından erişilebilir (test edildi).
- [x] `public/sw.js`'e push + notificationclick işleyicileri eklendi (bu dalda, henüz yayında değil).
- [ ] Worker'a **KV namespace** bağla: değişken adı `KV`.
- [ ] Cloudflare > Realtime > TURN Server > anahtar oluştur → Worker ayarlarına
      `TURN_KEY_ID` (düz değişken) ve `TURN_KEY_API_TOKEN` (**gizli**, kullanıcı yapıştırır) ekle.
- [ ] Siteyi güncelle (istemci):
  - `SITE_CONFIG.apiBase = 'https://maxwell-hoca-api.raslanelehmed.workers.dev'`
  - TURN: `__afterGate` sonrası `GET /turn` (Authorization: Bearer idToken) → `ICE.iceServers`'a ekle; 12 saatte bir yenile.
  - Bildirim: Oda sekmesinde "🔔 Biri çalışmaya başlayınca haber ver" kutusu →
    `GET /vapid` → `pushManager.subscribe` → `POST /subscribe {subscription, lang}`; kapatınca `POST /unsubscribe`.
  - Oda modunda oturum başlayınca (yeni başlangıç, moladan dönüş değil) `POST /notify`.
  - `wip-notlar/patch_v16.py` FCM'e göre yazılmıştı; arayüz/metin kısmı kullanılabilir,
    FCM kısmı (getToken/pushTokens) Worker uçlarıyla değiştirilmeli.
  - Ayrıca patch_v16'daki düzeltme: e-postayla eklenen üye de `status` yayınlasın (roomSync koşulu).
- [ ] Gerçek test: kullanıcının cihazında bildirim, Berkay ile farklı ağda görüntü.

## Not
- Gizli anahtarlar (TURN API token) asla koda/sohbete girmez; kullanıcı Cloudflare panelinde kendisi yapıştırır.
