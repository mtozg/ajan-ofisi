#!/usr/bin/env node
'use strict';
// Ajan Ofisi sunucusu. Ek paket gerektirmez (Node.js 22.13+).
{ const [a, b] = process.versions.node.split('.').map(Number);
  if (a < 22 || (a === 22 && b < 13)) { console.error(`\n❌ Node.js ${process.versions.node} eski. En az 22.13 gerekli: https://nodejs.org (LTS)\n`); process.exit(1); } }
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

const ROOT = __dirname;
const CFG_FILE = path.join(ROOT, 'ayarlar.json');
const readJSON = f => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const CFG = Object.assign({
  port: 3333, kullaniciAdi: 'Mehmet', yoneticiAdi: 'Genel Yönetici', varsayilanOda: 'Genel Ofis',
  calismaKlasoru: os.homedir(), claudeKomutu: 'claude', yoneticiModeli: '',
  maxTur: 60, isZamanAsimiDk: 30, ayniAndaIs: 2, yenidenDeneme: 1, otomatikDevam: true, onayZamanAsimiDk: 10,
  telefondanErisim: false, erisimAnahtari: '', ntfyKonu: '', disAdres: '',
}, readJSON(CFG_FILE) || {});
const PORT = Number(process.env.AJAN_OFISI_PORT || CFG.port);
CFG.port = PORT;
// Telefondan erişim açıksa ve anahtar yoksa güçlü bir anahtar üret ve kaydet
if (CFG.telefondanErisim && String(CFG.erisimAnahtari || '').length < 12) {
  CFG.erisimAnahtari = crypto.randomBytes(12).toString('base64url');
  const dosya = readJSON(CFG_FILE) || {}; dosya.erisimAnahtari = CFG.erisimAnahtari; dosya.telefondanErisim = true;
  fs.writeFileSync(CFG_FILE, JSON.stringify(dosya, null, 2));
}

const O = require('./sunucu/ofis')({ ROOT, CFG });
require('./sunucu/isler')(O);
require('./sunucu/kancalar')(O);
require('./sunucu/zamanlayici')(O);
require('./sunucu/goruntu')(O);
require('./sunucu/tasima')(O);
require('./sunucu/guncelle')(O);
require('./sunucu/teslimler')(O);
require('./sunucu/marka')(O);
require('./sunucu/kullanim')(O);
O.ajanlariTara();
O.kurtar();
setInterval(() => { O.ajanlariTara(); O.yayinla(); }, 5000); // ajan dosyası eklenip silinirse ofis kendiliğinden güncellenir

/* ===================== HTTP ===================== */
const istemciler = new Set(); // { res, proje }
O.dinleyiciler.add(() => {
  const onbellek = new Map();
  for (const k of istemciler) {
    const pid = k.proje || '';
    if (!onbellek.has(pid)) onbellek.set(pid, 'data: ' + JSON.stringify(O.goruntu(pid)) + '\n\n');
    k.res.write(onbellek.get(pid));
  }
});

const govdeOku = (req, limit = 2e6) => new Promise((ok, no) => {
  let b = '';
  req.on('data', c => { b += c; if (b.length > limit) { no(new Error('Çok büyük')); req.destroy(); } });
  req.on('end', () => { try { ok(b ? JSON.parse(b) : {}); } catch (e) { no(new Error('Geçersiz istek')); } });
});
const gonder = (res, kod, o) => { res.writeHead(kod, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(o)); };
const yerel = req => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress);
const cerez = req => Object.fromEntries(String(req.headers.cookie || '').split(';').map(x => x.trim().split('=')).filter(x => x[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));
const esit = (a, b) => { a = Buffer.from(String(a || '')); b = Buffer.from(String(b || '')); return a.length === b.length && crypto.timingSafeEqual(a, b); };

const TUR = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };
function statik(res, p) {
  if (p === '/' || p === '/index.html') p = '/index.html';
  const izin = /^\/(index\.html|manifest\.webmanifest|ikon-\d+m?\.png|js\/[\w.-]+\.js|vendor\/[\w.-]+\.js)$/.test(p);
  const dosya = path.join(ROOT, 'public', p);
  if (!izin || !fs.existsSync(dosya)) return false;
  res.writeHead(200, { 'Content-Type': (TUR[path.extname(p)] || 'application/octet-stream') + '; charset=utf-8', 'Cache-Control': p.startsWith('/vendor/') ? 'max-age=86400' : 'no-cache' });
  fs.createReadStream(dosya).pipe(res);
  return true;
}

// Rotalar: [yöntem, desen, işleyici(eşleşme, gövde, url)]
const R = [];
const rota = (m, d, f) => R.push([m, d, f]);
const sayfa = (b, u) => b.proje || u.searchParams.get('proje');

