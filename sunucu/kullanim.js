'use strict';
// Kullanım durumu: Claude aboneliğinin 5 saatlik ve haftalık sınırından ne kadar kaldığı + ofisteki işlerin token ortalamaları.
// Yüzdeler, Claude Code'un /usage ekranında gösterdiği kaynaktan okunur (bilgisayardaki Claude girişiyle).
// Giriş bilgisi sadece bu sunucuda kullanılır; tarayıcıya, kayda ya da hiçbir yere gönderilmez.
const fs = require('fs');
const os = require('os');
const path = require('path');
const https = require('https');
const LIMIT = require('./limit-durumu');

module.exports = function (O) {
  const db = O.db;
  let onbellek = null, sonDeneme = 0, sonHata = '';

  function anahtar() {
    const dosya = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude'), '.credentials.json');
    try {
      const j = JSON.parse(fs.readFileSync(dosya, 'utf8'));
      const o = j.claudeAiOauth || {};
      if (!o.accessToken) return null;
      if (o.expiresAt && Number(o.expiresAt) < Date.now()) return null; // süresi dolmuş; Claude Code bir sonraki işte yeniler
      return o.accessToken;
    } catch { return null; }
  }

  function iste(token) {
    return new Promise((ok, no) => {
      const r = https.request({ host: 'api.anthropic.com', path: '/api/oauth/usage', method: 'GET', timeout: 10000,
        headers: { Authorization: 'Bearer ' + token, 'anthropic-beta': 'oauth-2025-04-20', 'User-Agent': 'ajan-ofisi', Accept: 'application/json' } }, res => {
        let v = ''; res.on('data', d => { v += d; if (v.length > 1e6) r.destroy(); });
        res.on('end', () => { if (res.statusCode !== 200) return no(new Error('HTTP ' + res.statusCode)); try { ok(JSON.parse(v)); } catch (e) { no(e); } });
      });
      r.on('timeout', () => r.destroy(new Error('zaman aşımı'))); r.on('error', no); r.end();
    });
  }

  const pencere = (w) => w && typeof w.utilization === 'number' ? { kullanilan: Math.round(w.utilization), sifirlanma: w.resets_at ? Date.parse(w.resets_at) : null } : null;

  async function sinirlar() {
    if (onbellek && Date.now() - onbellek.zaman < 3 * 60e3) return onbellek;
    if (Date.now() - sonDeneme < 60e3 && onbellek) return onbellek;
    sonDeneme = Date.now();
    const t = anahtar();
    if (t) {
      try {
        const j = await iste(t);
        onbellek = { zaman: Date.now(), kaynak: 'claude', bes: pencere(j.five_hour), hafta: pencere(j.seven_day), haftaOpus: pencere(j.seven_day_opus), haftaSonnet: pencere(j.seven_day_sonnet) };
        sonHata = '';
        return onbellek;
      } catch (e) { sonHata = e.message; }
    } else sonHata = 'Claude girişi bulunamadı';
    // Yedek: işlerin akışında gelen sınır bilgisi
    const s = LIMIT.son, oran = r => r && typeof r.utilization === 'number' ? { kullanilan: Math.round(r.utilization * (r.utilization <= 1 ? 100 : 1)), sifirlanma: r.resetsAt ? Number(r.resetsAt) * 1000 : null } : null;
    const bes = oran(s.five_hour), hafta = oran(s.seven_day);
    onbellek = (bes || hafta) ? { zaman: LIMIT.zaman, kaynak: 'is', bes, hafta } : { zaman: Date.now(), kaynak: null, hata: sonHata };
    return onbellek;
  }

  O.kullanimDurumu = async () => {
    const s = await sinirlar();
    const now = Date.now();
    const top = (bas) => db.bir("SELECT COUNT(*) AS n, COALESCE(SUM(COALESCE(girdi_token,0) + COALESCE(cikti_token,0)),0) AS t FROM calistirmalar WHERE COALESCE(bitis, olusturma) >= ?", bas);
    const bes = top(now - 5 * 3600e3), gun = top(now - 864e5), hafta = top(now - 7 * 864e5);
    const ortalama = hafta.n ? Math.round(hafta.t / hafta.n) : 0;
    // Kalan token tahmini: bu pencerede harcanan token ÷ kullanılan yüzde × kalan yüzde (sadece ofis işleri üzerinden, kaba tahmin)
    const tahmin = (w, harcanan) => w && w.kullanilan >= 3 && harcanan > 0 ? Math.round(harcanan / w.kullanilan * (100 - w.kullanilan)) : null;
    return {
      sinir: s,
      token: { besSaat: bes.t, besSaatIs: bes.n, gun: gun.t, gunIs: gun.n, hafta: hafta.t, haftaIs: hafta.n, isBasiOrtalama: ortalama },
      kalanTahmin: { besSaat: tahmin(s.bes, bes.t), hafta: tahmin(s.hafta, hafta.t) },
      kalanIsTahmin: { besSaat: ortalama && tahmin(s.bes, bes.t) ? Math.floor(tahmin(s.bes, bes.t) / ortalama) : null },
    };
  };
};
