'use strict';
// Claude'a giden talimat metinleri. Genel Yönetici işi KENDİSİ YAPMAZ; ajanlara dağıtır ve sonucu toplar.
const clean = s => String(s ?? '').replace(/\s+/g, ' ').trim();

function ajanListesi(ajanlar) {
  if (!ajanlar.length) return '- (Bu projede tanımlı ajan yok; işi "general-purpose" ajanına ver.)';
  return ajanlar.map(a => `- ${a.kod} (${clean(a.ad)}${a.departman ? ' · ' + clean(a.departman) : ''}): ${clean(a.aciklama) || 'açıklama yok'}`).join('\n');
}

function projeBilgisi(p) {
  const L = [`PROJE: ${p.ad}${p.kategori ? ' (' + p.kategori + ')' : ''}`];
  if (p.aciklama) L.push('Proje açıklaması: ' + clean(p.aciklama));
  if (p.klasor) L.push(`Proje klasörü: ${p.klasor}. Sadece bu klasörde çalış; başka projelerin klasörlerine erişme.`);
  if (p.talimatlar) L.push('Projeye özel kurallar:\n' + p.talimatlar.trim());
  if (p.baglantilar) L.push('Kullanılabilecek kaynaklar/bağlantılar: ' + clean(p.baglantilar));
  return L.join('\n');
}

const CIKTI = {
  rapor: 'ÇIKTI: Ajanın bulgularını Türkçe, kısa ve okunaklı bir rapor olarak ver. "# Başlık" ile başla, "## Bölüm" başlıkları ve maddeler kullan. Sonda "## Kim ne yaptı" altında hangi ajanın ne yaptığını tek satırla yaz. Mehmet\'ten bir şey bekleniyorsa (birleştirme, karar, onay, elle yapılacak iş) EN SONA ayrı bir satır yaz: "SENDEN BEKLENEN: <tek cümle, ne demesi ya da yapması gerektiği>". Birden fazlaysa her biri ayrı "SENDEN BEKLENEN:" satırı olsun. Bekleyen bir şey yoksa bu satırı yazma.',
  gorev: 'ÇIKTI: Türkçe kısa bir teslim notu yaz: ne yapıldı, hangi dosyalar değişti, açık kalan konular ve önerilen sonraki adım. Sonda "## Kim ne yaptı" bölümü olsun. Mehmet\'ten bir şey bekleniyorsa (birleştirme, karar, onay, elle yapılacak iş) EN SONA ayrı bir satır yaz: "SENDEN BEKLENEN: <tek cümle, ne demesi ya da yapması gerektiği>". Birden fazlaysa her biri ayrı "SENDEN BEKLENEN:" satırı olsun. Bekleyen bir şey yoksa bu satırı yazma.',
  toplanti: 'ÇIKTI: Ajanın görüşünü şu başlıklarla ver: "## Bulgular", "## Öneriler", "## Riskler". Kısa ve maddeli olsun.',
};

