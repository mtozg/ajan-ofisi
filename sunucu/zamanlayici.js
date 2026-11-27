'use strict';
// Zamanlanmış raporlar ve işler (saatlik, her gün, hafta içi, haftalık). Sunucu açıkken çalışır.
const SIKLIK = ['saatlik', 'gunluk', 'haftaici', 'haftalik'];
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

module.exports = function zamanlayiciKur(O) {
  const { db, uid, short } = O;
  const satir = r => r && { ...r, aktif: !!r.aktif };
  O.zamanlamalar = pid => db.hepsi('SELECT * FROM zamanlamalar WHERE proje_id=? ORDER BY olusturma', pid).map(satir);
  O.zamanlama = id => satir(db.bir('SELECT * FROM zamanlamalar WHERE id=?', id));

  function temizle(b, eski = {}) {
    const z = {};
    if (b.ad !== undefined) z.ad = short(b.ad, 60) || 'Zamanlanmış rapor';
    if (b.tur !== undefined) z.tur = ['ofis', 'rapor', 'gorev'].includes(b.tur) ? b.tur : 'ofis';
    if (b.siklik !== undefined) z.siklik = SIKLIK.includes(b.siklik) ? b.siklik : 'gunluk';
    if (b.saat !== undefined) z.saat = /^\d{2}:\d{2}$/.test(b.saat) ? b.saat : '09:00';
    if (b.dakika !== undefined) z.dakika = Math.min(59, Math.max(0, parseInt(b.dakika) || 0));
    if (b.gun !== undefined) z.gun = Math.min(6, Math.max(0, parseInt(b.gun) || 0));
    if (b.talimat !== undefined) z.talimat = String(b.talimat).slice(0, 8000);
    if (b.hedef !== undefined) z.hedef = String(b.hedef || '');
    if (b.aktif !== undefined) z.aktif = b.aktif ? 1 : 0;
    const son = { ...eski, ...z };
    if (son.tur !== 'ofis' && !String(son.talimat || '').trim()) throw new Error('Claude işi için talimat yaz');
    return z;
  }
  function anahtar(z, d) {
    const hm = pad(d.getHours()) + ':' + pad(d.getMinutes()), gun = d.getDay(), t = ymd(d);
    switch (z.siklik) {
      case 'saatlik': return d.getMinutes() === (z.dakika || 0) ? t + ' ' + pad(d.getHours()) : null;
      case 'gunluk': return hm === z.saat ? t : null;
      case 'haftaici': return hm === z.saat && gun >= 1 && gun <= 5 ? t : null;
      case 'haftalik': return hm === z.saat && gun === z.gun ? t : null;
    }
    return null;
  }
  O.zamanlamaEkle = b => {
    const p = O.projeGecerli(b.proje);
    const z = temizle({ ad: '', tur: 'ofis', siklik: 'gunluk', saat: '09:00', dakika: 0, gun: 1, talimat: '', hedef: '', aktif: true, ...b });
    const id = uid('z');
    db.ekle('zamanlamalar', { id, proje_id: p.id, ...z, olusturma: Date.now(), son_anahtar: anahtar({ ...z }, new Date()) || '' });
    O.yayinla(); return O.zamanlama(id);
  };
  O.zamanlamaGuncelle = (id, b) => { const e = O.zamanlama(id); if (!e) throw new Error('Bulunamadı'); db.guncelle('zamanlamalar', id, temizle(b, e)); O.yayinla(); return O.zamanlama(id); };
  O.zamanlamaSil = id => { db.yap('DELETE FROM zamanlamalar WHERE id=?', id); O.yayinla(); };
  O.zamanlamaCalistir = id => {
    const z = O.zamanlama(id); if (!z) throw new Error('Bulunamadı');
    db.guncelle('zamanlamalar', id, { son_calisma: Date.now() });
    return O.isOlustur({
      proje: z.proje_id, tur: z.tur, ad: z.ad, talimat: z.talimat, hedef: z.hedef, kaynak: 'zamanlama',
      periyot: z.siklik === 'saatlik' ? 'saat' : z.siklik === 'haftalik' ? 'hafta' : 'bugun',
    });
  };
  setInterval(() => {
    const d = new Date();
    for (const z of db.hepsi("SELECT z.* FROM zamanlamalar z JOIN projeler p ON p.id=z.proje_id WHERE z.aktif=1 AND p.durum='aktif'")) {
      const k = anahtar(z, d);
      if (k && z.son_anahtar !== k) {
        db.guncelle('zamanlamalar', z.id, { son_anahtar: k });
        try { O.zamanlamaCalistir(z.id); } catch (e) { console.error('Zamanlama çalışmadı:', z.ad, e.message); }
      }
    }
  }, 15000);
  return O;
};
