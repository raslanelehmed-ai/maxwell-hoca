# Maxwell Hoca / Çalışma Arkadaşı

Arkadaşlarla birlikte ders çalışma (body-doubling) sitesi. Sahibi: Raslan Elahmed (raslanelehmed@gmail.com).

## Kullanıcı hakkında
- **Her zaman Türkçe, sade cevap ver.** Raslan İngilizce bilmiyor; teknik terimleri kısaca açıkla.
- Raslan EEM öğrencisi, programcı değil. Adım adım, neye tıklayacağını söyleyerek anlat.

## Yapı
- Site: https://raslanelehmed-ai.github.io/maxwell-hoca/ — `public/` klasörü, `main`'e push edilince GitHub Actions ile GitHub Pages'e yayınlanır.
- `public/index.html`: tüm site tek dosyada (HTML + CSS + JS). Firebase compat SDK 10.12.2 (Google girişi + Firestore).
- `public/sw.js`: service worker (önbellek yok; push bildirimi ve bildirime tıklama).
- `public/notes.json`, `public/notes/`: Kütüphane (PDF notlar). Asıl kitaplar R2'de: `index.json` = `[{id,title,files:[{id,title,file}]}]` (kitap içinde birden çok PDF); PDF'ler `pdf/<id>.pdf`.
- `firestore.rules`: Firestore kuralları. **Firebase konsolunda yayınlamadan önce Raslan'dan onay al.**
- `worker/worker.js`: Cloudflare Worker `maxwell-hoca-api` (https://maxwell-hoca-api.raslanelehmed.workers.dev). Depodan otomatik yayınlanmaz; Cloudflare panelindeki düzenleyiciye yapıştırılıp Deploy edilir. Sitedeki yeni bir özellik Worker'a da dokunuyorsa Worker'ı da yayınlamayı unutma (yoksa site 404 alır).
  - Uç noktalar: `/vapid`, `/subscribe`, `/unsubscribe`, `/notify` (20 dk sınır), `/test`, `/turn`, `/notes`, `/notes/book`, `/notes/file` (kütüphane, yalnız sahip).
  - Her istek Firebase ID token'ı ile doğrulanır; üyelik Firestore `room/members` okunabiliyor mu diye kontrol edilir.
  - Bağlamalar: `KV` (maxwell-hoca-kv), `NOTES` (R2), `TURN_KEY_ID` (düz), `TURN_KEY_API_TOKEN` (Secret).
- Cloudflare Realtime TURN aktif (ayda 1000 GB ücretsiz). Kameralar 250 kbps / 15 fps ile sınırlı.

## Kurallar (çok önemli)
- **Gizlilik:** kimse kimsenin ne çalıştığını görmez. Çalışma konusu Firestore `status`'a, WhatsApp mesajına, bildirime yazılmaz.
- Gemini API anahtarı ve hiçbir gizli anahtar koda, depoya, sohbete konmaz. Gizli değerleri Raslan kendisi girer.
- Oda üyelerini sadece sahip (raslanelehmed@gmail.com) ekler/çıkarır.
- Ödeme, kart, hesap ayarı, Firebase plan değişikliği, Firestore kuralı yayınlama: önce Raslan'a sor.
- Üç dil var: `tr`, `en`, `ar`. Yeni metin eklerken üçüne de ekle.

## Önemli özellikler
- Oda modu: WebRTC kameralar (Firestore `rtc/` ve `calls/` ile sinyal). Kamerası kapalı olan "izleyici" olarak bağlanır, boş kutusu gösterilmez.
- Özel sesli konuşma (davet ile), mikrofon kontrolü.
- Web Push bildirimleri (Worker üzerinden), WhatsApp grubuna tek dokunuşla haber.
- Yönetim sekmesi (yalnız sahip), mesajlar (dms), kütüphane, tema (Gündüz/Gece/Otomatik).
- Yapay zekâ: Maxwell Hoca Gemini ile konuşur (her kullanıcı kendi anahtarını girer). Claude'a geçiş konuşuldu ama Raslan "şimdilik Gemini kalsın" dedi.

## Test
- Gerçek Firebase'e dokunmadan test: `python3 tests/make_test_page.py` → `tests/test.html` (sahte Firebase `tests/mockfb3.js`, veriyi localStorage'da tutar; `?uid=u1` ile kullanıcı seçilir).
- `cd tests && python3 -m http.server 8765` ile sun; Playwright + Chrome (`--use-fake-device-for-media-stream`) ile iki kullanıcı açılabilir. Örnek: `tests/test_kamera_izleyici.py` (bulut ortamında: `pip install playwright` ve `xvfb-run -a python3 tests/test_kamera_izleyici.py`; sonunda "SONUÇ: HEPSİ GEÇTİ" yazmalı).
- Kütüphane testi: `node tests/fake_api.mjs &` (gerçek worker.js'i bellek içi R2 ile çalıştırır) + `python3 tests/test_kutuphane.py`.
- Değişiklikten sonra kamera/mikrofon/özel konuşma bozulmadı mı kontrol et.

## Açık işler
- Berkay ile gerçek deneme: bildirim geliyor mu, kamera kapatınca izleme çalışıyor mu.
- Raslan'ın "Deneme gönder" bildirimi görünmemişti (Windows bildirim ayarı kontrol edilecek).
- İsteğe bağlı: Firebase'i Blaze'den Spark'a geri almak (onay gerekir), Cloudflare harcama uyarısı.