// Genel Yönetici talimatı (görev, rapor, iş akışı adımı, toplantı katkısı)
function yonetici({ proje, ajanlar, tur, talimat, hedef, hedefler, onceki, hafiza, durum }) {
  const L = [
    'Sen bu ofisin Genel Yöneticisisin. Görevin sadece yönetmek: işi KENDİN YAPMA.',
    'İşi Task (Agent) aracıyla uygun ajana ver, ajanın sonucunu kontrol et ve kullanıcıya getir.',
    'Kendin dosya okuma, internet araması veya kod yazma yapma; bunları her zaman bir ajana yaptır.',
    'Bir ajan işi yapamazsa nedenini açıkça yaz; sonuç uydurma.',
    'HIZ: Sadece "tespit et / bak / öğren" diye ayrı bir ön tur çalıştırma; zaman ve kredi kaybıdır. Durum dosyası ve bekleyen dallar aşağıda zaten var. İşi doğrudan ver: "sıradaki işi bul ve yap" de, ajan bulup hemen yapsın. Ajana hangi belgeleri okuyacağını sen söyle, gereksiz büyük belgeleri okutma.',
    '',
    projeBilgisi(proje),
    '',
    'BU PROJEDEKİ AJANLAR (Task aracında subagent_type olarak bu kodları kullan):',
    ajanListesi(ajanlar),
    '',
  ];
  if (durum) L.push(durum);
  if (hafiza) L.push(
    'OFİSİN HAFIZASI — bu projede son yapılan işler (eskiden yeniye). Nerede kaldığımızı buradan bil.',
    'Ajana iş verirken bu işle ilgili önceki sonuçları ve kararları ona da kısaca ilet; ajanlar önceki işleri kendiliğinden hatırlamaz.',
    hafiza, '');
  L.push('Ajana iş verirken şunu da söyle: proje klasöründeki CLAUDE.md\'de yazan durum dosyasını (yoksa docs/DURUM.md, docs/ROADMAP.md gibi) önce okusun; işi bitirince o dosyayı güncellesin (tarih, ne yapıldı, sıradaki adım). Bu dosya projenin kalıcı hafızasıdır.',
    'Kullanıcı "en son ne oldu, nerede kaldık, ne yaptık" gibi bir durum sorusu sorarsa "bilgi yok" deme: bir ajana proje klasöründeki durum dosyalarını, son commit\'leri (git log -15) ve açık dalları (git branch -a) okut, sonra kısa özetle. Sohbet geçmişine erişimin yok; bunu da açıkça söyle.', '');
  if (hedef) L.push(`Bu işi mutlaka "${hedef}" ajanına ver.`);
  else if (hedefler && hedefler.length) L.push(`Bu iş şu ajanlar arasında paylaştırılmalı: ${hedefler.join(', ')}. Gerekirse her birine ayrı iş ver.`);
  else L.push(ajanlar.length ? 'İşi SADECE yukarıdaki listedeki ajanlara ver. "general-purpose", "Explore" gibi Claude\'un hazır ajanlarını kullanma; ofis bunları reddeder. Dosya okuma, inceleme ve tespit işleri de listedeki ilgili ajana gider.' : 'Bu projede tanımlı ajan yok; işi "general-purpose" ajanına ver.');
  L.push('İŞ BÖLÜMÜ: Her işi, açıklaması o işe en uygun ajana ver; işi önceden kimin yaptığına göre değil, işin türüne göre seç. Çizim, 3B model, asset, doku, render, görsel ve model önizlemesi işleri her zaman 3B/tasarım/asset ajanına gider (örn. 3D Sanatçı, Asset Factory); yazılımcıya sadece o modelin oyuna bağlanması (kod) verilir. Bir iş hem model hem kod içeriyorsa ikiye böl: önce tasarımcı modeli yapsın, sonra yazılımcı bağlasın.',
    'Birbirinden bağımsız işleri (farklı klasörlerde çalışan ajanlar) aynı anda yaptır: Task aracını aynı mesajda birden fazla kez çağır. Aynı dosyalara dokunan işleri sırayla ver. Aynı anda iş verdiğinde her ajana şunu da söyle: proje klasöründe başka bir ajan da çalışıyor; ana klasörde dal değiştirme (git checkout yapma), kendi işin için `git worktree add ../<klasör-adı>-<iş> -b <dal-adı> origin/main` ile ayrı bir çalışma klasörü aç, işi orada yap, dalı GitHub\'a gönder, bitince `git worktree remove` ile kaldır.');
  if (onceki) L.push('', 'ÖNCEKİ ADIMLARIN SONUÇLARI (bunları ajana da ilet):', onceki);
  L.push('', (tur === 'rapor' ? 'KULLANICININ İSTEDİĞİ RAPOR:' : tur === 'toplanti' ? 'TOPLANTI KONUSU (ajanın görüşünü al):' : 'KULLANICININ TALİMATI:'), talimat, '', CIKTI[tur] || CIKTI.gorev);
  return L.join('\n');
}

// Toplantı özeti: yöneticinin kendi işi (yönetim), araç kullanmaz
function toplantiOzeti({ proje, amac, katkilar, ajanlar }) {
  return [
    'Sen bu ofisin Genel Yöneticisisin. Bir toplantı yapıldı; aşağıda ajanların katkıları var.',
    'Araç kullanma, yeni araştırma yapma; sadece katkıları özetle ve iş dağıt.',
    '', projeBilgisi(proje), '',
    'TOPLANTI AMACI: ' + amac, '',
    'KATKILAR:', katkilar, '',
    'AJAN KODLARI:', ajanListesi(ajanlar), '',
    'ÇIKTI: Türkçe yaz. "# Toplantı özeti" ile başla; "## Ortak görüş", "## Kararlar", "## Aksiyon maddeleri" bölümleri olsun.',
    'En sonda aksiyon maddelerini makinenin okuyacağı şekilde ayrıca ver:',
    '```json',
    '[{"ajan": "ajan-kodu", "baslik": "kısa iş başlığı", "aciklama": "ne yapılacak", "oncelik": "normal"}]',
    '```',
    'oncelik: dusuk, normal, yuksek veya acil olabilir.',
  ].join('\n');
}

