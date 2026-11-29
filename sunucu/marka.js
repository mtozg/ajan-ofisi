'use strict';
// Proje markası: ofiste duvardaki tabela (logo + isim) ve hafif proje rengi.
// Logo önce elle yüklenen, yoksa proje klasöründen kendiliğinden bulunur (manifest, index.html, bilinen dosya adları).
const fs = require('fs');
const path = require('path');

const TIP = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const ADAYLAR = ['icon-512.png', 'app_512.png', 'logo.svg', 'logo.png', 'logo.webp', 'apple-touch-icon.png', 'icon-192.png', 'app_192.png', 'favicon.svg', 'favicon.png'];
const KOK = ['', 'public', 'assets', 'assets/img', 'static', 'src/assets', 'img', 'images'];

module.exports = function (O) {
  const db = O.db;
  const onbellek = new Map(); // pid -> { zaman, yol }

  const icinde = (kok, y) => { const r = path.relative(kok, y); return r && !r.startsWith('..') && !path.isAbsolute(r); };
  const varMi = y => { try { return fs.statSync(y).isFile(); } catch { return false; } };
  const sec = (kok, ic) => {
    const y = path.resolve(kok, String(ic || '').replace(/^\//, '').split(/[?#]/)[0]);
    return icinde(kok, y) && TIP[path.extname(y).toLowerCase()] && varMi(y) ? y : null;
  };

  function logoBul(k) {
    // 1) manifest: en büyük simge
    for (const d of ['', 'public']) for (const ad of ['manifest.webmanifest', 'manifest.json', 'site.webmanifest']) {
      const m = path.join(k, d, ad); if (!varMi(m)) continue;
      try {
        const j = JSON.parse(fs.readFileSync(m, 'utf8'));
        const ic = (j.icons || []).slice().sort((a, b) => (parseInt(b.sizes) || 0) - (parseInt(a.sizes) || 0));
        for (const i of ic) { const y = sec(path.join(k, d), i.src) || sec(k, i.src); if (y) return y; }
      } catch {}
    }
    // 2) index.html içindeki apple-touch-icon / icon
    for (const d of ['', 'public']) {
      const h = path.join(k, d, 'index.html'); if (!varMi(h)) continue;
      const s = fs.readFileSync(h, 'utf8');
      for (const rel of ['apple-touch-icon', 'icon']) {
        const re = new RegExp(`<link[^>]+rel=["'][^"']*${rel}[^"']*["'][^>]*>`, 'gi');
        for (const t of s.match(re) || []) { const hr = /href=["']([^"']+)["']/i.exec(t); const y = hr && (sec(k, hr[1]) || sec(path.join(k, 'public'), hr[1])); if (y) return y; }
      }
    }
    // 3) bilinen dosya adları
    for (const d of KOK) for (const ad of ADAYLAR) { const y = path.join(k, d, ad); if (varMi(y)) return y; }
    return null;
  }

  const ayar = pid => db.ayar('marka:' + pid) || {};

  O.marka = pid => {
    const a = ayar(pid), p = O.proje(pid);
    let yol = null;
    if (!a.logo && p && p.klasor) {
      const o = onbellek.get(pid);
      if (o && Date.now() - o.zaman < 10 * 60e3 && o.klasor === p.klasor) yol = o.yol;
      else { yol = logoBul(p.klasor); onbellek.set(pid, { zaman: Date.now(), yol, klasor: p.klasor }); }
    }
    return { renk: a.renk || '', logo: !!(a.logo || yol), kendi: !!a.logo, surum: a.surum || 0, yol };
  };

  O.markaLogo = pid => {
    const a = ayar(pid);
    if (a.logo) { const m = /^data:([\w/+.-]+);base64,(.+)$/.exec(a.logo); if (m) return { tip: m[1], veri: Buffer.from(m[2], 'base64') }; }
    const y = O.marka(pid).yol;
    return y ? { tip: TIP[path.extname(y).toLowerCase()], veri: fs.readFileSync(y) } : null;
  };

  O.markaKaydet = (pid, b) => {
    if (!O.proje(pid)) throw new Error('Proje bulunamadı');
    const a = ayar(pid);
    if (b.renk !== undefined) { const r = String(b.renk || ''); if (r && !/^#[0-9a-f]{6}$/i.test(r)) throw new Error('Renk geçersiz'); a.renk = r; }
    if (b.logo !== undefined) {
      const l = String(b.logo || '');
      if (l && !/^data:image\/(png|jpeg|webp|svg\+xml);base64,/.test(l)) throw new Error('Logo PNG, JPG, WEBP ya da SVG olmalı');
      if (l.length > 1.4e6) throw new Error('Logo çok büyük (en fazla ~1 MB)');
      a.logo = l;
    }
    a.surum = Date.now();
    db.ayar('marka:' + pid, a);
    onbellek.delete(pid);
    O.yayinla();
    const { yol, ...m } = O.marka(pid);
    return m;
  };
};
