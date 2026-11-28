# 🏢 Ajan Ofisi

Claude Code çalışanlarını (ajanlarını) 3D bir ofiste izlediğin ve yönettiğin uygulama. Bilgisayarında arka planda çalışır; sen telefondan veya tabletten bakarsın.

- Her proje kendi ofisi gibi açılır. Bina hep aynı kalır, sadece masalardaki kişiler ve oda adları değişir.
- **Genel Yönetici** sadece yönetir: işi doğru kişiye verir, sonucu toplar, rapor yazar. Kendisi dosya yazmaz, komut çalıştırmaz.
- Riskli işler (dosya yazmak, komut çalıştırmak, dış bağlantılar) **senin onayını** bekler. Telefondan "İzin ver / Reddet" dersin.
- Her şey bilgisayarındaki tek bir dosyada saklanır (`veri/ofis.db`). Sunucu kapanıp açılsa da hiçbir şey kaybolmaz; yarım kalan işler kaldığı yerden devam eder.

---

## Kurulum

**Gerekenler:** Node.js (LTS sürümü, en az 22.13) ve Claude Code. İkisi de ücretsiz kurulur; Claude Code için Claude aboneliğin yeterli.

### Windows
1. Klasörü bir yere çıkar (örneğin `Belgeler\ajan-ofisi`). Sonradan yerini değiştirirsen kurulumu tekrar çalıştır.
2. **`KUR.bat`** dosyasına çift tıkla.
   - Node.js yoksa indirme sayfası açılır; "LTS" yazanı kur, sonra `KUR.bat`'a tekrar çift tıkla.
   - Windows "Erişime izin ver" diye sorarsa **Özel ağlar** işaretli olarak izin ver (telefonun bağlanabilmesi için).
3. Tarayıcıda ofis açılır. Açık Claude Code pencerelerini kapatıp yeniden aç.

### Mac
1. Klasörü çıkar, **`KUR-mac.command`** dosyasına sağ tıkla → **Aç**.
2. Gerisi Windows'la aynı.

Kurulum şunları yapar:
- Claude Code'u ofise bağlar (`~/.claude/settings.json` içine küçük bir bağlantı ekler; eski dosyanın yedeği `settings.json.yedek` olarak durur).
- Telefondan erişimi açar ve sana özel, tahmin edilemez bir **erişim anahtarı** üretir.
- Ofisin, bilgisayar her açıldığında arka planda **kendiliğinden başlamasını** ayarlar. Pencere açık kalmaz.

İstemediğin bir şey varsa:
- `node kurulum.js --sadece-bu-pc` → telefondan erişimi açma
- `node kurulum.js --otomatik-yok` → bilgisayar açılınca başlatma
- `node kurulum.js --kaldir` → bağlantıyı ve otomatik başlatmayı kaldır (verilerin silinmez)
- Ofisi durdurmak için: Windows'ta **`OFISI-DURDUR.bat`**

---

## Telefona / tablete bağlama

1. Bilgisayardaki ofiste **☰ Menü → 📱 Telefona bağla**'ya gir.
2. Telefonun kamerasıyla **QR kodu okut**. Ofis açılır.
3. Ana ekrana ekle:
   - **iPhone/iPad (Safari):** Paylaş → **Ana Ekrana Ekle**
   - **Android (Chrome):** ⋮ → **Ana ekrana ekle** / **Uygulamayı yükle**

Artık bir uygulama gibi açılır, her seferinde QR okutman gerekmez.

