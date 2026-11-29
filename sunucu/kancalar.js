'use strict';
// Claude Code kancaları: (1) bilgisayarda elle açılan oturumları ofise yansıtır,
// (2) ofisin başlattığı işlerde riskli araçlar için senden izin ister.
const os = require('os');
const path = require('path');
const { json } = require('./veritabani');
const { aracMetni, short, base, grupOf, yollar, GRUPLAR } = require('./arac-metni');

module.exports = function kancalarKur(O) {
  const { db, CFG, uid } = O;
  const now = () => Date.now();
  const bekleyen = new Map(); // onay no -> { coz, zamanlayici, pid, ajan, calistirma }

  /* ================= Onay (izin) sistemi ================= */
  O.bekleyenOnayVar = (pid, aid) => { for (const b of bekleyen.values()) if (b.pid === pid && b.ajan === aid) return true; return false; };
  O.bekleyenOnaylar = () => db.hepsi("SELECT * FROM onaylar WHERE durum='bekliyor' ORDER BY olusturma").map(o => ({ ...o, ayrinti: json(o.ayrinti, {}) }));

  const izinVer = () => ({ karar: 'serbest' });
  const reddet = neden => ({ karar: 'red', neden });

  // Kanca bu fonksiyonu araç çalışmadan ÖNCE çağırır ve cevabı bekler
  O.onayIste = p => new Promise(coz => {
    const isNo = p.ofis_is || O.oturumIs.get(p.session_id);
    const c = isNo && O.is(isNo);
    if (!c || c.durum !== 'calisiyor') return coz(izinVer()); // ofisin işi değil: Claude Code'un kendi izin sistemi geçerli
    const arac = p.tool_name;
    // Duraklatılmış çalışana iş verilemez (yönetici yanlışlıkla denerse)
    if (arac === 'Task' || arac === 'Agent') {
      const kod = (p.tool_input || {}).subagent_type;
      const hedef = kod && O.ajanKodla(c.proje_id, kod);
      const a = hedef && O.ajan(hedef);
      if (a && a.duraklatildi) return coz(reddet(`${a.ad} duraklatılmış; ona iş verilemez. İşi başka bir çalışana ver veya Mehmet'e bildir.`));
      // Projenin kendi çalışanları varken Claude'un hazır ajanlarına (general-purpose, Explore…) iş verilmez
      if (!p.agent_type && (!a || a.kapsam === 'yerlesik')) {
        const ekip = O.projeAjanlari(c.proje_id).filter(x => x.durum === 'aktif' && !x.duraklatildi && x.kapsam !== 'yerlesik');
        if (ekip.length) return coz(reddet(`"${kod || 'belirtilmemiş'}" bu projenin çalışanı değil. İşi şu çalışanlardan birine ver (subagent_type olarak kodu yaz): ${ekip.map(x => `${x.kod} (${x.ad})`).join(', ')}.`));
      }
    }
    const grup = grupOf(arac);
    if (!grup) return coz(izinVer());
    const pid = c.proje_id;
    const proje = O.proje(pid);
    const ajanId = p.agent_type ? O.ajanKodlaVeyaKaydet(pid, p.agent_type) : (c.hedef || 'main');
    const girdi = p.tool_input || {};

    // Proje izolasyonu: dosya yolları proje klasörü (ve izin verilen ek klasörler) dışına çıkamaz
    // Geçici klasör de serbest: 3D üretim aracı önizlemeleri oraya yazar (ör. pano.png)
    const gecici = [os.tmpdir(), process.env.TMPDIR, process.env.TEMP, process.env.TMP].filter(Boolean);
    const izinliKlasorler = [proje.klasor || CFG.calismaKlasoru, ...proje.ek_klasorler, path.join(os.homedir(), '.claude'), ...gecici].filter(Boolean);
    for (const y of yollar(arac, girdi)) {
      // Göreli yol, ajanın o an çalıştığı klasöre (ör. ayrı çalışma klasörü) göre çözülür
      const tam = path.isAbsolute(y) ? y : path.join(p.cwd || proje.klasor || CFG.calismaKlasoru, y);
      // Aynı projenin ayrı çalışma klasörleri (git worktree: ../<proje>-<iş>) de projenin parçası sayılır
      const kok = proje.klasor && path.resolve(proje.klasor), ust = kok && path.dirname(kok);
      const ciftKlasor = kok && path.dirname(path.resolve(tam)) !== ust && (() => { const r = path.relative(ust, path.resolve(tam)).split(path.sep)[0]; return r && !r.startsWith('..') && r.startsWith(path.basename(kok) + '-'); })();
      if (!ciftKlasor && !izinliKlasorler.some(k => O.yolIcinde(tam, k))) {
        kaydet(c, ajanId, arac, girdi, 'red', 'Proje klasörü dışında: ' + y);
        return coz(reddet(`Bu iş "${proje.ad}" projesine ait. Proje klasörü dışındaki dosyalara erişim izni yok: ${y}`));
      }
    }
    const izin = O.izinlerOf(pid, ajanId)[grup];
    if (izin === 'yasak') { kaydet(c, ajanId, arac, girdi, 'red', 'İzin ayarı: yasak'); return coz(reddet(`${GRUPLAR[grup].ad} bu çalışan için kapalı.`)); }
    if (izin !== 'onayli') return coz(izinVer());

    // Senin onayın gerekiyor: telefona/ekrana düşer, karar gelene kadar Claude bekler
    const id = uid('o');
    const ozet = aracMetni(arac, girdi);
    db.ekle('onaylar', { id, proje_id: pid, calistirma_id: c.id, ajan_id: ajanId, arac, ozet, ayrinti: JSON.stringify({ girdi: kisalt(girdi), grup }), durum: 'bekliyor', olusturma: now() });
    const ad = (O.ajan(ajanId) || {}).ad || CFG.yoneticiAdi;
    O.olay(pid, ajanId, 'bekleme', '🛡️ İzin istiyor: ' + ozet, { onay: id, calistirma: c.id });
    O.bildir(pid, 'onay', `${ad} izin istiyor`, ozet, { proje: pid, onay: id, ajan: ajanId });
    const sure = Math.min(14, Math.max(1, Number(CFG.onayZamanAsimiDk) || 10));
    const zamanlayici = setTimeout(() => karar(id, 'zaman_asimi'), sure * 60e3);
    bekleyen.set(id, { coz, zamanlayici, pid, ajan: ajanId, calistirma: c.id });
    O.yayinla();
  });

  function karar(id, durum, notu = '', hep = false) {
    const o = db.bir('SELECT * FROM onaylar WHERE id=?', id);
    if (!o || o.durum !== 'bekliyor') throw new Error('Bu izin isteği artık geçerli değil');
    db.guncelle('onaylar', id, { durum, notu: String(notu || ''), karar_zamani: now() });
    const b = bekleyen.get(id); bekleyen.delete(id);
    if (b) clearTimeout(b.zamanlayici);
    const grup = json(o.ayrinti, {}).grup;
    if (hep && durum === 'izin' && grup) {
      if (o.ajan_id && o.ajan_id !== 'main' && O.atama(o.ajan_id, o.proje_id)) O.izinGuncelle(o.ajan_id, o.proje_id, { [grup]: 'izinli' });
      else O.projeGuncelle(o.proje_id, { izinler: { [grup]: 'izinli' } });
    }
    const metin = { izin: '✅ İzin verildi: ', red: '🚫 Reddedildi: ', zaman_asimi: '⌛ Cevap gelmedi, reddedildi: ', kapandi: '⏹️ İş bittiği için kapandı: ' }[durum] + o.ozet;
    O.olay(o.proje_id, o.ajan_id, 'bekleme', metin, { onay: id });
    if (b) b.coz(durum === 'izin' ? izinVer() : reddet(durum === 'red' ? 'Kullanıcı bu işlemi reddetti.' + (notu ? ' Not: ' + notu : '') : 'Kullanıcı zamanında onay vermedi; bu adımı atla veya başka yoldan ilerle.'));
    O.yayinla();
  }
  O.onayKarar = (id, k, notu, hep) => karar(id, k === 'izin' ? 'izin' : 'red', notu, hep);
  O.onaylariKapat = calistirmaId => { for (const [id, b] of bekleyen) if (b.calistirma === calistirmaId) { try { karar(id, 'kapandi'); } catch {} } };
  // Sunucu kapanınca açık kalan istekler geçersizdir
  db.yap("UPDATE onaylar SET durum='kapandi', karar_zamani=? WHERE durum='bekliyor'", now());

  function kaydet(c, ajanId, arac, girdi, durum, notu) {
    db.ekle('onaylar', { id: uid('o'), proje_id: c.proje_id, calistirma_id: c.id, ajan_id: ajanId, arac, ozet: aracMetni(arac, girdi), ayrinti: JSON.stringify({ girdi: kisalt(girdi) }), durum, notu, olusturma: now(), karar_zamani: now() });
    O.olay(c.proje_id, ajanId, 'bekleme', '🚫 Engellendi: ' + aracMetni(arac, girdi) + ' (' + notu + ')', { calistirma: c.id });
  }

  /* ================= Elle açılan Claude Code oturumları ================= */
  const DELEGE = new Set(['Task', 'Agent']);
  function kim(pid, p) {
    if (p.agent_type) return O.ajanKodlaVeyaKaydet(pid, p.agent_type);
    const calisan = O.projeAjanlari(pid).filter(a => ['calisiyor', 'dusunuyor'].includes(O.canliAl(pid, a.id).durum));
    return calisan.length === 1 ? calisan[0].id : 'main';
  }
  O.kancaIsle = p => {
    if (O.oturumIs.has(p.session_id) || p.ofis_is) return; // ofisin kendi işi: canlı akıştan zaten izleniyor
    const ev = p.hook_event_name;
    const proje = O.projeBul(p.cwd); if (!proje) return;
    const pid = proje.id;
    const ana = O.canliAl(pid, 'main');
    switch (ev) {
      case 'SessionStart': O.olay(pid, 'main', 'oturum', 'Oturum açıldı' + (p.cwd ? ' — ' + base(p.cwd) : '')); break;
      case 'UserPromptSubmit':
        O.durumYaz(pid, 'main', 'dusunuyor', short(p.prompt, 90));
        O.olay(pid, 'main', 'talimat', '💬 Yeni talimat: ' + short(p.prompt, 60)); break;
      case 'PreToolUse': {
        if (DELEGE.has(p.tool_name)) {
          const i = p.tool_input || {};
          const id = O.ajanKodlaVeyaKaydet(pid, i.subagent_type || 'general-purpose');
          const is = short(i.description || i.prompt, 90);
          O.durumYaz(pid, id, 'calisiyor', is);
          O.olay(pid, id, 'is', '📥 Yeni iş: ' + short(is, 60), { task: is });
          O.olay(pid, 'main', 'dagitim', `👉 ${(O.ajan(id) || {}).ad || id} ajanına iş verdi`);
          O.durumYaz(pid, 'main', 'calisiyor');
        } else {
          const id = kim(pid, p);
          O.durumYaz(pid, id, 'calisiyor');
          O.olay(pid, id, 'arac', aracMetni(p.tool_name, p.tool_input));
        }
        break;
      }
      case 'PostToolUse':
        if (DELEGE.has(p.tool_name)) {
          const id = O.ajanKodlaVeyaKaydet(pid, (p.tool_input || {}).subagent_type || 'general-purpose');
          O.durumYaz(pid, id, 'bitti');
          O.olay(pid, id, 'teslim', '📦 İşi teslim etti', { task: O.canliAl(pid, id).is });
        } else if (ana.durum === 'bekliyor') O.durumYaz(pid, 'main', 'calisiyor');
        break;
      case 'Notification':
        O.durumYaz(pid, 'main', 'bekliyor');
        O.olay(pid, 'main', 'bekleme', '⏳ ' + short(p.message || 'Senden onay bekliyor', 70));
        O.bildir(pid, 'uyari', 'Claude Code seni bekliyor', short(p.message || '', 120), { proje: pid, ajan: 'main' });
        break;
      case 'SubagentStop':
        if (p.agent_type) { const id = O.ajanKodlaVeyaKaydet(pid, p.agent_type); if (O.canliAl(pid, id).durum === 'calisiyor') { O.durumYaz(pid, id, 'bitti'); O.olay(pid, id, 'teslim', '📦 İşi bitirdi'); } }
        break;
      case 'Stop':
        for (const a of O.projeAjanlari(pid)) if (['calisiyor', 'dusunuyor'].includes(O.canliAl(pid, a.id).durum)) O.durumYaz(pid, a.id, 'bitti');
        if (!O.calisanSayisi()) { O.durumYaz(pid, 'main', 'bitti'); O.olay(pid, 'main', 'bitti', '✔️ İş bitti, sıra sende'); }
        break;
    }
    O.yayinla();
  };

  return O;
};

function kisalt(o) { try { const s = JSON.stringify(o); return s.length > 1500 ? JSON.parse(JSON.stringify(o, (k, v) => typeof v === 'string' && v.length > 400 ? v.slice(0, 400) + '…' : v)) : o; } catch { return {}; } }
