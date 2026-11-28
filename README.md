# Maxwell Hoca — Çalışma Arkadaşı

Body-doubling (birlikte sessizce çalışma) sitesi: hedefini yazarsın, Maxwell Hoca masasında yazar; süre dolunca dönüp ilerlemeni sorar. Arkadaşlarla ortak çalışma odası, kamera, özel sesli konuşma ve tahtada görev listesi var.

Canlı site: https://raslanelehmed-ai.github.io/maxwell-hoca/ (eski adres: https://maxwell-hoca.netlify.app — Netlify kredisi bittiği için güncellenmiyor; pages.dev Türkiye'de engelli)

## Dosyalar

| Dosya | Ne işe yarar |
|---|---|
| `public/index.html` | Sitenin tamamı (HTML + CSS + JS tek dosyada). Poster resmi içine gömülü. |
| `public/maxwell-seedance-poster.jpg` | Link önizlemesi resmi (sayfada da gömülü). |
| `public/maxwell-seedance-loop.mp4` | Tahtadaki çalışma odası videosu (döngü). |
| `firestore.rules` | Firebase Firestore güvenlik kuralları (oda, istekler, durum, özel ses). |

## Yayınlama (GitHub Pages)

`main` dalına her gönderimde GitHub Actions `public/` klasörünü otomatik olarak **https://raslanelehmed-ai.github.io/maxwell-hoca/** adresine yayınlar (`.github/workflows/pages.yml`).
Depo ayarlarında **Settings → Pages → Source: GitHub Actions** seçili olmalı.
Firebase Hosting'e geçmek istenirse `firebase.json` hazır (`firebase deploy --only hosting`).

Firestore kuralları değişirse `firestore.rules` içeriğini Firebase Console → Firestore → Rules sekmesine yapıştırıp **Publish**'e bas.

## Ayarlar (`index.html` içindeki `window.SITE_CONFIG`)

- `ownerEmail`: Odanın sahibi; sadece bu hesap kişi ekleyip çıkarabilir.
- `firebase`: Firebase web ayarları (bunlar gizli değildir; güvenlik Firestore kurallarıyla sağlanır).
- `iceServers`: Farklı ağlardaki (yurt Wi-Fi, mobil veri) kişilerin sesinin/görüntüsünün geçmesi için TURN sunucusu. Metered panelinde **TURN Server → Add Credential → Show ICE Servers Array** ile alınan dizi buraya yapıştırılır.

**Gemini API anahtarı koda, bu depoya veya Firebase'e asla yazılmaz.** Her kullanıcı kendi anahtarını sadece kendi tarayıcısına girer.

## Sürüm notları

- **v7:** Link önizlemesi (açıklama + resim), veri tasarrufu açıkken video inmez, Firestore kayıtlarına boyut sınırı, yayın adresi maxwell-hoca.pages.dev (Cloudflare Pages).
- **v6:** v5 özellikleri yeni çalışma odasıyla birleştirildi; TURN desteği (`iceServers`); tahtada işaretlenen görev yerinde kalır; geniş ekranda odak modunda sayaç sahnenin yanında; özel konuşmada eski "Davet gönderildi" yazısı temizlenir.
- **Çalışma odası:** Seedance videosu, tahtada görev listesi, kameralar tahtada, 🎧 ile özel konuşma daveti.
- **v5:** Giriş açıklaması, "Çalışma planı" kartı, hedefi hatırlatan check-in, Bitirdim / Devam edeceğim / Takıldım düğmeleri, ekran ve sekme başlığı uyarısı, ses aç/kapa, 30 saniyelik test oturumu, sekmeler arası tekrar etmeyen soru.
