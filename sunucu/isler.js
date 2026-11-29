'use strict';
// Çalıştırma Yöneticisi (Agent Runtime Manager), görevler, iş akışları, toplantılar ve doğal dil komutları.
// 3D ofis sadece bu kayıtları gösterir; gerçek iş burada, ekrandan bağımsız yürür (tarayıcı kapalı olsa da).
const crypto = require('crypto');
const { json } = require('./veritabani');
const { GRUPLAR } = require('./arac-metni');
const T = require('./talimatlar');
const { ofisRaporu } = require('./ofis-raporu');

const ONCELIK = ['dusuk', 'normal', 'yuksek', 'acil'];
const GOREV_DURUM = ['havuz', 'atandi', 'bekliyor', 'calisiyor', 'inceleme', 'tamamlandi', 'basarisiz', 'iptal'];

module.exports = function islerKur(O) {
  const { db, CFG, uid, short } = O;
  const now = () => Date.now();

  // Kayıtlı çalıştırıcılar. Yeni bir sağlayıcı eklemek için calistiricilar/ klasörüne aynı arayüzde bir dosya yeterli.
  O.calistiricilar = { 'claude-code': require('./calistiricilar/claude-code') };
  const calisan = new Map();   // çalışma no -> { handle, dokunulan:Set }
  const oturumIs = new Map();  // Claude oturum no -> çalışma no
  O.oturumIs = oturumIs;
  O.calisanSayisi = () => calisan.size;

  const isSatir = r => r && { ...r, ayar: json(r.ayar, {}) };
  O.is = id => isSatir(db.bir('SELECT * FROM calistirmalar WHERE id=?', id));
  O.isKayitlari = (id, sonra = 0) => db.hepsi('SELECT * FROM calistirma_kayitlari WHERE calistirma_id=? AND id>? ORDER BY id LIMIT 500', id, sonra);
  const isYaz = (id, ch) => { if (ch.ayar && typeof ch.ayar !== 'string') ch.ayar = JSON.stringify(ch.ayar); db.guncelle('calistirmalar', id, ch); };

  /* ================= Çalıştırma oluşturma ================= */
  O.isOlustur = b => {
    const p = O.projeGecerli(b.proje); if (!p) throw new Error('Proje bulunamadı');
    const tur = ['ofis', 'rapor', 'gorev', 'toplanti', 'ozet', 'plan'].includes(b.tur) ? b.tur : 'gorev';
    const talimat = String(b.talimat || '').trim().slice(0, 12000);
    if (tur !== 'ofis' && !talimat) throw new Error('Talimat boş olamaz');
    const hedef = b.hedef && b.hedef !== 'main' ? b.hedef : '';
    if (hedef && !O.ajan(hedef)) throw new Error('Hedef çalışan bulunamadı');
    const id = uid('i');
    const ad = short(b.ad || (tur === 'ofis' ? 'Ofis raporu' : talimat), 70);
    db.ekle('calistirmalar', {
      id, proje_id: p.id, gorev_id: b.gorev || '', ajan_id: hedef || 'main', hedef, tur, ad, talimat,
      calistirici: tur === 'ofis' ? 'ofis' : 'claude-code', durum: 'sirada', oturum_id: crypto.randomUUID(),
      deneme: 1, devam: 0, olusturma: now(), kaynak: b.kaynak || 'elle',
      ayar: JSON.stringify({ periyot: b.periyot || 'bugun', onceki: b.onceki || '', hedefler: b.hedefler || [], not: b.not || '', amac: b.amac || '' }),
    });
    if (tur === 'ofis') {
      const per = periyot(b.periyot);
      const sonuc = O.ofisRaporuHazirla(p.id, per.from, per.to, `${ad} — ${per.label}`);
      isYaz(id, { durum: 'hazir', baslangic: now(), bitis: now(), sonuc });
      O.olay(p.id, 'main', 'rapor', '📋 Rapor hazırladı: ' + ad);
      O.bildir(p.id, 'rapor', 'Rapor hazır: ' + ad, '', { proje: p.id, is: id });
    } else {
      O.olay(p.id, 'main', 'talimat', (tur === 'rapor' ? '📋 Rapor isteği aldı: ' : tur === 'plan' ? '🧭 Komut aldı: ' : '💬 İş aldı: ') + short(ad, 60), { calistirma: id });
      O.kuyrukIsle();
    }
    O.yayinla();
    return O.is(id);
  };

  function periyot(p) {
    const n = now();
    if (p === 'saat') return { from: n - 3600e3, to: n, label: 'Son 1 saat' };
    if (p === 'hafta') return { from: n - 7 * 864e5, to: n, label: 'Son 7 gün' };
    const d = new Date(); d.setHours(0, 0, 0, 0);
    return { from: d.getTime(), to: n, label: 'Bugün' };
  }
  O.periyot = periyot;

  O.ofisRaporuHazirla = (pid, from, to, baslik) => {
    const p = O.proje(pid);
    const ajanlar = {};
    for (const a of O.goruntuAjanlari(pid)) ajanlar[a.id] = a;
    return ofisRaporu({
      baslik, proje: p, ajanlar, olaylar: O.olaylar(pid, from, to),
      gorevler: db.hepsi('SELECT * FROM gorevler WHERE proje_id=?', pid),
      calistirmalar: db.hepsi('SELECT * FROM calistirmalar WHERE proje_id=? AND olusturma>=?', pid, from - 864e5),
      onaylar: db.hepsi("SELECT * FROM onaylar WHERE proje_id=? AND durum='bekliyor'", pid), from, to,
    });
  };

  /* ================= Kuyruk ================= */
  O.sirasiBekleyen = (pid, aid) => !!db.bir("SELECT 1 FROM calistirmalar WHERE proje_id=? AND hedef=? AND durum='sirada' LIMIT 1", pid, aid)
    || !!db.bir("SELECT 1 FROM gorevler WHERE proje_id=? AND ajan_id=? AND durum='bekliyor' LIMIT 1", pid, aid);

  O.kuyrukIsle = () => {
    const limit = Math.max(1, Number(CFG.ayniAndaIs) || 1);
    const sira = db.hepsi("SELECT * FROM calistirmalar WHERE durum='sirada' ORDER BY olusturma").map(isSatir);
    // Komutları planlamak kısa sürer: uzun bir işin arkasında beklemesin (aynı anda en fazla 2 plan)
    const sayi = tur => [...calisan.values()].filter(x => (x.tur === 'plan') === (tur === 'plan')).length;
    for (const c of sira) {
      if (c.tur === 'plan' ? sayi('plan') >= 2 : sayi('is') >= limit) continue;
      if (c.ayar.bekle && c.ayar.bekle > now()) { setTimeout(O.kuyrukIsle, c.ayar.bekle - now() + 200); continue; }
      const h = c.hedef && O.ajan(c.hedef);
      if (c.hedef && !h) { bitir(c.id, { durum: 'hata', hata: 'Hedef çalışan artık yok.' }); continue; }
      if (h && h.duraklatildi) continue; // ajan duraklatıldı: iş sırada bekler
      if (h && h.durum !== 'aktif') { bitir(c.id, { durum: 'hata', hata: `${h.ad} şu an ${h.durum === 'kayip' ? 'çevrimdışı (ajan dosyası bulunamadı)' : 'pasif'}.` }); continue; }
      baslat(c);
    }
  };

  // Ofisin hafızası: bu projede son biten işlerin kısa özeti. Her yeni iş bununla başlar,
  // böylece yönetici ve çalışanlar nerede kalındığını bilir.
  O.projeHafizasi = (pid, haric) => {
    const n = Math.min(20, Math.max(0, Number(CFG.hafizaIsSayisi ?? 8)));
    if (!n) return '';
    const satirlar = db.hepsi("SELECT * FROM calistirmalar WHERE proje_id=? AND durum='hazir' AND tur NOT IN ('plan','ozet') AND id != ? ORDER BY bitis DESC LIMIT ?", pid, haric || '', n);
    if (!satirlar.length) return '';
    const tarih = t => { const d = new Date(t || 0), z = x => String(x).padStart(2, '0'); return `${z(d.getDate())}.${z(d.getMonth() + 1)} ${z(d.getHours())}:${z(d.getMinutes())}`; };
    return satirlar.reverse().map(r => {
      const a = r.hedef && O.ajan(r.hedef);
      const sonuc = String(r.sonuc || '').replace(/```[\s\S]*?```/g, ' ').replace(/[#*_>`]/g, '').replace(/\s+/g, ' ').trim();
      return `- ${tarih(r.bitis)} · ${short(r.ad || r.talimat, 80)}${a ? ' (' + a.ad + ')' : ''}: ${short(sonuc, 420)}`;
    }).join('\n');
  };

  function istemHazirla(c, p, ajanlar) {
    const hedefAjan = c.hedef ? O.ajan(c.hedef) : null;
    if (c.devam) return 'Ofis sunucusu yeniden başladı ya da iş duraklatılmıştı. Kaldığın yerden devam et; aynı kurallar ve aynı çıktı biçimiyle sonucu ver.';
    if (c.tur === 'plan') {
      return T.komutPlani({ metin: c.talimat, projeler: O.projeler(), proje: p, ajanlar: ajanlar.map(a => ({ id: a.id, ad: a.ad, rol: a.rol, aciklama: a.aciklama, departman: a.departman })), departmanlar: O.departmanlar(p.id), sablonlar: O.SABLONLAR, baglam: c.ayar.baglam, durum: O.projeDurumOzeti ? O.projeDurumOzeti(p.id) : '', hafiza: O.projeHafizasi(p.id, c.id) });
    }
    if (c.tur === 'ozet') return T.toplantiOzeti({ proje: p, amac: c.ayar.amac || c.talimat, katkilar: c.ayar.onceki || '(katkı yok)', ajanlar });
    let talimat = c.talimat;
    if (c.ayar.not) talimat += '\n\nKULLANICININ DÜZELTME NOTU (önceki sonucu buna göre düzelt):\n' + c.ayar.not;
    return T.yonetici({ proje: p, ajanlar, tur: c.tur === 'toplanti' ? 'toplanti' : c.tur === 'rapor' ? 'rapor' : 'gorev', talimat, hedef: hedefAjan && hedefAjan.kod, hedefler: c.ayar.hedefler, onceki: c.ayar.onceki, hafiza: O.projeHafizasi(p.id, c.id), durum: O.projeDurumOzeti ? O.projeDurumOzeti(p.id) : '' });
  }

  function izinListeleri(pid, ajanlar, tur) {
    if (tur === 'plan' || tur === 'ozet') return { izinli: [], yasak: ['*'] };
    const izinler = [O.izinlerOf(pid), ...ajanlar.map(a => O.izinlerOf(pid, a.id))];
    const izinli = ['Task', 'Agent', 'TodoWrite'], yasak = [];
    for (const [g, v] of Object.entries(GRUPLAR)) {
      const liste = g === 'baglanti' ? ['mcp__*'] : v.araclar;
      if (izinler.some(iz => iz[g] !== 'yasak')) izinli.push(...liste); else yasak.push(...liste);
    }
    return { izinli, yasak };
  }

  function baslat(c) {
    const p = O.proje(c.proje_id);
    const calistirici = O.calistiricilar[c.calistirici];
    if (!calistirici) return bitir(c.id, { durum: 'hata', hata: 'Çalıştırıcı bulunamadı: ' + c.calistirici });
    const ajanlar = O.projeAjanlari(p.id).filter(a => a.durum === 'aktif' && !a.duraklatildi && a.kapsam !== 'yerlesik').map(a => ({ id: a.id, kod: a.kod, ad: a.ad, rol: a.rol, aciklama: a.aciklama, departman: a.departman_ad }));
    const { izinli, yasak } = izinListeleri(p.id, O.projeAjanlari(p.id), c.tur);
    isYaz(c.id, { durum: 'calisiyor', baslangic: c.baslangic || now(), son_hareket: now() });
    if (c.gorev_id) db.guncelle('gorevler', c.gorev_id, { durum: 'calisiyor', guncelleme: now() });
    const kayitRef = { dokunulan: new Set(['main']) };
    oturumIs.set(c.oturum_id, c.id);
    O.durumYaz(p.id, 'main', 'calisiyor', (c.tur === 'rapor' ? '📋 ' : c.tur === 'plan' ? '🧭 ' : '💬 ') + c.ad);
    if (c.devam) O.olay(p.id, 'main', 'oturum', '🔁 Kaldığı yerden devam ediyor: ' + c.ad, { calistirma: c.id });
    const handle = calistirici.baslat({
      komut: CFG.claudeKomutu, cwd: p.klasor || CFG.calismaKlasoru, istem: istemHazirla(c, p, ajanlar),
      oturumId: c.oturum_id, devamEt: !!c.devam, izinli, yasak,
      maxTur: c.tur === 'plan' || c.tur === 'ozet' ? 3 : CFG.maxTur, model: CFG.yoneticiModeli || '',
      zamanAsimiDk: CFG.isZamanAsimiDk,
      ortam: { AJAN_OFISI_IS: c.id, AJAN_OFISI_PORT: String(CFG.port) },
      kayit: (tur, metin, ek, ajanKod) => kayitIsle(c, kayitRef, tur, metin, ek || {}, ajanKod),
    });
    calisan.set(c.id, { handle, tur: c.tur, ...kayitRef });
    O.yayinla();
    handle.bitis.then(r => bitir(c.id, r), e => bitir(c.id, { durum: 'hata', hata: String(e && e.message || e) }));
  }

  let sonYazim = 0;
  function kayitIsle(c, ref, tur, metin, ek, ajanKod) {
    const pid = c.proje_id;
    const aid = ajanKod ? O.ajanKodlaVeyaKaydet(pid, ajanKod) : 'main';
    db.ekle('calistirma_kayitlari', { calistirma_id: c.id, zaman: now(), tur, ajan_id: aid, metin: short(metin, 600), ek: Object.keys(ek).length ? JSON.stringify(ek) : '' });
    if (now() - sonYazim > 2000) { sonYazim = now(); isYaz(c.id, { son_hareket: now() }); }
    if (tur === 'dagitim') {
      const hid = O.ajanKodlaVeyaKaydet(pid, ek.ajan || 'general-purpose');
      ref.dokunulan.add(hid);
      O.durumYaz(pid, hid, 'calisiyor', metin);
      O.olay(pid, hid, 'is', '📥 Yeni iş: ' + short(metin, 70), { calistirma: c.id, gorev: c.gorev_id, task: metin });
      O.olay(pid, aid, 'dagitim', `👉 ${(O.ajan(hid) || {}).ad || hid} ajanına iş verdi`, { calistirma: c.id });
    } else if (tur === 'teslim') {
      O.durumYaz(pid, aid, 'bitti');
      O.olay(pid, aid, 'teslim', ek.hata ? '⚠️ İşi tamamlayamadı' : '📦 İşi teslim etti', { calistirma: c.id, gorev: c.gorev_id });
    } else if (tur === 'arac') {
      ref.dokunulan.add(aid);
      O.durumYaz(pid, aid, 'calisiyor');
      O.olay(pid, aid, 'arac', metin, { calistirma: c.id });
      if (['Write', 'Edit', 'MultiEdit', 'NotebookEdit'].includes(ek.arac)) {
        let yol = ''; try { const g = JSON.parse(ek.girdi || '{}'); yol = g.file_path || g.notebook_path || ''; } catch {}
        if (yol) db.ekle('calistirma_kayitlari', { calistirma_id: c.id, zaman: now(), tur: 'dosya', ajan_id: aid, metin: yol, ek: JSON.stringify({ arac: ek.arac }) });
      }
    } else if (tur === 'yanit' || tur === 'dusunuyor') {
      const cn = O.canliAl(pid, aid);
      if (cn.durum !== 'calisiyor' && cn.durum !== 'dusunuyor') O.durumYaz(pid, aid, 'dusunuyor');
      else { cn.guncelleme = now(); }
      ref.dokunulan.add(aid);
    } else if (tur === 'arac_hata') {
      O.olay(pid, aid, 'arac', metin, { calistirma: c.id, hata: true });
    }
    O.yayinla();
  }

  function bitir(id, r) {
    const ref = calisan.get(id); calisan.delete(id);
    const c = O.is(id); if (!c) return;
    oturumIs.delete(c.oturum_id);
    O.onaylariKapat && O.onaylariKapat(id);
    const pid = c.proje_id;
    for (const aid of ref ? ref.dokunulan : []) {
      const cn = O.canliAl(pid, aid);
      if (cn.durum === 'calisiyor' || cn.durum === 'dusunuyor') O.durumYaz(pid, aid, r.durum === 'tamam' ? 'bitti' : r.durum === 'hata' ? 'hata' : 'bos');
    }
    const ch = { bitis: now() };
    if (r.maliyet != null) ch.maliyet = (c.maliyet || 0) + r.maliyet;
    if (r.kullanim) { ch.girdi_token = (c.girdi_token || 0) + r.kullanim.girdi; ch.cikti_token = (c.cikti_token || 0) + r.kullanim.cikti; }
    if (r.turSayisi != null) ch.tur_sayisi = (c.tur_sayisi || 0) + r.turSayisi;
    const anaDurum = d => O.durumYaz(pid, 'main', d, c.ad);

    if (r.durum === 'tamam') {
      Object.assign(ch, { durum: 'hazir', sonuc: r.sonuc, hata: '' });
      let otomatik = false;
      if (c.tur === 'plan') {
        const plan = planCoz(r.sonuc, c.talimat); const sadeceCevap = plan.adimlar.every(a => a.islem === 'cevap');
        // Senin yazdığın komut zaten niyetin: sadece iş verme/cevap içeren planlar sormadan uygulanır.
        // Çalışan ekleme, proje oluşturma gibi yapıyı değiştiren adımlar yine onayına gelir.
        otomatik = !sadeceCevap && CFG.planOtomatikUygula !== false && plan.adimlar.length > 0 && plan.adimlar.every(a => GUVENLI_ISLEM.has(a.islem));
        ch.ayar = { ...c.ayar, plan, ...(sadeceCevap ? { uygulandi: now(), cevap: true } : {}) }; ch.sonuc = planMetni(plan);
      }
      isYaz(id, ch); anaDurum('bitti');
      O.olay(pid, 'main', 'rapor', (c.tur === 'plan' ? '🧭 Plan hazır: ' : '📋 Hazır: ') + c.ad, { calistirma: id });
      if (otomatik) setImmediate(() => { try { O.planUygula(id); } catch (e) { O.bildir(pid, 'hata', 'Komut uygulanamadı: ' + c.ad, e.message, { proje: pid, is: id }); } });
      else if (!c.gorev_id) {
        const beklenen = String(ch.sonuc || '').split('\n').find(x => /SENDEN BEKLENEN\s*:/i.test(x));
        if (c.tur === 'plan' && !(ch.ayar && ch.ayar.cevap)) O.bildir(pid, 'inceleme', 'Onayını bekleyen plan: ' + c.ad, short(ch.sonuc, 200), { proje: pid, is: id });
        else if (beklenen) O.bildir(pid, 'inceleme', 'Senden bekleniyor: ' + short(beklenen.replace(/^.*SENDEN BEKLENEN\s*:\s*/i, '').replace(/[*_`]/g, ''), 110), c.ad, { proje: pid, is: id });
        else if (c.tur !== 'plan') O.bildir(pid, 'tamam', 'Bitti: ' + c.ad, short(ch.sonuc, 200), { proje: pid, is: id });
      }
    } else if (r.durum === 'duraklatildi') {
      isYaz(id, { ...ch, durum: 'duraklatildi', bitis: null }); anaDurum('bos');
      O.olay(pid, 'main', 'oturum', '⏸️ Duraklatıldı: ' + c.ad, { calistirma: id });
    } else if (r.durum === 'iptal') {
      isYaz(id, { ...ch, durum: 'iptal' }); anaDurum('bos');
      O.olay(pid, 'main', 'oturum', '⏹️ İptal edildi: ' + c.ad, { calistirma: id });
    } else {
      const hak = 1 + Math.max(0, Number(CFG.yenidenDeneme ?? 1));
      if (r.gecici && c.deneme < hak && O.calistiricilar[c.calistirici]?.yetenekler.devam) {
        isYaz(id, { ...ch, bitis: null, durum: 'sirada', devam: 1, deneme: c.deneme + 1, hata: r.hata, ayar: { ...c.ayar, bekle: now() + 15000 } });
        O.olay(pid, 'main', 'oturum', `🔁 Geçici sorun, 15 sn sonra yeniden denenecek (${c.deneme + 1}. deneme): ${c.ad}`, { calistirma: id });
        setTimeout(O.kuyrukIsle, 15500);
      } else {
        isYaz(id, { ...ch, durum: 'hata', hata: r.hata || 'Bilinmeyen hata', sonuc: '' }); anaDurum('hata');
        O.olay(pid, 'main', 'rapor', '⚠️ Tamamlanamadı: ' + c.ad, { calistirma: id });
        O.bildir(pid, 'hata', 'Tamamlanamadı: ' + c.ad, r.hata, { proje: pid, is: id, gorev: c.gorev_id });
      }
    }
    if (c.gorev_id) O.gorevSonucu(c.gorev_id, O.is(id));
    O.yayinla();
    setImmediate(O.kuyrukIsle);
  }

  O.isIptal = id => {
    const c = O.is(id); if (!c) throw new Error('İş bulunamadı');
    const k = calisan.get(id);
    if (k) k.handle.iptal('iptal');
    else if (['sirada', 'duraklatildi'].includes(c.durum)) bitir(id, { durum: 'iptal' });
    else throw new Error('Bu iş zaten bitmiş');
  };
  O.isDuraklat = id => {
    const c = O.is(id); if (!c) throw new Error('İş bulunamadı');
    if (!O.calistiricilar[c.calistirici]?.yetenekler.duraklat) throw new Error('Bu çalıştırıcı duraklatmayı desteklemiyor');
    const k = calisan.get(id);
    if (k) k.handle.iptal('duraklatildi');
    else if (c.durum === 'sirada') isYaz(id, { durum: 'duraklatildi' });
    O.yayinla();
  };
  O.isDevam = id => {
    const c = O.is(id); if (!c || c.durum !== 'duraklatildi') throw new Error('Duraklatılmış bir iş değil');
    isYaz(id, { durum: 'sirada', devam: c.baslangic ? 1 : 0 });
    O.kuyrukIsle(); O.yayinla();
  };
  O.isTekrar = id => {
    const c = O.is(id); if (!c) throw new Error('İş bulunamadı');
    if (c.gorev_id) { O.gorevCalistir(c.gorev_id); return O.is(db.bir('SELECT id FROM calistirmalar WHERE gorev_id=? ORDER BY olusturma DESC LIMIT 1', c.gorev_id).id); }
    return O.isOlustur({ proje: c.proje_id, tur: c.tur, ad: c.ad, talimat: c.talimat, hedef: c.hedef, kaynak: 'tekrar', ...c.ayar });
  };
  O.ajanIsleriniDuraklat = aid => {
    for (const [id] of calisan) { const c = O.is(id); if (c && c.hedef === aid) O.isDuraklat(id); }
  };

  // Sunucu açılırken: yarıda kalan işleri bul, mümkünse kaldığı yerden devam ettir
  O.kurtar = () => {
    for (const c of db.hepsi("SELECT * FROM calistirmalar WHERE durum='calisiyor'").map(isSatir)) {
      const dev = O.calistiricilar[c.calistirici]?.yetenekler.devam && c.oturum_id && CFG.otomatikDevam !== false;
      if (dev) {
        isYaz(c.id, { durum: 'sirada', devam: 1, deneme: c.deneme + 1 });
        O.olay(c.proje_id, 'main', 'oturum', '🔁 Sunucu yeniden başladı; iş kaldığı yerden devam ettirilecek: ' + c.ad, { calistirma: c.id });
      } else {
        isYaz(c.id, { durum: 'hata', bitis: now(), hata: 'Ofis sunucusu bu iş sürerken kapandı; iş yarıda kaldı.' });
        if (c.gorev_id) db.guncelle('gorevler', c.gorev_id, { durum: 'basarisiz', guncelleme: now() });
        O.bildir(c.proje_id, 'hata', 'Yarıda kaldı: ' + c.ad, 'Sunucu kapandığı için tamamlanamadı.', { proje: c.proje_id, is: c.id });
      }
    }
    setTimeout(O.kuyrukIsle, 1500);
  };

  // Uzun süre hiçbir hareket olmayan işler için uyarı
  setInterval(() => {
    for (const [id] of calisan) {
      const c = O.is(id);
      if (c && c.son_hareket && now() - c.son_hareket > 10 * 60e3 && !c.ayar.hareketsizUyari) {
        isYaz(id, { ayar: { ...c.ayar, hareketsizUyari: 1 } });
        O.bildir(c.proje_id, 'uyari', 'Uzun süredir hareket yok: ' + c.ad, '10 dakikadır hiçbir adım atılmadı. Onay bekliyor olabilir veya takılmış olabilir.', { proje: c.proje_id, is: id });
      }
    }
  }, 60e3);

  /* ================= Komut planı ================= */
  function planCoz(metin, orijinal) {
    let plan = null;
    const m = /\{[\s\S]*\}/.exec(String(metin || ''));
    if (m) { try { plan = JSON.parse(m[0]); } catch {} }
    if (!plan || !Array.isArray(plan.adimlar) || !plan.adimlar.length) plan = { ozet: 'Komut Genel Yöneticiye talimat olarak verilecek.', adimlar: [{ islem: 'talimat', metin: orijinal }] };
    plan.adimlar = plan.adimlar.filter(a => a && typeof a.islem === 'string').slice(0, 20);
    return plan;
  }
  const GUVENLI_ISLEM = new Set(['gorev', 'talimat', 'cevap', 'ofis_raporu', 'toplanti']);
  const ISLEM_ADI = { ajan_ekle: '👤 Çalışan ekle', proje_olustur: '🏗️ Proje oluştur', gorev: '📌 Görev', toplanti: '🤝 Toplantı', ofis_raporu: '📊 Ofis raporu', talimat: '💬 Talimat', cevap: '💬 Cevap' };
  function planMetni(plan) {
    const cevaplar = plan.adimlar.filter(a => a.islem === 'cevap');
    if (cevaplar.length && cevaplar.length === plan.adimlar.length) return cevaplar.map(a => String(a.metin || '')).join('\n\n');
    return ['# 🧭 Komut planı', '', plan.ozet || '', '', ...plan.adimlar.map((a, i) => `${i + 1}. **${ISLEM_ADI[a.islem] || a.islem}** — ${short(a.baslik || a.ad || a.metin || a.amac || a.periyot || '', 120)}`), '', '_Uygulamak için "Planı uygula" düğmesine bas._'].join('\n');
  }
  O.komut = ({ proje, metin, ajan, departman }) => {
    metin = String(metin || '').trim(); if (!metin) throw new Error('Bir şey yaz');
    const p = O.projeGecerli(proje);
    if (ajan && ajan !== 'main') return { tur: 'gorev', gorev: O.gorevOlustur({ proje: p.id, ajan, baslik: short(metin, 80), aciklama: metin, baslat: true, kaynak: 'komut' }) };
    if (departman) return { tur: 'gorev', gorev: O.gorevOlustur({ proje: p.id, departman, baslik: short(metin, 80), aciklama: metin, baslat: true, kaynak: 'komut' }) };
    const c = O.isOlustur({ proje: p.id, tur: 'plan', ad: short(metin, 70), talimat: metin, kaynak: 'komut' });
    return { tur: 'plan', is: c };
  };
  O.planUygula = id => {
    const c = O.is(id);
    if (!c || c.tur !== 'plan' || c.durum !== 'hazir' || !c.ayar.plan) throw new Error('Uygulanacak bir plan yok');
    if (c.ayar.uygulandi) throw new Error('Bu plan zaten uygulandı');
    isYaz(id, { ayar: { ...c.ayar, uygulandi: now() } });
    const sonuc = [];
    for (const a of c.ayar.plan.adimlar) {
      const pid = (a.proje && O.proje(a.proje)) ? a.proje : c.proje_id;
      try {
        if (a.islem === 'ajan_ekle') { const x = O.ajanEkle({ sablon: a.sablon, ad: a.ad, rol: a.rol, aciklama: a.aciklama, proje: pid, departman: a.departman }); sonuc.push(`✅ Çalışan eklendi: ${x.ad}`); }
        else if (a.islem === 'proje_olustur') { const x = O.projeOlustur({ ad: a.ad, aciklama: a.aciklama, kategori: a.kategori, departmanlar: a.departmanlar }); sonuc.push(`✅ Proje oluşturuldu: ${x.ad}`); }
        else if (a.islem === 'gorev') { const x = O.gorevOlustur({ proje: pid, ajan: a.ajan, departman: a.departman, baslik: a.baslik, aciklama: a.aciklama, oncelik: a.oncelik, baslat: a.baslat !== false, kaynak: 'komut' }); sonuc.push(`✅ Görev: ${x.baslik}`); }
        else if (a.islem === 'toplanti') { const x = O.toplantiBaslat({ proje: pid, katilimcilar: a.katilimcilar, amac: a.amac }); sonuc.push(`✅ Toplantı başladı: ${x.ad}`); }
        else if (a.islem === 'ofis_raporu') { const x = O.isOlustur({ proje: pid, tur: 'ofis', ad: 'Ofis raporu', periyot: a.periyot, kaynak: 'komut' }); sonuc.push(`✅ Rapor hazır|${x.id}`); }
        else if (a.islem === 'talimat') { const x = O.isOlustur({ proje: pid, tur: 'gorev', talimat: a.metin || c.talimat, hedef: a.hedef && O.ajan(a.hedef) ? a.hedef : '', kaynak: 'komut' }); sonuc.push(`✅ Talimat verildi|${x.id}`); }
        else if (a.islem === 'cevap') sonuc.push('💬 ' + short(a.metin, 200));
        else sonuc.push('⚠️ Bilinmeyen işlem atlandı: ' + a.islem);
      } catch (e) { sonuc.push(`❌ ${ISLEM_ADI[a.islem] || a.islem}: ${e.message}`); }
    }
    O.olay(c.proje_id, 'main', 'rapor', '🧭 Plan uygulandı: ' + c.ad);
    O.yayinla();
    return sonuc;
  };

  /* ================= Özet: kim ne yaptı, ne bitti, senden ne bekleniyor ================= */
  const kisaOzet = (t, n = 300) => {
    const satirlar = String(t || '').replace(/```[\s\S]*?```/g, ' ').split('\n')
      .filter(x => !/^\s*#/.test(x) && !/SENDEN BEKLENEN\s*:/i.test(x))
      .map(x => x.replace(/^[#>*\-\s\d.)]+/, '').replace(/[*_`|]/g, '').trim())
      .filter(x => x && !/^(kim ne yaptı|ölçümler|ayrıntı|not:?)$/i.test(x) && !/^[-:| ]+$/.test(x));
    return short(satirlar.slice(0, 3).join(' · '), n);
  };
  O.beklenenKapat = id => { const c = O.is(id); if (c) { isYaz(id, { ayar: { ...c.ayar, beklenenKapandi: now() } }); O.yayinla(); } };
  O.ozet = async (pid, saat = 24) => {
    const bas = now() - Math.max(1, Math.min(24 * 14, Number(saat) || 24)) * 3600e3;
    const isler = db.hepsi("SELECT * FROM calistirmalar WHERE proje_id=? AND (olusturma>=? OR bitis>=? OR durum IN ('calisiyor','sirada','duraklatildi')) ORDER BY COALESCE(bitis, olusturma) DESC LIMIT 200", pid, bas, bas).map(isSatir);
    const ad = id => id === 'main' ? (CFG.yoneticiAdi || 'Genel Yönetici') : ((O.ajan(id) || {}).ad || id);
    const ayrinti = c => {
      const kat = db.hepsi("SELECT DISTINCT ajan_id FROM calistirma_kayitlari WHERE calistirma_id=? AND ajan_id NOT IN ('', 'main')", c.id).map(r => r.ajan_id);
      const kim = [...new Set([...(c.hedef && c.hedef !== 'main' ? [c.hedef] : []), ...kat])].map(ad);
      const dosya = db.bir("SELECT COUNT(DISTINCT metin) AS n FROM calistirma_kayitlari WHERE calistirma_id=? AND tur='dosya'", c.id).n;
      return { id: c.id, ad: c.ad || short(c.talimat, 80), tur: c.tur, durum: c.durum, kim: kim.length ? kim : [ad(c.hedef || 'main')], dosya,
        zaman: c.bitis || c.baslangic || c.olusturma, baslangic: c.baslangic, ozet: kisaOzet(c.durum === 'hata' ? c.hata : c.sonuc) };
    };
    const bekleyen = [];
    for (const o of db.hepsi("SELECT * FROM onaylar WHERE proje_id=? AND durum='bekliyor' ORDER BY olusturma", pid))
      bekleyen.push({ tur: 'izin', id: o.id, ad: `${ad(o.ajan_id)} izin istiyor`, ozet: short(o.ozet, 160), zaman: o.olusturma });
    for (const c of isler) if (c.tur === 'plan' && c.durum === 'hazir' && !c.ayar.uygulandi) bekleyen.push({ tur: 'plan', id: c.id, ad: 'Planı onayla: ' + (c.ad || short(c.talimat, 60)), ozet: kisaOzet(c.sonuc, 160), zaman: c.bitis });
    for (const g of db.hepsi("SELECT * FROM gorevler WHERE proje_id=? AND durum='inceleme' ORDER BY guncelleme DESC", pid))
      bekleyen.push({ tur: 'gorev', id: g.id, ad: 'Sonucu kontrol et: ' + g.baslik, ozet: '', zaman: g.guncelleme });
    const isOlan = isler.filter(c => c.tur !== 'plan' && c.tur !== 'ozet');
    // Bitmiş işlerin "SENDEN BEKLENEN:" satırları (yönetici karar/birleştirme beklediğini böyle yazar).
    // Hallettiysen ekrandaki "✓ Hallettim" ile kapatılır.
    for (const c of isOlan) {
      if (c.durum !== 'hazir' || (c.bitis || 0) < bas || c.ayar.beklenenKapandi) continue;
      const satirlar = String(c.sonuc || '').split('\n').map(x => x.replace(/[*_`]/g, '').trim()).filter(x => /^[-•\s]*SENDEN BEKLENEN\s*:/i.test(x));
      for (const x of satirlar) bekleyen.push({ tur: 'is', id: c.id, ad: short(x.replace(/^[-•\s]*SENDEN BEKLENEN\s*:\s*/i, ''), 160), ozet: c.ad || '', zaman: c.bitis });
    }
    // GitHub'da birleştirilmeyi bekleyen dallar (bu süre içinde güncellenenler)
    const t = O.teslimOnbellek ? O.teslimOnbellek(pid) : null;
    if (t && t.dallar) for (const d of t.dallar.filter(d => d.zaman >= bas))
      bekleyen.push({ tur: 'dal', id: d.ad, ad: `Birleştirmeni bekliyor: ${d.ad}${d.cakisma ? ' ⚠️ çakışma var' : ''}`, ozet: d.cakisma ? 'Ana dalla çakışıyor; önce yöneticiye "dalı ana dalla eşitle" de.' : d.konu, zaman: d.zaman, url: t.github ? `${t.github}/compare/${String(t.ana || 'origin/main').replace(/^origin\//, '')}...${d.ad}` : '' });
    const biten = isOlan.filter(c => c.durum === 'hazir' && (c.bitis || 0) >= bas).map(ayrinti);
    const kisiler = {};
    for (const b of biten) for (const k of b.kim) kisiler[k] = (kisiler[k] || 0) + 1;
    const kul = db.bir("SELECT COUNT(*) AS n, COALESCE(SUM(girdi_token),0) + COALESCE(SUM(cikti_token),0) AS t FROM calistirmalar WHERE proje_id=? AND COALESCE(bitis, olusturma) >= ?", pid, bas);
    const github = O.githubHareket ? await O.githubHareket(pid, bas).catch(() => null) : null;
    return {
      kullanim: { is: kul.n, token: kul.t }, github,
      saat: Number(saat) || 24, bekleyen,
      calisiyor: isOlan.filter(c => ['calisiyor', 'sirada', 'duraklatildi'].includes(c.durum)).map(ayrinti),
      biten, kisiler,
      sorunlu: isOlan.filter(c => c.durum === 'hata' && (c.bitis || c.olusturma) >= bas).map(ayrinti),
      cevaplar: isler.filter(c => c.tur === 'plan' && c.ayar.cevap && (c.bitis || 0) >= bas).slice(0, 5).map(c => ({ id: c.id, ad: c.ad || short(c.talimat, 60), ozet: kisaOzet(c.sonuc, 200), zaman: c.bitis })),
    };
  };

  // Temizlik: 30 günden eski ayrıntılı iş kayıtları, olaylar ve okunmuş bildirimler silinir (işlerin sonuçları kalır)
  const temizle = () => { try {
    const s30 = now() - 30 * 864e5;
    db.yap('DELETE FROM calistirma_kayitlari WHERE zaman < ?', s30);
    db.yap('DELETE FROM olaylar WHERE zaman < ?', s30);
    db.yap('DELETE FROM bildirimler WHERE okundu=1 AND zaman < ?', now() - 14 * 864e5);
  } catch {} };
  setTimeout(temizle, 60e3); setInterval(temizle, 24 * 3600e3);

  /* ================= Görevler ================= */
  const gorevSatir = r => r && { ...r, bagimliliklar: json(r.bagimliliklar, []), onay_gerekli: !!r.onay_gerekli };
  O.gorev = id => gorevSatir(db.bir('SELECT * FROM gorevler WHERE id=?', id));
  O.gorevler = pid => db.hepsi(`SELECT * FROM gorevler WHERE proje_id=? AND (durum NOT IN ('tamamlandi','iptal') OR guncelleme > ?) ORDER BY
      CASE durum WHEN 'inceleme' THEN 0 WHEN 'calisiyor' THEN 1 WHEN 'bekliyor' THEN 2 WHEN 'atandi' THEN 3 WHEN 'havuz' THEN 4 ELSE 5 END,
      CASE oncelik WHEN 'acil' THEN 0 WHEN 'yuksek' THEN 1 WHEN 'normal' THEN 2 ELSE 3 END, olusturma DESC LIMIT 150`, pid, now() - 14 * 864e5).map(gorevSatir);

  O.gorevOlustur = b => {
    const p = O.projeGecerli(b.proje); if (!p) throw new Error('Proje bulunamadı');
    const baslik = short(b.baslik, 120); if (!baslik) throw new Error('Göreve bir başlık ver');
    let ajan = b.ajan || '';
    if (ajan && ajan !== 'main') {
      if (!O.ajan(ajan)) ajan = O.ajanKodla(p.id, ajan) || '';
      if (!ajan) throw new Error('Atanacak çalışan bulunamadı');
    }
    const dep = b.departman ? O.departmanBul(p.id, b.departman) : null;
    const id = uid('g');
    db.ekle('gorevler', {
      id, proje_id: p.id, ajan_id: ajan, departman_id: dep ? dep.id : '', baslik, aciklama: String(b.aciklama || ''),
      beklenen_cikti: String(b.beklenen_cikti || ''), durum: ajan || dep ? 'atandi' : 'havuz',
      oncelik: ONCELIK.includes(b.oncelik) ? b.oncelik : 'normal', son_tarih: String(b.son_tarih || ''),
      bagimliliklar: JSON.stringify((b.bagimliliklar || []).filter(x => O.gorev(x))), gerekli_araclar: String(b.gerekli_araclar || ''),
      onay_gerekli: b.onay_gerekli ? 1 : 0, akis_id: b.akis || '', adim: b.adim ?? null, tur: b.tur || 'gorev',
      kaynak: b.kaynak || 'elle', olusturma: now(), guncelleme: now(),
    });
    O.olay(p.id, ajan || 'main', 'gorev', '📌 Yeni görev: ' + baslik, { gorev: id });
    if (b.baslat) O.gorevCalistir(id);
    O.yayinla();
    return O.gorev(id);
  };

  O.gorevGuncelle = (id, b) => {
    const g = O.gorev(id); if (!g) throw new Error('Görev bulunamadı');
    const ch = { guncelleme: now() };
    for (const k of ['baslik', 'aciklama', 'beklenen_cikti', 'son_tarih', 'gerekli_araclar']) if (b[k] !== undefined) ch[k] = String(b[k]);
    if (b.oncelik && ONCELIK.includes(b.oncelik)) ch.oncelik = b.oncelik;
    if (b.onay_gerekli !== undefined) ch.onay_gerekli = b.onay_gerekli ? 1 : 0;
    if (b.ajan !== undefined) { ch.ajan_id = b.ajan; if (['havuz', 'atandi'].includes(g.durum)) ch.durum = b.ajan ? 'atandi' : 'havuz'; }
    if (b.departman !== undefined) ch.departman_id = b.departman;
    if (Array.isArray(b.bagimliliklar)) ch.bagimliliklar = JSON.stringify(b.bagimliliklar.filter(x => x !== id && O.gorev(x)));
    if (b.son_tarih !== undefined) ch.son_tarih_uyarisi = 0;
    db.guncelle('gorevler', id, ch); O.yayinla();
    return O.gorev(id);
  };

  O.gorevCalistir = (id, { not } = {}) => {
    const g = O.gorev(id); if (!g) throw new Error('Görev bulunamadı');
    if (g.durum === 'calisiyor') throw new Error('Görev zaten çalışıyor');
    if (g.tur === 'akis') throw new Error('Bu bir iş akışının ana görevi; adımları kendiliğinden çalışır.');
    const deps = g.bagimliliklar.map(O.gorev).filter(Boolean);
    if (deps.some(d => d.durum !== 'tamamlandi')) {
      db.guncelle('gorevler', id, { durum: 'bekliyor', guncelleme: now() });
      O.olay(g.proje_id, g.ajan_id || 'main', 'gorev', '⏳ Önceki görevlerin bitmesini bekliyor: ' + g.baslik, { gorev: id });
      O.yayinla(); return O.gorev(id);
    }
    const onceki = deps.map(d => `### ${d.baslik} (${(O.ajan(d.ajan_id) || {}).ad || 'Genel Yönetici'})\n${short(d.sonuc, 4000)}`).join('\n\n');
    let talimat = g.baslik + (g.aciklama ? '\n\n' + g.aciklama : '');
    if (g.beklenen_cikti) talimat += '\n\nBEKLENEN ÇIKTI: ' + g.beklenen_cikti;
    if (g.gerekli_araclar) talimat += '\nGEREKEN ARAÇLAR/KAYNAKLAR: ' + g.gerekli_araclar;
    if (not && g.sonuc) talimat += '\n\nÖNCEKİ SONUÇ:\n' + short(g.sonuc, 4000);
    const hedefler = !g.ajan_id && g.departman_id ? O.projeAjanlari(g.proje_id).filter(a => a.departman_id === g.departman_id && a.durum === 'aktif').map(a => a.kod) : [];
    const akis = g.akis_id ? db.bir('SELECT * FROM akislar WHERE id=?', g.akis_id) : null;
    db.guncelle('gorevler', id, { durum: 'calisiyor', guncelleme: now() });
    O.isOlustur({
      proje: g.proje_id, tur: g.tur === 'toplanti' ? 'toplanti' : g.tur === 'ozet' ? 'ozet' : 'gorev', ad: g.baslik, talimat,
      hedef: g.ajan_id && g.ajan_id !== 'main' ? g.ajan_id : '', hedefler, gorev: id, onceki, not, amac: akis ? akis.amac : '', kaynak: g.kaynak,
    });
    if (akis) db.guncelle('akislar', akis.id, { durum: 'calisiyor', mevcut_adim: g.adim ?? 0, guncelleme: now() });
    return O.gorev(id);
  };

  // Görev ancak gerçek bir çalıştırma sonucu dönünce tamamlanır
  O.gorevSonucu = (gid, c) => {
    const g = O.gorev(gid); if (!g || !c) return;
    const ch = { guncelleme: now() };
    if (c.durum === 'hazir') {
      ch.sonuc = c.sonuc;
      ch.durum = g.onay_gerekli ? 'inceleme' : 'tamamlandi';
      if (g.tur === 'ozet') { ch.durum = 'tamamlandi'; aksiyonlar(g, c.sonuc); }
      O.bildir(g.proje_id, ch.durum === 'inceleme' ? 'inceleme' : 'tamam', (ch.durum === 'inceleme' ? 'Onayını bekliyor: ' : 'Görev tamamlandı: ') + g.baslik, short(c.sonuc, 200), { proje: g.proje_id, gorev: gid });
    } else if (c.durum === 'hata') ch.durum = 'basarisiz';
    else if (c.durum === 'iptal') ch.durum = g.durum === 'iptal' ? 'iptal' : (g.ajan_id || g.departman_id ? 'atandi' : 'havuz');
    else if (c.durum === 'duraklatildi') ch.durum = 'bekliyor';
    else if (c.durum === 'sirada') return;
    db.guncelle('gorevler', gid, ch);
    if (g.akis_id) akisKontrol(g.akis_id);
    bagimliKontrol(g.proje_id);
    O.yayinla();
  };

  function bagimliKontrol(pid) {
    for (const g of db.hepsi("SELECT * FROM gorevler WHERE proje_id=? AND durum='bekliyor'", pid).map(gorevSatir)) {
      const deps = g.bagimliliklar.map(O.gorev).filter(Boolean);
      if (deps.every(d => d.durum === 'tamamlandi') && !db.bir("SELECT 1 FROM calistirmalar WHERE gorev_id=? AND durum IN ('sirada','calisiyor','duraklatildi')", g.id)) {
        db.guncelle('gorevler', g.id, { durum: 'atandi' });
        try { O.gorevCalistir(g.id); } catch (e) { console.error(e.message); }
      } else if (deps.some(d => ['basarisiz', 'iptal'].includes(d.durum))) {
        // bekler: önceki adım tekrar denenince devam eder
      }
    }
  }
  O.bagimliKontrol = bagimliKontrol;

  O.gorevOnayla = id => {
    const g = O.gorev(id); if (!g || g.durum !== 'inceleme') throw new Error('Onay bekleyen bir görev değil');
    db.guncelle('gorevler', id, { durum: 'tamamlandi', guncelleme: now() });
    O.olay(g.proje_id, 'main', 'gorev', '✅ Onaylandı: ' + g.baslik, { gorev: id });
    if (g.tur === 'akis' && g.akis_id) db.guncelle('akislar', g.akis_id, { durum: 'bitti', guncelleme: now() });
    else if (g.akis_id) akisKontrol(g.akis_id);
    bagimliKontrol(g.proje_id); O.yayinla();
  };
  O.gorevGeriGonder = (id, not) => {
    const g = O.gorev(id); if (!g || !['inceleme', 'tamamlandi', 'basarisiz'].includes(g.durum)) throw new Error('Bu görev geri gönderilemez');
    not = String(not || '').trim(); if (!not) throw new Error('Neyin düzeltileceğini yaz');
    O.olay(g.proje_id, 'main', 'gorev', '↩️ Düzeltmeye gönderildi: ' + g.baslik, { gorev: id, not });
    if (g.tur === 'akis') {
      const son = db.bir('SELECT id FROM gorevler WHERE akis_id=? AND tur != ? ORDER BY adim DESC LIMIT 1', g.akis_id, 'akis');
      db.guncelle('gorevler', id, { durum: 'calisiyor', guncelleme: now() });
      return O.gorevCalistir(son.id, { not });
    }
    return O.gorevCalistir(id, { not });
  };
  O.gorevIptal = id => {
    const g = O.gorev(id); if (!g) throw new Error('Görev bulunamadı');
    db.guncelle('gorevler', id, { durum: 'iptal', guncelleme: now() });
    for (const c of db.hepsi("SELECT id FROM calistirmalar WHERE gorev_id=? AND durum IN ('sirada','calisiyor','duraklatildi')", id)) { try { O.isIptal(c.id); } catch {} }
    if (g.tur === 'akis' || g.akis_id) {
      const akisId = g.akis_id;
      if (g.tur === 'akis') for (const s of db.hepsi("SELECT id FROM gorevler WHERE akis_id=? AND durum NOT IN ('tamamlandi','iptal') AND id != ?", akisId, id)) O.gorevIptal(s.id);
      db.guncelle('akislar', akisId, { durum: 'iptal', guncelleme: now() });
    }
    O.olay(g.proje_id, 'main', 'gorev', '⏹️ Görev iptal edildi: ' + g.baslik, { gorev: id });
    O.yayinla();
  };
  O.gorevGecmisi = id => ({
    gorev: O.gorev(id),
    isler: db.hepsi('SELECT * FROM calistirmalar WHERE gorev_id=? ORDER BY olusturma DESC', id).map(isSatir),
    onaylar: db.hepsi('SELECT o.* FROM onaylar o JOIN calistirmalar c ON c.id=o.calistirma_id WHERE c.gorev_id=? ORDER BY o.olusturma DESC', id),
    olaylar: db.hepsi("SELECT * FROM olaylar WHERE ek LIKE ? ORDER BY zaman DESC LIMIT 100", `%"gorev":"${id}"%`),
  });

  /* ================= İş akışları ve toplantılar ================= */
  O.akis = id => { const a = db.bir('SELECT * FROM akislar WHERE id=?', id); return a && { ...a, adimlar: json(a.adimlar, []) }; };
  O.akislar = pid => db.hepsi('SELECT * FROM akislar WHERE proje_id=? ORDER BY olusturma DESC LIMIT 20', pid).map(a => ({ ...a, adimlar: json(a.adimlar, []) }));

  // Çok ajanlı iş akışı: her adım bir görevdir ve bir öncekine bağlıdır (devir teslim); sonda insan onayı
  O.akisOlustur = b => {
    const p = O.projeGecerli(b.proje);
    const adimlar = (b.adimlar || []).filter(a => a && a.ajan && String(a.talimat || '').trim());
    if (!adimlar.length) throw new Error('En az bir adım ekle (ajan + ne yapacağı)');
    const ad = short(b.ad || adimlar[0].talimat, 80);
    const akisId = uid('a');
    const ana = O.gorevOlustur({ proje: p.id, baslik: ad, aciklama: b.amac || '', tur: 'akis', akis: akisId, onay_gerekli: true, oncelik: b.oncelik, son_tarih: b.son_tarih, kaynak: 'akis' });
    db.guncelle('gorevler', ana.id, { durum: 'calisiyor' });
    db.ekle('akislar', { id: akisId, proje_id: p.id, tur: 'akis', ad, amac: String(b.amac || ''), adimlar: JSON.stringify(adimlar), durum: 'calisiyor', mevcut_adim: 0, gorev_id: ana.id, olusturma: now(), guncelleme: now() });
    let onceki = null;
    adimlar.forEach((a, i) => {
      const g = O.gorevOlustur({
        proje: p.id, ajan: a.ajan, baslik: `${i + 1}. ${short(a.talimat, 90)}`, aciklama: `İş akışı: ${ad}\n${b.amac ? 'Amaç: ' + b.amac + '\n' : ''}\nBu adımda yapılacak: ${a.talimat}`,
        bagimliliklar: onceki ? [onceki] : [], akis: akisId, adim: i, onay_gerekli: !!a.onay, kaynak: 'akis',
        baslat: i > 0 || b.baslat !== false, // sonraki adımlar "önceki bitince başla" diye bekler
      });
      onceki = g.id;
    });
    O.olay(p.id, 'main', 'gorev', '🔗 İş akışı başladı: ' + ad, { gorev: ana.id });
    return O.akis(akisId);
  };

  O.toplantiBaslat = b => {
    const p = O.projeGecerli(b.proje);
    const kat = (b.katilimcilar || []).map(x => O.ajan(x) ? x : O.ajanKodla(p.id, x)).filter(Boolean);
    if (kat.length < 1) throw new Error('Toplantıya en az bir çalışan davet et');
    const amac = String(b.amac || '').trim(); if (!amac) throw new Error('Toplantının amacını yaz');
    const akisId = uid('t');
    const ad = '🤝 ' + short(amac, 70);
    db.ekle('akislar', { id: akisId, proje_id: p.id, tur: 'toplanti', ad, amac, adimlar: JSON.stringify(kat.map(a => ({ ajan: a }))), durum: 'calisiyor', mevcut_adim: 0, olusturma: now(), guncelleme: now() });
    let onceki = null; const ids = [];
    kat.forEach((a, i) => {
      const g = O.gorevOlustur({ proje: p.id, ajan: a, baslik: `Toplantı görüşü: ${short(amac, 70)}`, aciklama: `Toplantı amacı: ${amac}\nDiğer katılımcıların önceki görüşlerini dikkate alarak kendi uzmanlığınla bulgularını, önerilerini ve risklerini yaz.`, tur: 'toplanti', akis: akisId, adim: i, bagimliliklar: onceki ? [onceki] : [], kaynak: 'toplanti', baslat: i > 0 });
      onceki = g.id; ids.push(g.id);
    });
    O.gorevOlustur({ proje: p.id, ajan: 'main', baslik: 'Toplantı özeti ve aksiyonlar', aciklama: amac, tur: 'ozet', akis: akisId, adim: kat.length, bagimliliklar: ids, kaynak: 'toplanti', baslat: true });
    O.olay(p.id, 'main', 'gorev', '🤝 Toplantı başladı: ' + short(amac, 60));
    O.gorevCalistir(ids[0]);
    return O.akis(akisId);
  };

  function aksiyonlar(g, metin) {
    const m = /```json\s*([\s\S]*?)```/.exec(metin || '') || /(\[\s*\{[\s\S]*\}\s*\])/.exec(metin || '');
    let liste = []; try { liste = JSON.parse(m[1]); } catch {}
    const olan = [];
    for (const a of Array.isArray(liste) ? liste.slice(0, 15) : []) {
      try { const x = O.gorevOlustur({ proje: g.proje_id, ajan: a.ajan, baslik: a.baslik, aciklama: a.aciklama, oncelik: a.oncelik, kaynak: 'toplanti' }); olan.push(x.baslik); }
      catch { try { const x = O.gorevOlustur({ proje: g.proje_id, baslik: a.baslik, aciklama: a.aciklama, oncelik: a.oncelik, kaynak: 'toplanti' }); olan.push(x.baslik); } catch {} }
    }
    if (g.akis_id) db.guncelle('akislar', g.akis_id, { durum: 'bitti', sonuc: metin, guncelleme: now() });
    O.olay(g.proje_id, 'main', 'gorev', `📝 Toplantı bitti, ${olan.length} aksiyon görevi açıldı`);
  }

  function akisKontrol(akisId) {
    const a = O.akis(akisId); if (!a) return;
    if (a.durum === 'iptal' || a.durum === 'bitti') return;
    const adimlar = db.hepsi("SELECT * FROM gorevler WHERE akis_id=? AND tur != 'akis' ORDER BY adim", akisId);
    const ch = { guncelleme: now() };
    const ilkAcik = adimlar.findIndex(s => s.durum !== 'tamamlandi');
    ch.mevcut_adim = ilkAcik < 0 ? adimlar.length : ilkAcik;
    if (adimlar.some(s => s.durum === 'basarisiz')) ch.durum = 'durdu';
    else if (ilkAcik < 0) {
      if (a.tur === 'akis') {
        ch.durum = 'onay';
        const son = adimlar[adimlar.length - 1];
        db.guncelle('gorevler', a.gorev_id, { durum: 'inceleme', sonuc: son.sonuc, guncelleme: now() });
        O.bildir(a.proje_id, 'inceleme', 'İş akışı bitti, onayını bekliyor: ' + a.ad, short(son.sonuc, 200), { proje: a.proje_id, gorev: a.gorev_id });
      } else ch.durum = 'bitti';
    } else if (adimlar.some(s => s.durum === 'inceleme')) ch.durum = 'onay';
    else ch.durum = 'calisiyor';
    db.guncelle('akislar', akisId, ch);
  }
  O.aktifToplanti = pid => {
    const a = db.bir("SELECT * FROM akislar WHERE proje_id=? AND tur='toplanti' AND durum='calisiyor' ORDER BY olusturma DESC LIMIT 1", pid);
    return a && { ...a, adimlar: json(a.adimlar, []) };
  };

  // Son tarihi yaklaşan görevler için bildirim
  setInterval(() => {
    const yarin = now() + 864e5;
    for (const g of db.hepsi("SELECT * FROM gorevler WHERE son_tarih != '' AND son_tarih_uyarisi=0 AND durum NOT IN ('tamamlandi','iptal')")) {
      const t = new Date(g.son_tarih).getTime();
      if (t && t < yarin) {
        db.guncelle('gorevler', g.id, { son_tarih_uyarisi: 1 });
        O.bildir(g.proje_id, 'son_tarih', (t < now() ? 'Son tarihi geçti: ' : 'Son tarih yaklaşıyor: ') + g.baslik, 'Son tarih: ' + g.son_tarih, { proje: g.proje_id, gorev: g.id });
      }
    }
  }, 5 * 60e3);

  return O;
};
module.exports.GOREV_DURUM = GOREV_DURUM;