rota('GET', /^\/api\/durum$/, (m, b, u) => O.goruntu(u.searchParams.get('proje')));
// Projeler ve departmanlar
rota('POST', /^\/api\/proje$/, (m, b) => O.projeOlustur(b));
rota('POST', /^\/api\/proje\/([\w-]+)$/, (m, b) => O.projeGuncelle(m[1], b));
rota('POST', /^\/api\/proje\/([\w-]+)\/varsayilan$/, m => { if (!O.proje(m[1])) throw new Error('Proje yok'); O.db.ayar('varsayilanProje', m[1]); O.yayinla(); return { ok: true }; });
rota('POST', /^\/api\/departman$/, (m, b) => O.departmanEkle(b.proje, b.ad, b.aciklama));
rota('POST', /^\/api\/departman\/([\w-]+)$/, (m, b) => O.departmanGuncelle(m[1], b));
rota('DELETE', /^\/api\/departman\/([\w-]+)$/, m => (O.departmanSil(m[1]), { ok: true }));
// Çalışanlar
rota('POST', /^\/api\/ajan$/, (m, b) => O.ajanEkle(b));
rota('GET', /^\/api\/ajan\/([^/]+)$/, (m, b, u) => O.ajanProfili(decodeURIComponent(m[1]), u.searchParams.get('proje')));
rota('POST', /^\/api\/ajan\/([^/]+)$/, (m, b) => O.ajanGuncelle(decodeURIComponent(m[1]), b));
rota('POST', /^\/api\/ajan\/([^/]+)\/durum$/, (m, b) => (O.ajanDurumu(decodeURIComponent(m[1]), b.durum), { ok: true }));
rota('POST', /^\/api\/ajan\/([^/]+)\/duraklat$/, (m, b) => (O.ajanDuraklat(decodeURIComponent(m[1]), !!b.duraklat), { ok: true }));
rota('POST', /^\/api\/ajan\/([^/]+)\/sil$/, (m, b) => O.ajanSil(decodeURIComponent(m[1]), b.onay));
rota('POST', /^\/api\/ajan\/([^/]+)\/ata$/, (m, b) => O.ata(decodeURIComponent(m[1]), b.proje, { departman: b.departman, masa: b.masa, izinler: b.izinler }));
rota('POST', /^\/api\/ajan\/([^/]+)\/cikar$/, (m, b) => (O.projedenCikar(decodeURIComponent(m[1]), b.proje), { ok: true }));
rota('POST', /^\/api\/ajan\/([^/]+)\/izin$/, (m, b) => (O.izinGuncelle(decodeURIComponent(m[1]), b.proje, b.izinler || {}), { ok: true }));
rota('POST', /^\/api\/masa$/, (m, b) => (O.masaAta(b.proje, b.ajan, b.departman, b.masa), { ok: true }));
// İşler (çalıştırmalar)
rota('POST', /^\/api\/is$/, (m, b) => O.isOlustur({ ...b, kaynak: 'elle' }));
rota('GET', /^\/api\/is\/([\w-]+)$/, (m, b, u) => { const c = O.is(m[1]); if (!c) throw new Error('İş bulunamadı'); return { ...c, kayitlar: O.isKayitlari(m[1], Number(u.searchParams.get('sonra') || 0)), onaylar: O.db.hepsi('SELECT * FROM onaylar WHERE calistirma_id=? ORDER BY olusturma', m[1]) }; });
rota('POST', /^\/api\/is\/([\w-]+)\/iptal$/, m => (O.isIptal(m[1]), { ok: true }));
rota('POST', /^\/api\/is\/([\w-]+)\/duraklat$/, m => (O.isDuraklat(m[1]), { ok: true }));
rota('POST', /^\/api\/is\/([\w-]+)\/devam$/, m => (O.isDevam(m[1]), { ok: true }));
rota('POST', /^\/api\/is\/([\w-]+)\/tekrar$/, m => O.isTekrar(m[1]));
rota('POST', /^\/api\/is\/([\w-]+)\/uygula$/, m => ({ sonuc: O.planUygula(m[1]) }));
// Görevler, akışlar, toplantılar, komutlar
rota('POST', /^\/api\/gorev$/, (m, b) => O.gorevOlustur(b));
rota('GET', /^\/api\/gorev\/([\w-]+)$/, m => O.gorevGecmisi(m[1]));
rota('POST', /^\/api\/gorev\/([\w-]+)$/, (m, b) => O.gorevGuncelle(m[1], b));
rota('POST', /^\/api\/gorev\/([\w-]+)\/calistir$/, m => O.gorevCalistir(m[1]));
rota('POST', /^\/api\/gorev\/([\w-]+)\/onayla$/, m => (O.gorevOnayla(m[1]), { ok: true }));
rota('POST', /^\/api\/gorev\/([\w-]+)\/geri$/, (m, b) => O.gorevGeriGonder(m[1], b.not));
rota('POST', /^\/api\/gorev\/([\w-]+)\/iptal$/, m => (O.gorevIptal(m[1]), { ok: true }));
rota('POST', /^\/api\/akis$/, (m, b) => O.akisOlustur(b));
rota('POST', /^\/api\/toplanti$/, (m, b) => O.toplantiBaslat(b));
rota('POST', /^\/api\/komut$/, (m, b) => O.komut(b));
// Onaylar ve bildirimler
rota('POST', /^\/api\/is\/([\w-]+)\/beklenen-kapat$/, m => (O.beklenenKapat(m[1]), { ok: true }));
rota('GET', /^\/api\/kullanim$/, () => O.kullanimDurumu());
rota('POST', /^\/api\/proje\/([\w-]+)\/marka$/, (m, b) => O.markaKaydet(m[1], b));
rota('GET', /^\/api\/proje\/([\w-]+)\/ozet$/, (m, b, u) => O.ozet(m[1], u.searchParams.get('saat')));
rota('GET', /^\/api\/proje\/([\w-]+)\/yerel-gorseller$/, m => O.yerelGorseller(m[1]));
rota('GET', /^\/api\/proje\/([\w-]+)\/teslimler$/, (m, b, u) => O.teslimler(m[1], u.searchParams.get('yenile') === '1'));
rota('POST', /^\/api\/onay\/([\w-]+)$/, (m, b) => (O.onayKarar(m[1], b.karar, b.not, !!b.hep), { ok: true }));
rota('POST', /^\/api\/bildirim\/([\w-]+)\/oku$/, m => (O.bildirimOku(m[1]), { ok: true }));
// Zamanlamalar
rota('POST', /^\/api\/zamanlama$/, (m, b) => O.zamanlamaEkle(b));
rota('POST', /^\/api\/zamanlama\/([\w-]+)$/, (m, b) => O.zamanlamaGuncelle(m[1], b));
rota('DELETE', /^\/api\/zamanlama\/([\w-]+)$/, m => (O.zamanlamaSil(m[1]), { ok: true }));
rota('POST', /^\/api\/zamanlama\/([\w-]+)\/calistir$/, m => O.zamanlamaCalistir(m[1]));

