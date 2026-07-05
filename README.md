# myllm — Meta Ray-Ban Tarzı Kamera + AI Asistan Prototipi

Bu proje, [LOG'un haberinde](https://www.log.com.tr/meta-ray-ban-akilli-gozlugun-yenisine-ekran-koyabilir/) anlatılan yeni nesil Meta Ray-Ban akıllı gözlüğünün ("Hypernova": camın altında küçük bir ekran, kamera, çevresel farkındalık için yapay zeka, sesli iletişim) yaptığı işin **telefon kamerasıyla kurulabilir bir benzerini** gösteren çalışan bir prototip ve fizibilite çalışmasıdır.

## Fizibilite Sonucu: Evet, yapılabilir ✅

Gözlüğün özel donanımı (gözlük formu, cam içi ekran, dokunmatik çerçeve) dışındaki tüm yazılım zinciri bugün standart teknolojilerle kurulabiliyor:

```
Telefon kamerası (getUserMedia)
        │  kare yakalama (JPEG, ~1024px)
        ▼
Multimodal AI — Claude vision (görüntü + soru anlama)
        │  kısa Türkçe yanıt
        ▼
Ekran overlay ("gözlük HUD simülasyonu") + sesli yanıt (TTS)
```

### Gözlük ↔ Prototip eşleştirmesi

| Meta Ray-Ban (Hypernova) | Bu prototip |
|---|---|
| Gözlük kamerası | Telefon arka kamerası (`getUserMedia`) |
| Cam altındaki küçük ekran | Ekranın sağ-alt köşesinde yarı saydam HUD paneli |
| Meta AI (çevresel farkındalık) | Claude vision (`claude-opus-4-8`) — sahne anlama, soru-cevap, metin çevirisi |
| Sesli iletişim | Web Speech API: konuşma tanıma (tr-TR) + sesli yanıt (TTS) |
| Dokunmatik çerçeve / el hareketleri | Ekran butonları |

### Özellikler

- **👁️ Ne görüyorum?** — Kameradaki sahneyi 1-3 cümleyle tarif eder.
- **🎤 Sesli soru** — Mikrofonla Türkçe soru sorarsınız ("bu hangi bitki?", "şu tabelada ne yazıyor?"), görüntüyle birlikte AI'ya gider, yanıt hem ekranda gösterilir hem seslendirilir. (Ses tanıma desteklenmeyen tarayıcıda yazılı giriş alanı açılır.)
- **🌐 Çevir** — Görüntüdeki yazılı metni bulup Türkçeye çevirir (gözlüğün canlı çeviri özelliğinin kare-bazlı hali).
- **🕶️ Ekranlı ↔ 🔇 Ekransız mod** — İki ürün katmanını yan yana simüle eder (aşağıya bakın).
- Kısa sohbet bağlamı korunur (son 6 tur), böylece "peki bu ne kadar eder?" gibi takip soruları çalışır.

### Ekranlı vs Ekransız mod — iki gözlük katmanının simülasyonu

Alt çubuktaki mod düğmesi, piyasadaki iki farklı akıllı gözlük katmanını temsil eder:

| Mod | Gerçek karşılığı | Prototipte ne olur |
|---|---|---|
| **🕶️ Ekranlı (Display)** | Ray-Ban Display (~$799) / Samsung Haean (2027, $600–900) | Üst durum çubuğu (saat, pil, Gemini/AI, ● ANALİZ), sağ-alt bilgi kartı ve alt-orta **canlı çeviri altyazı bandı** aktif — yanıtlar camda görünür. |
| **🔇 Ekransız (AI)** | Ray-Ban Gen 2 (~$379) / Samsung Jinju (2026, $379–499) | Görsel katman solar/kaybolur; durum çubuğu minimuma iner, altyazı kapanır — yanıt **öncelikle sesle** verilir (gerçek ekransız gözlüklerdeki gibi). |

Böylece aynı yazılım zinciriyle hem ~$799'luk ekranlı deneyimi hem ~$379'luk ekransız deneyimi tek ekranda gösterebiliyorsunuz.

## Kurulum

```bash
pip install -r requirements.txt
cp .env.example .env    # içine ANTHROPIC_API_KEY anahtarınızı yazın
uvicorn server.main:app --host 0.0.0.0 --port 8000
```

Tarayıcıda `http://localhost:8000` açın, kamera izni verin.

### Telefonda test (HTTPS şartı)

`getUserMedia` güvenlik gereği yalnızca **localhost veya HTTPS** üzerinden çalışır. Telefonunuzdan bilgisayarın IP'sine düz HTTP ile bağlanırsanız kamera izni verilmez. Seçenekler:

1. **En kolay:** Masaüstü tarayıcıda webcam ile test edin (`http://localhost:8000`).
2. **Self-signed sertifika:** `openssl req -x509 -newkey rsa:2048 -nodes -keyout key.pem -out cert.pem -days 30 -subj "/CN=localhost"` üretin, sonra `uvicorn server.main:app --host 0.0.0.0 --ssl-keyfile key.pem --ssl-certfile cert.pem` ile başlatıp telefonda `https://<bilgisayar-ip>:8000` açın (sertifika uyarısını kabul edin).
3. **Tünel:** `cloudflared tunnel --url http://localhost:8000` gibi bir araç size geçerli HTTPS adresi verir.

## Maliyet ve Kısıtlar

- **Kare başına maliyet:** ~1024px bir JPEG kare yaklaşık 1.100-1.600 giriş tokenı tutar; sistem promptu ve kısa yanıtla birlikte kare başına kabaca **~1-2 cent** mertebesindedir (`claude-opus-4-8`, $5/1M giriş, $25/1M çıkış). Günlük yüzlerce sorgu için makul; **sürekli izleme** (ör. saniyede 1 kare) saatte binlerce kareye çıkacağı için bu prototipte bilinçli olarak yer almaz — istek üzerine (butonla/sesle) analiz yapılır. Gerçek gözlükler de pil ve maliyet nedeniyle benzer şekilde "uyandırma" ile çalışır.
- **Gecikme:** Kare-bazlı analiz ~1-3 saniye sürer; bu gerçek zamanlı video akışı değil, "bak-sor-yanıtla" modelidir. Gözlükteki deneyim de büyük ölçüde böyledir.
- **Donanım:** Gözlük formu, cam içi ekran ve eller-serbest kullanım simüle edilemez; HUD paneli bunun ekran üzerindeki temsili olarak tasarlandı.
- **Tarayıcı desteği:** Konuşma tanıma (`SpeechRecognition`) en iyi Chrome/Android'de çalışır; Safari/Firefox'ta yazılı giriş devreye girer. TTS tüm modern tarayıcılarda mevcuttur.

## Mimari

- `server/main.py` — FastAPI: `web/` klasörünü sunar; `POST /api/analyze` ucu base64 kareyi ve soruyu alır, Anthropic Python SDK ile Claude'a iletir, kısa Türkçe yanıtı döner. Hız sınırı / kimlik / bağlantı hataları anlamlı HTTP kodlarıyla iletilir.
- `web/app.js` — kamera açma, kareyi 1024px'e küçültüp JPEG'e çevirme, ses tanıma/seslendirme ve HUD güncelleme.
- `web/index.html` + `web/style.css` — tam ekran kamera + gözlük ekranı görünümlü HUD.

## Sonraki adımlar (isteğe bağlı)

- Yanıtı akış (streaming) olarak HUD'a kelime kelime yazdırmak.
- "Sürekli mod": hareket algılandığında otomatik kare gönderimi (maliyet sınırlayıcıyla).
- Gerçek donanım: aynı backend, Raspberry Pi + kamera modülü veya ESP32-CAM gibi bir cihazla da beslenebilir — `POST /api/analyze` ucu istemciden bağımsızdır.
