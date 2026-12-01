# Mesajcı

Kullanıcı adı + şifre ile üyelik, kullanıcı adıyla arkadaş ekleme, birebir canlı sohbet.

## Bilgisayarında çalıştır
    npm install
    npm start
Tarayıcıda http://localhost:3000 aç.

## Arkadaşınla kullanmak için internete aç (ücretsiz seçenekler)
1. Klasörü bir GitHub deposuna yükle.
2. render.com (veya railway.app / fly.io) üzerinde "New Web Service" oluştur, depoyu seç.
3. Build komutu: `npm install`   Start komutu: `npm start`
4. Size verilen https adresini arkadaşına gönder. İkiniz de üye olun, sonra kullanıcı adıyla birbirinizi ekleyin.

Not: Ücretsiz planlarda disk kalıcı olmayabilir; mesajların ve hesapların silinmemesi için
sağlayıcıda kalıcı disk bağlayıp `DATA_FILE` ortam değişkenini o diskteki bir dosyaya ayarla (ör. /data/data.json).
Şifreler scrypt ile hashlenir. Üretimde mutlaka https üzerinden kullan.