### Evden çıkınca da bakmak istersen: Tailscale
QR kod normalde **sadece aynı Wi-Fi'da** çalışır. Dışarıdan bağlanmak için ücretsiz **Tailscale** kullan (bilgisayarını internete açmadan, güvenli bir özel bağlantı kurar):
1. Bilgisayara ve telefona **Tailscale** uygulamasını kur, ikisinde de aynı hesapla giriş yap.
2. Ofisi yeniden başlat (`KUR.bat`'a tekrar çift tıklamak yeterli).
3. **Telefona bağla** ekranında "🌍 Her yerden (Tailscale)" yazan QR'ı okut ve onu ana ekrana ekle.

> Ofisi modem ayarlarıyla doğrudan internete açma. Erişim anahtarı olsa da gerek yok; Tailscale daha güvenli.

### Anlık bildirim (isteğe bağlı): ntfy
Onay bekleyen iş, hata veya biten iş olduğunda telefonuna bildirim gelsin istersen:
1. Telefona **ntfy** uygulamasını kur (ücretsiz).
2. Uygulamada **+ (Abone ol)** → başkasının tahmin edemeyeceği bir ad yaz, örneğin `mehmet-ofis-k38vq2`.
3. Ofis klasöründeki `ayarlar.json` dosyasına şunu ekle ve ofisi yeniden başlat:
   ```json
   "ntfyKonu": "mehmet-ofis-k38vq2",
   "disAdres": "http://BILGISAYARIN-TAILSCALE-ADRESI:3333"
   ```
   `disAdres` yazarsan bildirime dokununca ofis açılır.

> ntfy.sh herkese açık bir servistir; bildirimde sadece kısa başlık gider (örneğin "Araştırmacı izin istiyor"). Dosya içeriği gitmez.

---

## Kullanım

### Ekran
- **Ofis:** 3D bina. Bir kişiye, masaya, odaya veya toplantı odasına dokun → bilgileri alttan açılır. Paneli yukarı çekersen büyür, aşağı çekersen kapanır.
- **Görevler:** Açık işler, senin onayını bekleyenler, bitenler, iş akışları.
- **Ekip:** Bu projedeki çalışanlar ve tüm çalışanların.
- **Onaylar:** İzin bekleyen işlemler.
- **Menü:** Komuta merkezi (tüm projeler), projeler, departmanlar, Genel Yönetici, bildirimler, proje ayarları, telefona bağlama.
- **Alttaki yazı kutusu:** Yöneticiye ne istediğini yaz. Önce bir kişiye veya odaya dokunursan iş doğrudan ona gider.

### Ofiste gezinmek
- **Dokunmatik:** tek parmakla sürükle = kaydır, iki parmakla sıkıştır = yakınlaştır / döndür.
- **Fare:** sol tıkla sürükle = kaydır, tekerlek = yakınlaştır, sağ tıkla sürükle = döndür.
- **Klavye:** ok tuşları veya W A S D = kaydır, + / − = yakınlaştır, Q / E = döndür.
- Sağdaki butonlar: + / − yakınlaştır, ⟲ ⟳ döndür, 🎯 başa dön.

### Kişilerin durumları
| Görünüm | Anlamı |
|---|---|
| 🟢 yeşil, klavyeye basıyor | Çalışıyor |
| 🟣 "?" balonu, eli çenesinde | Düşünüyor (bir süredir araç kullanmadı) |
| ⚪ "…" balonu | Sırasını bekliyor |
| 🟠 "!" balonu, etiket sallanıyor | **Senin onayını bekliyor** |
| ⏸ "II" balonu | Duraklatıldı |
| 🔴 "×" balonu | Hata verdi |
| 🔵 ekranda ✓ | İşi bitirdi |
| gri kişi | Çevrimdışı / pasif |

### Yöneticiye komut vermek
"2 yeni çalışan ekle: bir tasarımcı, bir test uzmanı" ya da "Bu haftanın raporunu hazırla" gibi yaz. Yönetici bir **plan** çıkarır; plan sana gösterilir ve sen **Planı uygula** demeden hiçbir şey değişmez.

### Raporlar
Genel Yönetici'ye dokun → **Rapor**:
- **Anlık ofis raporu:** Ofisin kayıtlarından hemen hazırlanır, yapay zekâ kullanmaz.
- **Yorumlu rapor:** Yönetici durumu yorumlar ve öneri yazar (Claude kullanır).
- **Zamanla:** Her saat, her gün belli saatte, hafta içi veya haftalık otomatik rapor/iş.

### İş akışı ve toplantı
- **İş akışı:** Bir iş sırayla birkaç kişiden geçer (araştır → yaz → kontrol et). Her adım bir öncekinin sonucunu alır, sonunda senin onayına gelir.
- **Toplantı:** Seçtiğin kişiler toplantı odasında toplanır, sırayla görüş yazar. Yönetici özet ve yapılacaklar listesi çıkarır; yapılacaklar görev olur.

### Çalışan eklemek
**Ekip → + Yeni çalışan** veya boş bir masaya dokun. Hazır şablonlardan birini seç (Araştırma Analisti, Yazılım Geliştirici, Test Uzmanı, Tasarımcı, SEO Uzmanı…) ya da boş başla.
Yeni çalışan bir **ajan dosyası** olarak `~/.claude/agents/` klasörüne yazılır. Yani Claude Code'da da aynı ajan görünür. Tersi de geçerli: Claude Code'da elle oluşturduğun ajanlar ofiste kendiliğinden belirir.

### İzinler
Proje ayarlarında (veya bir çalışanın profilinde, sadece ona özel) her iş türü için:
- **Serbest:** sormadan yapar
- **Onayımla:** her seferinde sana sorar
- **Kapalı:** hiç yapamaz

| İş türü | Varsayılan |
|---|---|
| Dosya okuma | Serbest |
| İnternette arama | Serbest |
| Dosya yazma/değiştirme | Onayımla |
| Komut çalıştırma | Onayımla |
| Dış bağlantılar (MCP) | Onayımla |

Onay ekranındaki **Hep izin ver** o projede o iş türünü "Serbest" yapar.
Çalışanlar sadece **proje klasörünün** içinde dosya açabilir. Bir projenin bilgileri başka projeye geçmez.

### Silme ve çıkarma
- **Projeden çıkar:** Çalışan o projeden kalkar, geçmişi durur.
- **Kalıcı olarak kaldır:** Adını aynen yazman istenir. Ajan dosyası silinmez, `veri/silinen-ajanlar/` klasörüne taşınır. Geçmiş işleri ve görevleri kayıtlarda kalır.

---

### Telefondan çalıştıysan: kendiliğinden güncelleme
PC kapalıyken telefondaki Claude Code ile bir projede çalışıp değişikliği GitHub'da ana dala (main) aldıysan, PC açılınca ofis o projeyi GitHub'dan kendisi günceller. Sonra her 15 dakikada bir tekrar bakar.
- Projenin klasörü bir GitHub projesi olmalı.
- PC'de kaydedilmemiş değişiklik varsa dokunmaz, sana "Güncellenmedi" bildirimi verir.
- O projede o an iş çalışıyorsa bekler.
- Kapatmak için: ayarlar.json → "otomatikGuncelle": false

### Asset Factory'yi PC'de çalıştırmak (Stardrift 3B tasarımcı)

Ofis klasöründeki **ASSET-FACTORY-KUR.bat** dosyasına çift tıkla. Bir kere yapman yeterli.
- Python 3.13'ü, Blender modülünü (yaklaşık 400 MB) ve kontrol araçlarını kurar. Bilgisayarındaki Blender uygulamasına dokunmaz.
- Stardrift klasörünü kendisi bulur. Bulamazsa klasörü pencereye sürükle.
- Bitince ofisi yeniden başlatır. Ofiste Stardrift → Asset Factory → **▶ Devam ettir** de.

Böylece yönetici Asset Factory'ye de iş verebilir. PC kapalıyken telefondaki Claude Code'dan "Asset Factory olarak devam et" demeye devam edebilirsin.

### Ofisi güncellemek
Ofis klasöründeki **GUNCELLE.bat**'a çift tıkla. Ofisi durdurur, GitHub'dan son sürümü alır ve tekrar açar. Ayarların (ayarlar.json) ve verilerin (veri klasörü) korunur. Git kurulu olmalı.

### GitHub'da onay bekleyenler (görseller dahil)
**Menü → 📦 GitHub'da bekleyenler** (veya **Onaylar → 📦 GitHub** sekmesi): projenin GitHub'ında ana dala henüz birleştirilmemiş tüm dalları gösterir; en yeniler üstte, 2 haftadan eskiler kapalı.
- Her dalda: son değişiklik, kaç dosya değişti ve içindeki **görseller** (önce son teslimin görselleri). Görsele dokununca büyür.
- **GitHub'da aç · birleştir** ile PR'ı açıp onaylarsın.
- Yapay zekâ kullanmaz, kota harcamaz. 15 dakikada bir kendiliğinden yenilenir; **🔄 GitHub'dan yenile** ile hemen kontrol edersin.
- Yönetici de bu listeyi ve projenin durum dosyasını (GitHub'daki ana daldan) her işte görür; "en son ne oldu, ne bekliyor" sorularına buna göre cevap verir.

### Ofisin hafızası
Claude her işe sıfırdan başlar; önceki işleri kendiliğinden hatırlamaz. Bu yüzden ofis, her yeni işte yöneticiye o projede son biten 8 işin kısa özetini verir. Yönetici de ilgili kısmı çalışana iletir.
- Kalıcı bilgiler proje klasöründeki dosyalarda durur. Ofise klasörlü yeni bir proje eklediğinde, klasörde CLAUDE.md yoksa ofis kendisi kurar: **CLAUDE.md** (Claude her oturumda kendiliğinden okur) ve **docs/DURUM.md** (son durum ve iş günlüğü). Var olan dosyalara dokunmaz.
- Çalışanlara her işte durum dosyasını önce okumaları ve iş bitince güncellemeleri söylenir. Böylece hem ofisteki hem telefondaki Claude Code aynı hafızayı kullanır.
- Projeye özel sabit kuralları ofiste **Menü → Proje ayarları → Proje talimatı**'na yaz; her işte gider.
- Kaç işin hatırlanacağını değiştirmek için: ayarlar.json → "hafizaIsSayisi": 8 (0 = kapalı, en fazla 20).

## Sık sorulanlar

**Telefonda "Erişim anahtarı gerekli" yazıyor.** QR kodu tekrar okut. iPhone'da ana ekran uygulaması Safari'den ayrı çalışır; QR'ı okuttuktan sonra ana ekrana eklersen sorun çıkmaz.

**"Bağlantı koptu" yazıyor.** Bilgisayar uykuda veya kapalı olabilir. Uzun süre izleyeceksen bilgisayarın uyku ayarını kapat.

**Çalışanlar iş yapmıyor.** Bilgisayarda bir terminal açıp `claude` yaz; Claude Code açılıyor ve giriş yapılmışsa ofis de çalıştırabilir. Görevin içindeki **Canlı kayıt** hatayı gösterir.

**Maliyet yazıyor, para mı ödeyeceğim?** Gösterilen tutar Claude Code'un tahminidir. Claude aboneliğiyle kullanıyorsan ayrıca ödeme çıkmaz.

**Eski sürümden geçiyorum.** Yeni dosyaları eski klasörün üzerine çıkar ve `KUR.bat`'a tıkla. Eski odaların, ajanların, raporların ve zamanlamaların ilk açılışta otomatik taşınır (eski dosyaların yedeği `veri/eski/` içinde durur).

---

## Bilinen sınırlar (dürüstçe)
- Şimdilik çalışanları sadece **Claude Code** çalıştırabilir. Doğrudan Anthropic API ile çalışan bir seçenek eklenmedi (ayrı ücretli API anahtarı gerektirir). Sistem buna hazır; ileride eklenebilir.
- Masaların yeri elle sürüklenemez; her odada sıralı masalar var. Bir çalışanın masasını profilinden veya boş masaya dokunarak değiştirebilirsin.
- Tarayıcının kendi bildirimleri (https gerektirdiği için) kullanılmıyor; bunun yerine ntfy var.
- Çok kalabalık ofislerde (yüzlerce kişi) eski telefonlar yavaşlayabilir.
- Sunucu kapalıyken ofis çalışmaz ama Claude Code normal kullanımda çalışmaya devam eder; bağlantı sessizce atlanır.

## Dosyalar
| | |
|---|---|
| `server.js` | Sunucu |
| `sunucu/` | Veritabanı, işler, onaylar, zamanlayıcı, raporlar |
| `public/` | Ekran (3D sahne ve paneller) |
| `hooks/send.js` | Claude Code ile ofis arasındaki bağlantı |
| `kurulum.js`, `KUR.bat`, `KUR-mac.command` | Kurulum |
| `ayarlar.json` | Ayarların (kurulumda oluşur) |
| `veri/ofis.db` | Tüm kayıtlar |
