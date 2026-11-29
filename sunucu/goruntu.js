'use strict';
// Ekrana gönderilen anlık görüntü: seçili projenin ofisi + tüm projelerin özeti (komuta merkezi).
const { json } = require('./veritabani');
const { GRUPLAR } = require('./arac-metni');

module.exports = function goruntuKur(O) {
  const { db, CFG } = O;

  O.goruntuAjanlari = pid => {
    const out = [];
    const anaC = O.canliAl(pid, 'main');
    out.push({ id: 'main', kod: 'main', ad: CFG.yoneticiAdi, rol: 'Genel Yönetici', renk: '#ef6c3a', durum: O.gorunenDurum(pid, { id: 'main' }), is: anaC.is, sonHareket: anaC.sonHareket, guncelleme: anaC.guncelleme });
    for (const a of O.projeAjanlari(pid)) {
      const c = O.canliAl(pid, a.id);
      out.push({
        id: a.id, kod: a.kod, ad: a.ad, rol: a.rol, aciklama: a.aciklama, model: a.model, saglayici: a.saglayici, renk: a.renk,
        kapsam: a.kapsam, departman: a.departman_id, departmanAd: a.departman_ad, masa: a.masa, durum: O.gorunenDurum(pid, a),
        is: c.is, sonHareket: c.sonHareket, guncelleme: c.guncelleme || a.guncelleme, duraklatildi: a.duraklatildi, aktif: a.durum,
        araclar: a.araclar, yetenekler: a.yetenekler, dosyaVar: !!a.dosya, izinler: O.izinlerOf(pid, a.id),
      });
    }
    return out;
  };

  function genel() {
    const projeler = O.projeler();
    let calisan = 0, bekleyen = 0;
    const projeOzet = projeler.map(p => {
      const aj = O.goruntuAjanlari(p.id);
      const cal = aj.filter(a => ['calisiyor', 'dusunuyor'].includes(a.durum)).length;
      const bek = aj.filter(a => a.durum === 'bekliyor').length;
      calisan += cal; bekleyen += bek;
      const g = db.bir(`SELECT SUM(durum IN ('havuz','atandi','bekliyor','calisiyor','inceleme')) AS acik, SUM(durum='basarisiz') AS basarisiz,
        SUM(durum='inceleme') AS inceleme FROM gorevler WHERE proje_id=?`, p.id) || {};
      return { id: p.id, ad: p.ad, kategori: p.kategori, durum: p.durum, ajan: aj.length - 1, calisan: cal, acikGorev: g.acik || 0, basarisiz: g.basarisiz || 0, inceleme: g.inceleme || 0,
        onay: db.bir("SELECT COUNT(*) AS n FROM onaylar WHERE proje_id=? AND durum='bekliyor'", p.id).n };
    });
    const top = db.bir("SELECT COALESCE(SUM(maliyet),0) AS m, COALESCE(SUM(girdi_token),0) AS gi, COALESCE(SUM(cikti_token),0) AS ci FROM calistirmalar");
    const ay = new Date(); ay.setDate(1); ay.setHours(0, 0, 0, 0);
    const buAy = db.bir('SELECT COALESCE(SUM(maliyet),0) AS m FROM calistirmalar WHERE olusturma >= ?', ay.getTime());
    const g = db.bir(`SELECT SUM(durum IN ('atandi','bekliyor','calisiyor','inceleme')) AS aktif, SUM(durum='basarisiz') AS basarisiz FROM gorevler`) || {};
    return {
      toplamProje: O.projeler(true).length, aktifProje: projeler.filter(p => p.durum === 'aktif').length,
      toplamAjan: db.bir("SELECT COUNT(*) AS n FROM ajanlar WHERE durum != 'arsiv'").n,
      calisan, bekleyen, onayBekleyen: db.bir("SELECT COUNT(*) AS n FROM onaylar WHERE durum='bekliyor'").n,
      aktifGorev: g.aktif || 0, basarisizGorev: g.basarisiz || 0,
      token: top.gi + top.ci, maliyet: top.m, buAyMaliyet: buAy.m, calisanIs: O.calisanSayisi(), projeOzet,
    };
  }

  O.goruntu = pidIstek => {
    const p = O.projeGecerli(pidIstek);
    if (!p) return { hata: 'Proje yok' };
    const pid = p.id;
    const ajanlar = O.goruntuAjanlari(pid);
    const adOf = id => (ajanlar.find(a => a.id === id) || O.ajan(id) || {}).ad || id;
    const akislar = O.akislar(pid).map(a => ({ ...a, sonuc: undefined, adimDurum: db.hepsi('SELECT id, ajan_id, durum, adim, tur FROM gorevler WHERE akis_id=? ORDER BY adim', a.id) }));
    const top = O.aktifToplanti(pid);
    return {
      kullanici: CFG.kullaniciAdi, yonetici: CFG.yoneticiAdi, saat: Date.now(),
      projeler: O.projeler().map(x => ({ id: x.id, ad: x.ad, kategori: x.kategori, durum: x.durum })),
      varsayilanProje: (O.varsayilanProje() || {}).id,
      proje: { ...p, departmanlar: O.departmanlar(pid), marka: (({ yol, ...m }) => m)(O.marka ? O.marka(pid) : {}) },
      yerlesim: O.yerlesim(),
      ajanlar,
      tumAjanlar: O.ajanlar().map(a => ({ id: a.id, kod: a.kod, ad: a.ad, rol: a.rol, kapsam: a.kapsam, durum: a.durum, renk: a.renk, aciklama: a.aciklama,
        projeler: db.hepsi('SELECT proje_id FROM atamalar WHERE ajan_id=? AND aktif=1', a.id).map(r => r.proje_id) })),
      akis: db.hepsi('SELECT * FROM olaylar WHERE proje_id=? ORDER BY id DESC LIMIT 30', pid).map(e => ({ t: e.zaman, ajan: e.ajan_id, ad: adOf(e.ajan_id), tur: e.tur, metin: e.metin, ek: json(e.ek, {}) })),
      isler: db.hepsi("SELECT * FROM calistirmalar WHERE proje_id=? AND (olusturma > ? OR durum IN ('calisiyor','sirada','duraklatildi')) ORDER BY olusturma DESC LIMIT 40", pid, Date.now() - 7 * 864e5).map(c => {
        const ay = json(c.ayar, {});
        return { id: c.id, tur: c.tur, ad: c.ad, durum: c.durum, olusturma: c.olusturma, baslangic: c.baslangic, bitis: c.bitis, maliyet: c.maliyet, hedef: c.hedef, gorev: c.gorev_id, kaynak: c.kaynak, deneme: c.deneme, hata: (c.hata || '').slice(0, 200), plan: !!ay.plan, uygulandi: !!ay.uygulandi };
      }),
      gorevler: O.gorevler(pid).map(g => ({ ...g, sonuc: undefined, sonucVar: !!g.sonuc })),
      zamanlamalar: O.zamanlamalar(pid),
      onaylar: O.bekleyenOnaylar().map(o => ({ ...o, projeAd: (O.proje(o.proje_id) || {}).ad, ajanAd: o.ajan_id === 'main' ? CFG.yoneticiAdi : (O.ajan(o.ajan_id) || {}).ad || o.ajan_id })),
      bildirimler: O.bildirimler(30), okunmamis: db.bir('SELECT COUNT(*) AS n FROM bildirimler WHERE okundu=0').n,
      akislar, toplanti: top ? { id: top.id, ad: top.ad, katilimcilar: top.adimlar.map(a => a.ajan) } : null,
      genel: genel(),
      calistiricilar: Object.values(O.calistiricilar).map(c => ({ id: c.id, ad: c.ad, yetenekler: c.yetenekler })),
      sablonlar: O.SABLONLAR.map(s => ({ kod: s.kod, ad: s.ad, rol: s.rol, aciklama: s.aciklama, araclar: s.araclar, renk: s.renk })),
      izinGruplari: Object.fromEntries(Object.entries(GRUPLAR).map(([k, v]) => [k, v.ad])),
      calismaKlasoru: CFG.calismaKlasoru,
    };
  };

  // Çalışan profili: talimatı, kullanımı, geçmişi
  O.ajanProfili = (id, pid) => {
    const a = O.ajan(id); if (!a) throw new Error('Çalışan bulunamadı');
    const kul = db.bir("SELECT COUNT(*) AS n, COALESCE(SUM(maliyet),0) AS m, COALESCE(SUM(girdi_token),0) AS gi, COALESCE(SUM(cikti_token),0) AS ci FROM calistirmalar WHERE hedef=?", id);
    return {
      ajan: a, talimat: O.ajanTalimati(id),
      atamalar: db.hepsi('SELECT t.*, p.ad AS proje_ad, d.ad AS departman_ad FROM atamalar t JOIN projeler p ON p.id=t.proje_id LEFT JOIN departmanlar d ON d.id=t.departman_id WHERE t.ajan_id=?', id).map(t => ({ ...t, izinler: json(t.izinler, {}) })),
      kullanim: { is: kul.n, maliyet: kul.m, token: kul.gi + kul.ci },
      isler: db.hepsi("SELECT id, ad, durum, tur, olusturma, bitis, maliyet, proje_id FROM calistirmalar WHERE hedef=? ORDER BY olusturma DESC LIMIT 30", id),
      gorevler: db.hepsi("SELECT id, baslik, durum, oncelik, proje_id, guncelleme FROM gorevler WHERE ajan_id=? ORDER BY guncelleme DESC LIMIT 30", id),
      olaylar: db.hepsi('SELECT * FROM olaylar WHERE ajan_id=? ' + (pid ? 'AND (proje_id=? OR proje_id IS NULL) ' : '') + 'ORDER BY id DESC LIMIT 60', ...(pid ? [id, pid] : [id])).map(e => ({ t: e.zaman, metin: e.metin, tur: e.tur })),
    };
  };
  return O;
};
