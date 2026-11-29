'use strict';
// Projeleri GitHub'dan kendiliğinden günceller (git pull).
// Ofis açılınca ve sonra her 15 dakikada bir çalışır.
// Güvenlik: projede kaydedilmemiş değişiklik varsa veya o projede iş çalışıyorsa dokunmaz.
// Sadece "ileri sarma" (--ff-only) yapar; çakışma olursa hiçbir şeyi değiştirmez, haber verir.
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');

const git = (cwd, args) => new Promise(res => {
  execFile('git', args, { cwd, timeout: 60000, windowsHide: true }, (e, out, err) =>
    res({ ok: !e, out: String(out || '').trim(), err: String(err || e?.message || '').trim() }));
});

module.exports = function guncelleKur(O) {
  const { db, CFG } = O;
  const sonUyari = new Map(); // aynı uyarıyı tekrar tekrar göndermemek için

  async function projeGuncelle(p) {
    if (!p.klasor || !fs.existsSync(path.join(p.klasor, '.git'))) return { durum: 'git-yok' };
    if (db.bir("SELECT 1 FROM calistirmalar WHERE proje_id=? AND durum IN ('calisiyor','duraklatildi')", p.id)) return { durum: 'calisiyor' };
    const st = await git(p.klasor, ['status', '--porcelain', '--untracked-files=no']);
    if (!st.ok) return { durum: 'hata', mesaj: st.err };
    if (st.out) return uyar(p, 'degisiklik', 'Güncellenmedi: ' + p.ad, 'Bu bilgisayarda kaydedilmemiş değişiklikler var. Önce onları gönder (push) veya geri al.');
    const up = await git(p.klasor, ['rev-parse', '--abbrev-ref', '@{u}']);
    if (!up.ok) return { durum: 'uzak-yok' };
    const fe = await git(p.klasor, ['fetch', '--quiet']);
    if (!fe.ok) return { durum: 'hata', mesaj: fe.err }; // internet yoksa sessizce geç
    const say = await git(p.klasor, ['rev-list', '--count', 'HEAD..@{u}']);
    if (!say.ok || say.out === '0') return { durum: 'guncel' };
    const pl = await git(p.klasor, ['merge', '--ff-only', '@{u}']);
    if (!pl.ok) return uyar(p, 'catisma', 'Güncellenemedi: ' + p.ad, 'Bu bilgisayardaki ve GitHub\'daki değişiklikler birbirinden ayrılmış. Elle birleştirmek gerekiyor.');
    sonUyari.delete(p.id);
    O.olay(p.id, 'main', 'oturum', `🔄 GitHub'dan güncellendi: ${say.out} yeni değişiklik alındı.`); // bildirim değil: kalabalık yapmasın
    O.ajanlariTara();
    return { durum: 'guncellendi', sayi: Number(say.out) };
  }
  function uyar(p, tur, baslik, metin) {
    if (sonUyari.get(p.id) !== tur) { sonUyari.set(p.id, tur); O.bildir(p.id, 'uyari', baslik, metin, { proje: p.id }); }
    return { durum: tur };
  }

  let calisiyor = false;
  O.projeleriGuncelle = async () => {
    if (calisiyor || CFG.otomatikGuncelle === false) return [];
    calisiyor = true;
    const sonuc = [];
    try { for (const p of O.projeler()) { try { sonuc.push({ proje: p.id, ...(await projeGuncelle(p)) }); } catch (e) { sonuc.push({ proje: p.id, durum: 'hata', mesaj: e.message }); } } }
    finally { calisiyor = false; }
    for (const p of O.projeler()) { try { O.teslimleriYenile && await O.teslimleriYenile(p.id); } catch {} }
    return sonuc;
  };
  setTimeout(O.projeleriGuncelle, 3000);
  setInterval(O.projeleriGuncelle, 15 * 60 * 1000);
};
