'use strict';
// İlk açılışta eski sürümün JSON dosyalarını veritabanına taşır. Eski dosyalar silinmez, veri/eski/ klasörüne kopyalanır.
// İki kez çalışsa bile aynı kaydı tekrar eklemez.
const fs = require('fs');
const path = require('path');

module.exports = function tasi(O) {
  const { db, CFG, VERI } = O;
  if (db.ayar('tasindi')) return;
  const oku = f => { try { return JSON.parse(fs.readFileSync(path.join(VERI, f), 'utf8')); } catch { return null; } };
  const eski = path.join(VERI, 'eski');
  const yedekle = f => { const k = path.join(VERI, f); if (fs.existsSync(k)) { fs.mkdirSync(eski, { recursive: true }); fs.cpSync(k, path.join(eski, f), { recursive: true }); } };
  let sayi = { olay: 0, is: 0, zamanlama: 0 };

  db.islem(() => {
    // Eski ayarlar.json'daki ajan görünümleri (ad, oda, renk, gizli) dosyalar taranınca uygulanır
    const gor = {};
    for (const [kod, a] of Object.entries(CFG.ajanlar || {})) gor[kod] = { etiket: a.etiket, oda: a.oda, renk: a.renk, gizli: a.gizli, aciklama: a.aciklama };
    db.ayar('tasinanGorunum', gor);
    // 1) Varsayılan proje: eski ofisin kendisi
    let p = O.projeler(true)[0];
    if (!p) {
      p = O.projeOlustur({ id: 'genel', ad: 'Genel Ofis', aciklama: 'Tüm projelerden bağımsız genel işler', klasor: fs.existsSync(CFG.calismaKlasoru || '') ? CFG.calismaKlasoru : '', departmanlar: (CFG.odalar && CFG.odalar.length ? CFG.odalar : [CFG.varsayilanOda || 'Genel Ofis']) });
      db.ayar('varsayilanProje', p.id);
    }
    // Eski "projeKlasorleri" -> her biri ayrı proje
    for (const k of CFG.projeKlasorleri || []) {
      if (!fs.existsSync(k) || O.projeler(true).some(x => x.klasor === k)) continue;
      try { O.projeOlustur({ ad: path.basename(k), klasor: k, departmanlar: ['Ekip'] }); } catch {}
    }
    // 2) Geçmiş olaylar
    const gdir = path.join(VERI, 'gecmis');
    if (fs.existsSync(gdir)) for (const f of fs.readdirSync(gdir).filter(x => x.endsWith('.jsonl'))) {
      for (const line of fs.readFileSync(path.join(gdir, f), 'utf8').split('\n')) {
        if (!line) continue;
        try {
          const e = JSON.parse(line);
          db.ekle('olaylar', { proje_id: p.id, ajan_id: e.agent, tur: e.type || 'arac', metin: e.text, ek: e.task ? JSON.stringify({ task: e.task }) : '', zaman: e.t });
          sayi.olay++;
        } catch {}
      }
    }
    // 3) İşler (raporlar ve talimatlar)
    for (const j of oku('isler.json') || []) {
      if (db.bir('SELECT 1 FROM calistirmalar WHERE id=?', j.id)) continue;
      const durum = { hazir: 'hazir', hata: 'hata', sirada: 'hata', hazirlaniyor: 'hata' }[j.durum] || 'hata';
      db.ekle('calistirmalar', {
        id: j.id, proje_id: p.id, ajan_id: j.hedef || 'main', hedef: j.hedef || '', tur: j.tur, ad: j.ad, talimat: j.talimat || '',
        calistirici: j.tur === 'ofis' ? 'ofis' : 'claude-code', durum, olusturma: j.olusturma, baslangic: j.baslangic, bitis: j.bitis,
        sonuc: durum === 'hazir' ? j.sonuc : '', hata: durum === 'hata' ? (j.sonuc || 'Yarıda kaldı') : '', maliyet: j.maliyet, kaynak: j.kaynak || 'elle',
        ayar: JSON.stringify({ periyot: j.periyot }),
      });
      sayi.is++;
    }
    // 4) Zamanlamalar
    for (const z of oku('zamanlamalar.json') || []) {
      if (db.bir('SELECT 1 FROM zamanlamalar WHERE id=?', z.id)) continue;
      db.ekle('zamanlamalar', { id: z.id, proje_id: p.id, ad: z.ad, tur: z.tur, siklik: z.siklik, saat: z.saat, dakika: z.dakika || 0, gun: z.gun || 0, talimat: z.talimat || '', hedef: z.hedef || '', aktif: z.aktif ? 1 : 0, son_calisma: z.sonCalisma, son_anahtar: z.sonAnahtar || '', olusturma: z.olusturma || Date.now() });
      sayi.zamanlama++;
    }
    db.ayar('tasindi', Date.now());
  });
  ['isler.json', 'zamanlamalar.json', 'durum.json', 'gecmis'].forEach(yedekle);
  for (const f of ['isler.json', 'zamanlamalar.json', 'durum.json']) { try { fs.unlinkSync(path.join(VERI, f)); } catch {} }
  try { fs.rmSync(path.join(VERI, 'gecmis'), { recursive: true }); } catch {}
  if (sayi.olay + sayi.is + sayi.zamanlama) console.log(`📦 Eski kayıtlar veritabanına taşındı: ${sayi.olay} hareket, ${sayi.is} iş, ${sayi.zamanlama} zamanlama (yedek: veri/eski/)`);
};