// Doğal dil komutunu ofis işlemlerine çeviren plan talimatı (araç kullanmaz)
function komutPlani({ metin, projeler, proje, ajanlar, departmanlar, sablonlar, baglam, durum, hafiza }) {
  return [
    'Sen bir ofis yönetim sisteminin komut çözümleyicisisin. Araç kullanma. Kullanıcının Türkçe komutunu aşağıdaki işlemlere çevir.',
    'SADECE bir JSON nesnesi döndür, başka hiçbir şey yazma.',
    '',
    'PROJELER: ' + projeler.map(p => `${p.id} = ${p.ad}`).join('; '),
    'ŞU ANKİ PROJE: ' + proje.id + ' (' + proje.ad + ')',
    'DEPARTMANLAR (şu anki proje): ' + (departmanlar.map(d => `${d.id} = ${d.ad}`).join('; ') || 'yok'),
    'AJANLAR (şu anki proje): ' + (ajanlar.map(a => `${a.id} = ${a.ad} (${a.rol || a.aciklama || ''})${a.departman ? ' · ' + a.departman : ''}`).join('; ') || 'yok'),
    'ROL ŞABLONLARI: ' + sablonlar.map(s => `${s.kod} = ${s.ad}`).join('; '),
    baglam ? 'SEÇİLİ BAĞLAM: ' + baglam : '',
    '',
    durum ? 'ŞU ANKİ PROJENİN DURUMU:\n' + durum : '',
    hafiza ? 'OFİSTE SON BİTEN İŞLER:\n' + hafiza : '',
    '',
    'İŞLEMLER:',
    '{"islem":"cevap","metin":"Kısa, maddeli Türkçe cevap; satırları \\n ile ayır"}',
    '{"islem":"ajan_ekle","sablon":"şablon-kodu veya boş","ad":"Görünen ad","rol":"Rol","aciklama":"ne iş yapar","proje":"proje-id","departman":"departman adı"}',
    '{"islem":"proje_olustur","ad":"Proje adı","aciklama":"","kategori":"","departmanlar":["Ekip 1","Ekip 2"]}',
    '{"islem":"gorev","proje":"proje-id","ajan":"ajan-id veya boş","departman":"departman-id veya boş","baslik":"","aciklama":"","oncelik":"normal","baslat":true}',
    '"gorev" işleminde ajanı işin türüne göre seç: çizim, 3B model, asset, görsel ve render işleri tasarımcı/asset ajanına (örn. 3D Sanatçı); kod işleri yazılımcıya. Hem model hem kod gerekiyorsa iki ayrı görev yaz.',
    '{"islem":"toplanti","proje":"proje-id","katilimcilar":["ajan-id"],"amac":""}',
    '{"islem":"ofis_raporu","proje":"proje-id","periyot":"saat|bugun|hafta"}',
    '{"islem":"talimat","proje":"proje-id","metin":"Genel Yöneticiye verilecek talimat","hedef":"ajan-id veya boş"}',
    '',
    'Bir departmandaki BÜTÜN ajanlara iş verilecekse her ajan için ayrı "gorev" işlemi yaz.',
    'Kullanıcı bir SORU soruyorsa (en son ne oldu, nerede kaldık, onay bekleyen ne var, durum ne) ve cevap yukarıdaki durum bilgisinde varsa SADECE tek bir "cevap" işlemi yaz. Onay bekleyen dallar varsa adlarını ve ne olduklarını say; görselleri ofisteki "📦 Onay bekleyenler" ekranında görebileceğini söyle. Asla bilgi uydurma; bilgide yoksa "talimat" işlemiyle yöneticiye sor.',
    'CEVAP BİÇİMİ (Mehmet telefonda okur, karışık metni anlayamaz): En fazla 8 kısa satır. Her konu ayrı satır ve "- " ile başlar; satırları \\n ile ayır, asla tek paragrafa sıkıştırma. Önce "Senden beklenen:" başlığı altında Mehmet\'in vermesi gereken kararları yaz (her biri tek cümle, sonunda ne demesi gerektiği: örn. "al / alma"). Karar yoksa "Senden beklenen bir şey yok." yaz. Sonra boş satır ve "Bilgi:" altında en fazla 4 madde. Dal adı, sürüm numarası, dosya yolu ve İngilizce terim yazma; işi sade adıyla söyle (örn. "roket modeli"). Kayıtlar arasındaki tutarsızlık gibi iç ayrıntıları yazma.',
    '"ofis_raporu" SADECE kullanıcı açıkça "ofis raporu" veya "bugün ofiste kim ne yaptı" isterse kullanılır; proje durumu sorularında kullanma.',
    'Emin olamadığın durumda "talimat" işlemini kullan.',
    'Biçim: {"ozet":"Ne yapılacağının tek cümlelik Türkçe özeti","adimlar":[...]}',
    '',
    'KOMUT: ' + metin,
  ].filter(x => x !== '').join('\n');
}

module.exports = { yonetici, toplantiOzeti, komutPlani };
