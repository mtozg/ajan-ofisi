'use strict';
// Ofisin beyni: projeler, departmanlar, ajanlar, masalar, canlı durum, olaylar ve bildirimler.
// İş çalıştırma, görevler, onaylar ve akışlar ayrı dosyalarda; hepsi bu nesneyi (O) paylaşır.
const fs = require('fs');
const path = require('path');
const https = require('https');
const { ac, json } = require('./veritabani');
const AD = require('./ajan-dosyalari');
const SABLONLAR = require('./rol-sablonlari');
const { short, VARSAYILAN_IZIN } = require('./arac-metni');

const PALET = ['#2563eb', '#db2777', '#0d9488', '#7c3aed', '#ea580c', '#16a34a', '#0891b2', '#ca8a04', '#be123c', '#4f46e5', '#475569', '#65a30d'];
const uid = (on = '') => on + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const guzelAd = id => String(id).split(/[-_\s]+/).filter(Boolean).map(w => w[0].toLocaleUpperCase('tr') + w.slice(1)).join(' ');
const yolIcinde = (alt, ust) => {
  if (!ust) return false;
  const r = path.relative(path.resolve(ust), path.resolve(alt));
  return r === '' || (!r.startsWith('..') && !path.isAbsolute(r));
};

module.exports = function ofisKur({ ROOT, CFG }) {
  const VERI = path.join(ROOT, 'veri');
  const db = ac(path.join(VERI, 'ofis.db'));
  const O = { db, CFG, VERI, uid, short, SABLONLAR, AD, yolIcinde };
  const now = () => Date.now();

  /* ---------------- yayın (ekranlara anlık bildirim) ---------------- */
  let yayinBekliyor = null;
  O.dinleyiciler = new Set();
  O.yayinla = () => {
    if (yayinBekliyor) return;
    yayinBekliyor = setTimeout(() => { yayinBekliyor = null; for (const f of O.dinleyiciler) { try { f(); } catch (e) { console.error(e); } } }, 120);
  };

  /* ---------------- projeler ---------------- */
  const projeSatir = r => r && { ...r, izinler: { ...VARSAYILAN_IZIN, ...json(r.izinler, {}) }, ek_klasorler: json(r.ek_klasorler, []) };
  O.projeler = (arsivDahil = false) => db.hepsi(`SELECT * FROM projeler ${arsivDahil ? '' : "WHERE durum != 'arsiv'"} ORDER BY sira, olusturma`).map(projeSatir);
  O.proje = id => projeSatir(db.bir('SELECT * FROM projeler WHERE id=?', id));
  O.varsayilanProje = () => O.proje(db.ayar('varsayilanProje')) || O.projeler()[0] || null;
  O.projeGecerli = id => (id && O.proje(id)) || O.varsayilanProje();

  // Proje hafızası: klasörde CLAUDE.md yoksa başlangıç hafıza dosyalarını kurar (var olanlara dokunmaz).
  // Claude Code CLAUDE.md'yi her oturumda kendiliğinden okur; docs/DURUM.md her işten sonra güncellenir.
  O.hafizaKur = id => {
    const p = O.proje(id);
    if (!p || !p.klasor || !fs.existsSync(p.klasor)) return false;
    if (CFG.hafizaDosyasiKur === false) return false;
    if (['CLAUDE.md', path.join('.claude', 'CLAUDE.md')].some(f => fs.existsSync(path.join(p.klasor, f)))) return false;
    const bugun = new Date().toLocaleDateString('tr-TR');
    const mevcut = ['docs/DURUM_DEVAM.md', 'docs/DURUM.md', 'DURUM.md', 'docs/ROADMAP.md', 'ROADMAP.md'].find(f => fs.existsSync(path.join(p.klasor, f)));
    const durumDosyasi = mevcut || 'docs/DURUM.md';
    try {
      fs.writeFileSync(path.join(p.klasor, 'CLAUDE.md'), [
        `# ${p.ad}: Claude için proje hafızası`, '',
        'Bu dosyayı Claude Code her oturumda kendiliğinden okur. Kısa tut; ayrıntı docs/ altındaki belgelerde.', '',
        '## Proje', p.aciklama ? p.aciklama : '(Kısa tanımı buraya yaz: ne işe yarar, nasıl çalışır, nerede yayında.)', '',
        '## Nerede kaldık? (işe başlamadan oku)', `1. \`${durumDosyasi}\`: son durum, yapılanlar, sıradaki işler. **Önce bunu oku.**`, '',
        '## İş bitince (zorunlu)',
        `- \`${durumDosyasi}\`'yi güncelle: tarih, ne yapıldı, hangi dal, sıradaki adım, Mehmet'ten beklenen karar.`,
        '- Kalıcı bir karar alındıysa aşağıdaki "Kurallar" bölümüne ekle.',
        '- Bir sonraki oturum sohbeti göremeyecek; ona lazım olan her şey bu dosyalarda olmalı.', '',
        '## Kurallar',
        '- Her iş ayrı dal; ana dala (main) doğrudan yazma. Merge ve force-push yok, birleştirme kararı Mehmet\'te.',
        '- Gizli anahtar ve şifreleri asla dosyalara yazma.',
        '- Mehmet ile Türkçe, sade ve kısa konuş; açıklanmamış İngilizce terim kullanma.', '',
      ].join('\n'));
      const docs = path.join(p.klasor, 'docs'), durum = path.join(docs, 'DURUM.md');
      if (!mevcut && !fs.existsSync(durum)) {
        fs.mkdirSync(docs, { recursive: true });
        fs.writeFileSync(durum, [
          `# ${p.ad}: durum ve devam notu`, '',
          '**Bu dosya projenin hafızasıdır.** Her işten sonra güncellenir; en yeni bilgi en üstte.', '',
          '## Son durum', '- (Henüz iş yapılmadı.)', '',
          '## Sıradaki işler', '- Henüz belirlenmedi.', '',
          '## İş günlüğü', '<!-- Her iş için bir satır: GG.AA.YYYY · ne yapıldı · dal · not -->',
          `- ${bugun} · Proje ofise eklendi, hafıza dosyaları kuruldu.`, '',
        ].join('\n'));
      }
      O.olay(id, 'main', 'oturum', '🧠 Proje hafızası kuruldu (CLAUDE.md, docs/DURUM.md)');
      return true;
    } catch (e) { O.olay(id, 'main', 'oturum', '⚠️ Hafıza dosyası yazılamadı: ' + e.message); return false; }
  };

  O.projeOlustur = b => {
    const ad = short(b.ad, 60);
    if (!ad) throw new Error('Projeye bir ad ver');
    if (O.projeler(true).some(p => p.ad.toLocaleLowerCase('tr') === ad.toLocaleLowerCase('tr'))) throw new Error(`"${ad}" adında bir proje zaten var`);
    const klasor = String(b.klasor || '').trim();
    if (klasor && !fs.existsSync(klasor)) throw new Error('Proje klasörü bulunamadı: ' + klasor);
    const id = b.id || AD.kodYap(ad) + '-' + Math.random().toString(36).slice(2, 5);
    db.ekle('projeler', {
      id, ad, aciklama: String(b.aciklama || ''), kategori: short(b.kategori, 40), durum: 'aktif', klasor,
      talimatlar: String(b.talimatlar || ''), varsayilan_model: String(b.varsayilan_model || ''),
      izinler: JSON.stringify({ ...VARSAYILAN_IZIN, ...(b.izinler || {}) }), ek_klasorler: JSON.stringify(b.ek_klasorler || []),
      baglantilar: String(b.baglantilar || ''), sira: O.projeler(true).length, olusturma: now(),
    });
    const deps = (b.departmanlar && b.departmanlar.length ? b.departmanlar : ['Ekip']).map(x => String(x).trim()).filter(Boolean);
    deps.forEach(d => O.departmanEkle(id, d));
    for (const e of b.ekip || []) { // ilk ekip: { ajan, departman (ad veya id) }
      const ajanId = typeof e === 'string' ? e : e.ajan;
      if (!O.ajan(ajanId)) continue;
      const dep = O.departmanBul(id, typeof e === 'string' ? '' : e.departman) || O.departmanlar(id)[0];
      O.ata(ajanId, id, { departman: dep && dep.id });
    }
    if (klasor) O.ajanlariTara();
    O.olay(id, 'main', 'oturum', '🏗️ Proje oluşturuldu: ' + ad);
    if (klasor) O.hafizaKur(id);
    O.yerlesim(true); O.yayinla();
    return O.proje(id);
  };

  O.projeGuncelle = (id, b) => {
    const p = O.proje(id); if (!p) throw new Error('Proje bulunamadı');
    const d = {};
    for (const k of ['ad', 'aciklama', 'kategori', 'talimatlar', 'varsayilan_model', 'baglantilar']) if (b[k] !== undefined) d[k] = String(b[k]);
    if (b.klasor !== undefined) {
      const k = String(b.klasor).trim();
      if (k && !fs.existsSync(k)) throw new Error('Proje klasörü bulunamadı: ' + k);
      d.klasor = k;
    }
    if (b.durum && ['aktif', 'beklemede', 'arsiv'].includes(b.durum)) d.durum = b.durum;
    if (b.izinler) d.izinler = JSON.stringify({ ...p.izinler, ...b.izinler });
    if (Array.isArray(b.ek_klasorler)) d.ek_klasorler = JSON.stringify(b.ek_klasorler.map(String).filter(Boolean));
    db.guncelle('projeler', id, d);
    if (d.klasor !== undefined) { O.ajanlariTara(); if (d.klasor) O.hafizaKur(id); }
    O.yayinla();
    return O.proje(id);
  };

  // Claude Code oturumunun klasöründen projeyi bulur (en uzun eşleşen klasör)
  O.projeBul = cwd => {
    let en = null;
    if (cwd) for (const p of O.projeler()) if (p.klasor && yolIcinde(cwd, p.klasor) && (!en || p.klasor.length > en.klasor.length)) en = p;
    return en || O.varsayilanProje();
  };

  /* ---------------- departmanlar ---------------- */
  O.departmanlar = pid => db.hepsi('SELECT * FROM departmanlar WHERE proje_id=? ORDER BY oda', pid);
  O.departman = id => db.bir('SELECT * FROM departmanlar WHERE id=?', id);
  O.departmanBul = (pid, x) => x ? O.departmanlar(pid).find(d => d.id === x || d.ad.toLocaleLowerCase('tr') === String(x).toLocaleLowerCase('tr')) : null;
  O.departmanEkle = (pid, ad, aciklama = '') => {
    ad = short(ad, 40); if (!ad) throw new Error('Departmana bir ad ver');
    const var_ = O.departmanBul(pid, ad); if (var_) return var_;
    const dolu = new Set(O.departmanlar(pid).map(d => d.oda));
    let oda = 0; while (dolu.has(oda)) oda++;
    const id = uid('d');
    db.ekle('departmanlar', { id, proje_id: pid, ad, aciklama, oda, olusturma: now() });
    O.yerlesim(true); O.yayinla();
    return O.departman(id);
  };
  O.departmanGuncelle = (id, b) => {
    const d = O.departman(id); if (!d) throw new Error('Departman bulunamadı');
    const ch = {};
    if (b.ad) ch.ad = short(b.ad, 40);
    if (b.aciklama !== undefined) ch.aciklama = String(b.aciklama);
    if (b.oda !== undefined && Number(b.oda) !== d.oda) {
      const hedef = Number(b.oda), diger = O.departmanlar(d.proje_id).find(x => x.oda === hedef);
      if (diger) db.guncelle('departmanlar', diger.id, { oda: d.oda }); // yer değiştir
      ch.oda = hedef;
    }
    db.guncelle('departmanlar', id, ch); O.yerlesim(true); O.yayinla();
    return O.departman(id);
  };
  O.departmanSil = id => {
    const d = O.departman(id); if (!d) throw new Error('Departman bulunamadı');
    const diger = O.departmanlar(d.proje_id).filter(x => x.id !== id);
    if (!diger.length) throw new Error('Projenin son departmanı silinemez');
    for (const a of db.hepsi('SELECT ajan_id FROM atamalar WHERE departman_id=? AND proje_id=?', id, d.proje_id))
      O.masaAta(d.proje_id, a.ajan_id, diger[0].id);
    db.yap('DELETE FROM departmanlar WHERE id=?', id);
    O.yayinla();
  };

  /* ---------------- ajanlar (kaynak: .claude/agents dosyaları) ---------------- */
  const ajanSatir = r => r && { ...r, duraklatildi: !!r.duraklatildi };
  O.ajan = id => ajanSatir(db.bir('SELECT * FROM ajanlar WHERE id=?', id));
  O.ajanlar = () => db.hepsi('SELECT * FROM ajanlar ORDER BY olusturma').map(ajanSatir);
  O.ajanKodla = (pid, kod) => {
    if (!kod) return null;
    if (pid && O.ajan(pid + '~' + kod)) return pid + '~' + kod;
    if (O.ajan(kod)) return kod;
    return null;
  };
  // Claude Code'un yerleşik ajanları (general-purpose, Explore…) dosyası olmadan kaydedilir
  O.ajanKodlaVeyaKaydet = (pid, kod) => {
    let id = O.ajanKodla(pid, kod);
    if (!id) {
      id = kod;
      db.ekle('ajanlar', { id, kod, ad: guzelAd(kod), rol: 'Claude Code yerleşik ajanı', aciklama: '', kapsam: 'yerlesik', renk: PALET[O.ajanlar().length % PALET.length], olusturma: now(), guncelleme: now() });
    }
    if (pid && !db.bir('SELECT 1 FROM atamalar WHERE ajan_id=? AND proje_id=?', id, pid)) O.ata(id, pid, { otomatik: true });
    return id;
  };

  O.ajanlariTara = () => {
    const bekleyenGorunum = db.ayar('tasinanGorunum') || {}; // eski ayarlar.json'daki ad/oda/renk bilgileri
    let degisti = false;
    const bulunan = new Set();
    const kaynaklar = [{ klasor: AD.GENEL_KLASOR, kapsam: 'genel', pid: null }];
    for (const p of O.projeler(true)) if (p.klasor) kaynaklar.push({ klasor: AD.klasorOf(p.klasor), kapsam: p.id, pid: p.id });
    for (const k of kaynaklar) {
      for (const f of AD.tara(k.klasor)) {
        const id = k.pid ? k.pid + '~' + f.kod : f.kod;
        bulunan.add(id);
        const var_ = db.bir('SELECT * FROM ajanlar WHERE id=?', id);
        if (!var_) {
          const g = bekleyenGorunum[f.kod] || {};
          const sablon = SABLONLAR.find(s => s.kod === f.kod);
          db.ekle('ajanlar', {
            id, kod: f.kod, ad: g.etiket || (sablon && sablon.ad) || guzelAd(f.kod), rol: (sablon && sablon.rol) || '',
            aciklama: f.aciklama || g.aciklama || '', model: f.model, araclar: f.araclar, dosya: f.dosya, kapsam: k.kapsam,
            renk: g.renk || (sablon && sablon.renk) || PALET[O.ajanlar().length % PALET.length], durum: 'aktif', olusturma: now(), guncelleme: now(),
          });
          // Yeni ajan: proje ajanıysa kendi projesine, genel ajansa varsayılan projeye masa açılır
          const hedefP = k.pid || (O.varsayilanProje() || {}).id;
          if (hedefP) {
            const dep = g.oda ? O.departmanEkle(hedefP, g.oda) : null;
            O.ata(id, hedefP, { departman: dep && dep.id, aktif: !g.gizli });
          }
          degisti = true;
        } else {
          const ch = {};
          if (var_.aciklama !== f.aciklama && f.aciklama) ch.aciklama = f.aciklama;
          if (var_.model !== f.model) ch.model = f.model;
          if (var_.araclar !== f.araclar) ch.araclar = f.araclar;
          if (var_.dosya !== f.dosya) ch.dosya = f.dosya;
          if (var_.durum === 'kayip') ch.durum = 'aktif';
          if (Object.keys(ch).length) { ch.guncelleme = now(); db.guncelle('ajanlar', id, ch); degisti = true; }
        }
      }
    }
    // Dosyası silinen ajan "çevrimdışı" görünür; geçmişi silinmez
    for (const a of db.hepsi("SELECT id FROM ajanlar WHERE kapsam != 'yerlesik' AND durum = 'aktif'"))
      if (!bulunan.has(a.id)) { db.guncelle('ajanlar', a.id, { durum: 'kayip', guncelleme: now() }); degisti = true; }
    if (degisti) { O.yerlesim(); O.yayinla(); }
    return degisti;
  };

  O.ajanEkle = b => {
    const sablon = SABLONLAR.find(s => s.kod === b.sablon) || {};
    const ad = short(b.ad || sablon.ad, 40);
    if (!ad) throw new Error('Çalışana bir ad ver');
    const pid = b.proje || (O.varsayilanProje() || {}).id;
    const p = O.proje(pid); if (!p) throw new Error('Proje bulunamadı');
    const kapsam = b.kapsam === 'proje' ? 'proje' : 'genel';
    if (kapsam === 'proje' && !p.klasor) throw new Error('Bu projenin klasörü yok; ajanı "tüm projeler" için oluştur veya projeye klasör ekle.');
    const saglayici = b.saglayici || 'claude-code';
    if (!O.calistiricilar[saglayici]) throw new Error('Bu sağlayıcı kurulu değil: ' + saglayici);
    let kod = AD.kodYap(b.kod || ad);
    const klasor = kapsam === 'proje' ? AD.klasorOf(p.klasor) : AD.GENEL_KLASOR;
    for (let i = 2; fs.existsSync(path.join(klasor, kod + '.md')); i++) kod = AD.kodYap(b.kod || ad) + '-' + i;
    const aciklama = String(b.aciklama || sablon.aciklama || `${ad}: ${b.rol || 'genel işler'}`).replace(/\s+/g, ' ').trim();
    const dosya = AD.yaz({ klasor, kod, aciklama, model: b.model || p.varsayilan_model || '', araclar: b.araclar ?? sablon.araclar ?? '', talimat: b.talimat || sablon.talimat || `Sen bir ${b.rol || ad} olarak çalışıyorsun. İşini dikkatle yap ve sonucu Türkçe, kısa ve net yaz.` });
    const id = kapsam === 'proje' ? pid + '~' + kod : kod;
    db.ekle('ajanlar', {
      id, kod, ad, rol: short(b.rol || sablon.rol || '', 60), aciklama, saglayici, model: b.model || p.varsayilan_model || '',
      araclar: b.araclar ?? sablon.araclar ?? '', yetenekler: String(b.yetenekler || ''), renk: b.renk || sablon.renk || PALET[O.ajanlar().length % PALET.length],
      dosya, kapsam: kapsam === 'proje' ? pid : 'genel', durum: b.aktif === false ? 'pasif' : 'aktif', olusturma: now(), guncelleme: now(),
    });
    let dep = O.departmanBul(pid, b.departman);
    if (!dep && b.departman && typeof b.departman === 'string' && !b.departman.startsWith('d')) dep = O.departmanEkle(pid, b.departman);
    O.ata(id, pid, { departman: dep && dep.id, masa: b.masa, izinler: b.izinler });
    O.olay(pid, id, 'oturum', '👋 Ofise katıldı: ' + ad);
    O.yerlesim(true); O.yayinla();
    return O.ajan(id);
  };

  O.ajanGuncelle = (id, b) => {
    const a = O.ajan(id); if (!a) throw new Error('Çalışan bulunamadı');
    const ch = {};
    if (b.ad) ch.ad = short(b.ad, 40);
    if (b.rol !== undefined) ch.rol = short(b.rol, 60);
    if (b.renk) ch.renk = /^#[0-9a-f]{6}$/i.test(b.renk) ? b.renk : a.renk;
    if (b.yetenekler !== undefined) ch.yetenekler = String(b.yetenekler);
    const dosyaAlan = {};
    for (const k of ['aciklama', 'model', 'araclar', 'talimat']) if (b[k] !== undefined) dosyaAlan[k] = String(b[k]);
    if (Object.keys(dosyaAlan).length) {
      if (!a.dosya || !fs.existsSync(a.dosya)) throw new Error('Bu çalışanın ajan dosyası yok (Claude Code yerleşik ajanı); talimatı değiştirilemez.');
      if (dosyaAlan.aciklama !== undefined) dosyaAlan.aciklama = dosyaAlan.aciklama.replace(/\s+/g, ' ').trim();
      AD.guncelle(a.dosya, dosyaAlan);
      for (const k of ['aciklama', 'model', 'araclar']) if (dosyaAlan[k] !== undefined) ch[k] = dosyaAlan[k];
    }
    ch.guncelleme = now();
    db.guncelle('ajanlar', id, ch); O.yayinla();
    return O.ajan(id);
  };
  O.ajanTalimati = id => { const a = O.ajan(id); try { return a && a.dosya ? AD.oku(a.dosya).talimat : ''; } catch { return ''; } };

  O.ajanDurumu = (id, durum) => {
    if (!['aktif', 'pasif', 'arsiv'].includes(durum)) throw new Error('Geçersiz durum');
    const a = O.ajan(id); if (!a) throw new Error('Çalışan bulunamadı');
    if (a.durum === 'kayip' && durum === 'aktif') throw new Error('Ajan dosyası bulunamadığı için etkinleştirilemez');
    db.guncelle('ajanlar', id, { durum, guncelleme: now() });
    if (durum === 'arsiv') db.yap('UPDATE atamalar SET aktif=0, masa=NULL WHERE ajan_id=?', id);
    O.olay(null, id, 'oturum', durum === 'aktif' ? '▶️ Yeniden etkinleştirildi' : durum === 'pasif' ? '⏹️ Pasif yapıldı' : '🗄️ Arşivlendi');
    O.yayinla();
  };
  O.ajanDuraklat = (id, d) => {
    if (!O.ajan(id)) throw new Error('Çalışan bulunamadı');
    db.guncelle('ajanlar', id, { duraklatildi: d ? 1 : 0, guncelleme: now() });
    O.olay(null, id, 'oturum', d ? '⏸️ Duraklatıldı' : '▶️ Devam ettirildi');
    if (d) O.ajanIsleriniDuraklat && O.ajanIsleriniDuraklat(id);
    else O.kuyrukIsle && O.kuyrukIsle();
    O.yayinla();
  };
  // Kalıcı silme: dosya çöpe değil veri/silinen-ajanlar klasörüne taşınır; iş geçmişi kalır
  O.ajanSil = (id, onay) => {
    const a = O.ajan(id); if (!a) throw new Error('Çalışan bulunamadı');
    if (onay !== a.ad) throw new Error(`Silmek için çalışanın adını aynen yaz: ${a.ad}`);
    let tasinan = '';
    if (a.dosya && fs.existsSync(a.dosya)) tasinan = AD.kaldir(a.dosya, path.join(VERI, 'silinen-ajanlar'));
    db.yap('DELETE FROM atamalar WHERE ajan_id=?', id);
    db.yap('DELETE FROM ajanlar WHERE id=?', id);
    O.olay(null, id, 'oturum', '🗑️ Kalıcı olarak silindi: ' + a.ad + (tasinan ? ' (dosyası: ' + tasinan + ')' : ''));
    O.yayinla();
    return { tasinan };
  };

  /* ---------------- atamalar ve masalar ---------------- */
  O.atama = (ajanId, pid) => db.bir('SELECT * FROM atamalar WHERE ajan_id=? AND proje_id=?', ajanId, pid);
  O.bosMasa = (pid, depId, haric) => {
    const dolu = new Set(db.hepsi('SELECT masa FROM atamalar WHERE proje_id=? AND departman_id=? AND aktif=1 AND masa IS NOT NULL AND ajan_id != ?', pid, depId, haric || '').map(r => r.masa));
    let m = 0; while (dolu.has(m)) m++;
    return m;
  };
  O.ata = (ajanId, pid, { departman, masa, izinler, aktif = true, otomatik } = {}) => {
    const deps = O.departmanlar(pid);
    if (!deps.length) O.departmanEkle(pid, 'Ekip');
    const dep = (departman && O.departmanBul(pid, departman)) || O.departmanlar(pid)[0];
    const var_ = O.atama(ajanId, pid);
    if (var_ && otomatik) return var_; // kullanıcı projeden çıkardıysa otomatik geri eklenmez
    const m = masa != null && masa !== '' ? Number(masa) : O.bosMasa(pid, dep.id, ajanId);
    if (var_) db.yap('UPDATE atamalar SET departman_id=?, masa=?, aktif=?, izinler=COALESCE(?, izinler) WHERE ajan_id=? AND proje_id=?', dep.id, aktif ? m : null, aktif ? 1 : 0, izinler ? JSON.stringify(izinler) : null, ajanId, pid);
    else db.ekle('atamalar', { ajan_id: ajanId, proje_id: pid, departman_id: dep.id, masa: aktif ? m : null, izinler: JSON.stringify(izinler || {}), aktif: aktif ? 1 : 0, olusturma: now() });
    O.yerlesim(); O.yayinla();
    return O.atama(ajanId, pid);
  };
  O.projedenCikar = (ajanId, pid) => {
    db.yap('UPDATE atamalar SET aktif=0, masa=NULL WHERE ajan_id=? AND proje_id=?', ajanId, pid);
    O.olay(pid, ajanId, 'oturum', '🚪 Projeden çıkarıldı (geçmişi duruyor)');
    O.yayinla();
  };
  // Masaya oturtma; masa doluysa iki ajan yer değiştirir
  O.masaAta = (pid, ajanId, depId, masa) => {
    const a = O.atama(ajanId, pid); if (!a) return O.ata(ajanId, pid, { departman: depId, masa });
    const hedefM = masa == null || masa === '' ? O.bosMasa(pid, depId, ajanId) : Number(masa);
    const dolu = db.bir('SELECT ajan_id FROM atamalar WHERE proje_id=? AND departman_id=? AND masa=? AND aktif=1 AND ajan_id != ?', pid, depId, hedefM, ajanId);
    if (dolu) db.yap('UPDATE atamalar SET departman_id=?, masa=? WHERE ajan_id=? AND proje_id=?', a.departman_id, a.masa, dolu.ajan_id, pid);
    db.yap('UPDATE atamalar SET departman_id=?, masa=?, aktif=1 WHERE ajan_id=? AND proje_id=?', depId, hedefM, ajanId, pid);
    O.yerlesim(true); O.yayinla();
  };
  O.izinGuncelle = (ajanId, pid, izinler) => {
    const a = O.atama(ajanId, pid); if (!a) throw new Error('Atama bulunamadı');
    db.yap('UPDATE atamalar SET izinler=? WHERE ajan_id=? AND proje_id=?', JSON.stringify({ ...json(a.izinler, {}), ...izinler }), ajanId, pid);
    O.yayinla();
  };
  // Bir projedeki etkin çalışanlar (masası olanlar)
  O.projeAjanlari = pid => db.hepsi(`SELECT a.*, t.departman_id, t.masa, t.izinler AS atama_izinleri, d.ad AS departman_ad
      FROM atamalar t JOIN ajanlar a ON a.id = t.ajan_id LEFT JOIN departmanlar d ON d.id = t.departman_id
      WHERE t.proje_id=? AND t.aktif=1 AND a.durum != 'arsiv' ORDER BY d.oda, t.masa`, pid).map(ajanSatir);
  O.izinlerOf = (pid, ajanId) => {
    const p = O.proje(pid) || {};
    const iz = { ...VARSAYILAN_IZIN, ...(p.izinler || {}) };
    const a = ajanId && ajanId !== 'main' && O.atama(ajanId, pid);
    if (a) Object.assign(iz, json(a.izinler, {}));
    return iz;
  };

  /* ---------------- sabit bina yerleşimi ----------------
     Oda ve masa sayısı tüm projelerin en büyüğüne göre belirlenir ve sadece büyür.
     Böylece proje değiştirince bina değişmez; sadece masalardaki kişiler değişir. */
  O.yerlesim = (yeniden = false) => {
    let y = db.ayar('yerlesim') || { odaSayisi: 3, masalar: [6, 6, 6] };
    if (!yeniden && y._hesap && now() - y._hesap < 2000) return y;
    const odaMax = db.bir("SELECT MAX(d.oda) AS m FROM departmanlar d JOIN projeler p ON p.id=d.proje_id WHERE p.durum != 'arsiv'");
    const odaSayisi = Math.max(y.odaSayisi, 3, (odaMax && odaMax.m != null ? odaMax.m + 1 : 0));
    const masalar = Array.from({ length: odaSayisi }, (_, i) => y.masalar[i] || 6);
    for (const r of db.hepsi('SELECT d.oda AS oda, MAX(t.masa) AS m, COUNT(*) AS n FROM atamalar t JOIN departmanlar d ON d.id=t.departman_id WHERE t.aktif=1 GROUP BY t.proje_id, d.oda'))
      masalar[r.oda] = Math.min(24, Math.max(masalar[r.oda] || 6, (r.m ?? -1) + 1, r.n));
    const yeni = { odaSayisi, masalar: masalar.map(m => Math.ceil(m / 2) * 2) };
    if (JSON.stringify(yeni) !== JSON.stringify({ odaSayisi: y.odaSayisi, masalar: y.masalar })) db.ayar('yerlesim', yeni);
    y = { ...yeni, _hesap: now() };
    return y;
  };

  /* ---------------- canlı durum ve olaylar ---------------- */
  O.canli = new Map();
  O.canliAl = (pid, aid) => {
    const k = pid + '|' + aid;
    let c = O.canli.get(k);
    if (!c) { c = { durum: 'bos', is: '', sonHareket: '', guncelleme: 0, sonArac: 0 }; O.canli.set(k, c); }
    return c;
  };
  O.durumYaz = (pid, aid, durum, is) => {
    const c = O.canliAl(pid, aid);
    c.durum = durum; if (is !== undefined) c.is = is; c.guncelleme = now();
    if (durum === 'calisiyor') c.sonArac = now();
    O.yayinla();
  };
  O.olay = (pid, aid, tur, metin, ek) => {
    const t = now();
    db.ekle('olaylar', { proje_id: pid, ajan_id: aid, tur, metin, ek: ek ? JSON.stringify(ek) : '', zaman: t });
    if (pid && aid) { const c = O.canliAl(pid, aid); c.sonHareket = metin; c.guncelleme = t; }
    const ad = (aid === 'main' ? CFG.yoneticiAdi : (O.ajan(aid) || {}).ad) || aid || '';
    console.log(`[${new Date(t).toLocaleTimeString('tr-TR')}] ${pid ? (O.proje(pid) || {}).ad + ' · ' : ''}${ad}: ${metin}`);
    O.yayinla();
  };
  O.olaylar = (pid, from, to) => db.hepsi('SELECT * FROM olaylar WHERE proje_id=? AND zaman BETWEEN ? AND ? ORDER BY zaman', pid, from, to);

  // Ekranda görünen durum: hepsi gerçek verilerden hesaplanır
  O.gorunenDurum = (pid, a) => {
    if (a.id !== 'main' && (a.durum === 'pasif' || a.durum === 'kayip')) return 'cevrimdisi';
    if (O.bekleyenOnayVar && O.bekleyenOnayVar(pid, a.id)) return 'onay';
    if (a.duraklatildi) return 'duraklatildi';
    const c = O.canliAl(pid, a.id);
    if (c.durum === 'calisiyor' || c.durum === 'dusunuyor') return now() - c.sonArac < 15000 ? 'calisiyor' : 'dusunuyor';
    if (c.durum === 'bekliyor') return 'bekliyor';
    if (O.sirasiBekleyen && O.sirasiBekleyen(pid, a.id)) return 'bekliyor';
    if (c.durum === 'hata' && now() - c.guncelleme < 10 * 60e3) return 'hata';
    if (c.durum === 'bitti' && now() - c.guncelleme < 90e3) return 'bitti';
    return 'bos';
  };

  /* ---------------- bildirimler ---------------- */
  O.bildir = (pid, tur, baslik, metin = '', hedef = {}) => {
    // Zil sadece senden bir şey beklenen ya da ters giden durumlar için çalar; "bitti" ve raporlar İşler ekranında görünür
    if (CFG.tumBildirimler !== true && ['tamam', 'rapor', 'bilgi'].includes(tur)) { O.yayinla(); return; }
    db.ekle('bildirimler', { proje_id: pid, tur, baslik: short(baslik, 120), metin: short(metin, 400), hedef: JSON.stringify(hedef), okundu: 0, zaman: now() });
    O.yayinla();
    // İsteğe bağlı telefon bildirimi (ntfy uygulaması): ayarlar.json → ntfyKonu
    if (CFG.ntfyKonu && ['onay', 'hata', 'tamam', 'inceleme', 'son_tarih'].includes(tur)) {
      const p = pid && O.proje(pid);
      const govde = JSON.stringify({
        topic: CFG.ntfyKonu, title: (p ? p.ad + ' · ' : '') + baslik, message: metin || baslik,
        tags: [{ onay: 'warning', hata: 'x', tamam: 'white_check_mark', inceleme: 'eyes', son_tarih: 'calendar' }[tur]],
        priority: tur === 'onay' ? 4 : 3, click: CFG.disAdres || undefined,
      });
      try {
        const r = https.request(CFG.ntfySunucu || 'https://ntfy.sh/', { method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(govde) }, timeout: 8000 }, s => s.resume());
        r.on('error', () => {}); r.on('timeout', () => r.destroy()); r.end(govde);
      } catch {}
    }
  };
  O.bildirimler = (limit = 30) => db.hepsi('SELECT * FROM bildirimler ORDER BY id DESC LIMIT ?', limit).map(b => ({ ...b, hedef: json(b.hedef, {}) }));
  O.bildirimOku = id => { if (id === 'hepsi') db.yap('UPDATE bildirimler SET okundu=1'); else db.yap('UPDATE bildirimler SET okundu=1 WHERE id=?', Number(id)); O.yayinla(); };

  return O;
};
module.exports.PALET = PALET;