function adresler() {
  const out = [];
  for (const [ad, list] of Object.entries(os.networkInterfaces())) for (const i of list || [])
    if (i.family === 'IPv4' && !i.internal) out.push({ ad, url: `http://${i.address}:${PORT}/?anahtar=${CFG.erisimAnahtari}`, tailscale: /^100\./.test(i.address) || /tailscale/i.test(ad) });
  return out;
}

const sunucu = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://localhost');
  const p = u.pathname;
  try {
    // Claude Code kancaları sadece bu bilgisayardan kabul edilir
    if (p === '/hook' || p === '/hook/onay') {
      if (req.method !== 'POST' || !yerel(req)) { res.writeHead(403); return res.end(); }
      const b = await govdeOku(req, 5e6);
      if (p === '/hook') { res.end('ok'); return O.kancaIsle(b); }
      const k = await O.onayIste(b);
      return gonder(res, 200, k);
    }
    // Telefondan/ağdan gelen her istek erişim anahtarı ister (adres çubuğu → çerez)
    if (!yerel(req)) {
      if (!CFG.telefondanErisim) { res.writeHead(403); return res.end('Telefondan erisim kapali'); }
      const q = u.searchParams.get('anahtar');
      if (q && esit(q, CFG.erisimAnahtari)) {
        res.writeHead(302, { 'Set-Cookie': `ofis_anahtar=${encodeURIComponent(q)}; Path=/; Max-Age=31536000; HttpOnly; SameSite=Lax`, Location: '/' });
        return res.end();
      }
      if (!esit(cerez(req).ofis_anahtar || req.headers['x-anahtar'], CFG.erisimAnahtari)) {
        res.writeHead(401, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end('<meta name=viewport content="width=device-width"><body style="font-family:sans-serif;padding:24px"><h2>🔒 Ajan Ofisi</h2><p>Bu adresi açmak için bilgisayarındaki ofis ekranında <b>☰ → 📱 Telefona bağla</b> bölümündeki QR kodu okut.</p>');
      }
    }
    // Ana ekrana eklenen uygulama kendi çerez kutusuyla açılır (özellikle iPhone); anahtarı başlangıç adresine koy
    if (p === '/manifest.webmanifest' && !yerel(req)) {
      const m = readJSON(path.join(ROOT, 'public', 'manifest.webmanifest')) || {};
      m.start_url = './?anahtar=' + encodeURIComponent(CFG.erisimAnahtari);
      res.writeHead(200, { 'Content-Type': 'application/manifest+json; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify(m));
    }
    if (p === '/events') {
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
      const k = { res, proje: u.searchParams.get('proje') || '' };
      res.write('data: ' + JSON.stringify(O.goruntu(k.proje)) + '\n\n');
      istemciler.add(k);
      const ping = setInterval(() => res.write(': ping\n\n'), 20000);
      req.on('close', () => { clearInterval(ping); istemciler.delete(k); });
      return;
    }
    if (p === '/api/erisim') {
      if (!yerel(req)) return gonder(res, 403, { hata: 'Sadece bu bilgisayardan' });
      return gonder(res, 200, { acik: !!CFG.telefondanErisim, adresler: CFG.telefondanErisim ? adresler() : [], ntfy: !!CFG.ntfyKonu });
    }
    { const g = req.method === 'GET' && /^\/api\/proje\/([\w-]+)\/yerel-gorsel$/.exec(p);
      if (g) {
        const r = O.yerelGorsel(g[1], u.searchParams.get('yol') || '');
        if (!r) { res.writeHead(404); return res.end(); }
        res.writeHead(200, { 'Content-Type': r.tip, 'Cache-Control': 'private, max-age=60' });
        return res.end(r.veri);
      } }
    { const g = req.method === 'GET' && /^\/api\/proje\/([\w-]+)\/logo$/.exec(p);
      if (g) {
        const r = O.markaLogo(g[1]);
        if (!r) { res.writeHead(404); return res.end(); }
        res.writeHead(200, { 'Content-Type': r.tip, 'Cache-Control': 'private, max-age=300', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'" });
        return res.end(r.veri);
      } }
    { const g = req.method === 'GET' && /^\/api\/proje\/([\w-]+)\/gorsel$/.exec(p);
      if (g) {
        const r = await O.teslimGorseli(g[1], u.searchParams.get('dal') || '', u.searchParams.get('yol') || '');
        if (!r) { res.writeHead(404); return res.end(); }
        res.writeHead(200, { 'Content-Type': r.tip, 'Cache-Control': 'private, max-age=600' });
        return res.end(r.veri);
      } }
    for (const [m, d, f] of R) {
      const e = req.method === m && d.exec(p);
      if (!e) continue;
      const b = m === 'GET' ? {} : await govdeOku(req);
      return gonder(res, 200, (await f(e, b, u)) ?? { ok: true });
    }
    if (req.method === 'GET' && statik(res, p)) return;
    res.writeHead(404); res.end('Bulunamadı');
  } catch (e) {
    if (!res.headersSent) gonder(res, 400, { hata: e.message });
  }
});
sunucu.requestTimeout = 0; // onay beklerken bağlantı açık kalmalı
sunucu.listen(PORT, CFG.telefondanErisim ? '0.0.0.0' : '127.0.0.1', () => {
  const g = O.goruntu();
  console.log(`\n🏢 Ajan Ofisi açık:  http://localhost:${PORT}`);
  console.log(`   ${g.genel.toplamProje} proje, ${g.genel.toplamAjan} çalışan hazır.`);
  if (CFG.telefondanErisim) {
    const a = adresler();
    if (a.length) {
      console.log('\n📱 Telefondan açmak için bu QR kodu telefonun kamerasıyla okut (aynı Wi-Fi):');
      qrYaz(a.find(x => !x.tailscale) || a[0]);
      for (const x of a) console.log(`   ${x.tailscale ? 'Tailscale (dışarıdan)' : 'Ev/ofis ağı'}: ${x.url}`);
    }
  } else console.log('   Telefondan erişim kapalı. Açmak için: ayarlar.json → "telefondanErisim": true');
  console.log('');
}).on('error', e => {
  if (e.code === 'EADDRINUSE') console.error(`\n❌ ${PORT} portu kullanımda. Ofis zaten açık olabilir: http://localhost:${PORT}\n`);
  else console.error(e);
  process.exit(1);
});

function qrYaz(x) {
  try {
    const qr = require('./public/vendor/qrcode.js')(0, 'L'); qr.addData(x.url); qr.make();
    const n = qr.getModuleCount(), k = (r, c) => r >= 0 && c >= 0 && r < n && c < n && qr.isDark(r, c);
    for (let r = -1; r < n + 1; r += 2) {
      let s = '   ';
      for (let c = -1; c < n + 1; c++) { const a = k(r, c), b = k(r + 1, c); s += a && b ? ' ' : a ? '▄' : b ? '▀' : '█'; }
      console.log(s);
    }
  } catch {}
}
process.on('SIGINT', () => { console.log('\n👋 Ofis kapandı.'); process.exit(0); });
