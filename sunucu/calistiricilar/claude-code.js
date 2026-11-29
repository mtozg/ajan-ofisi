'use strict';
// Claude Code çalıştırıcısı: bilgisayardaki "claude" komutunu arka planda çalıştırır.
// Çıktıyı satır satır (stream-json) okur; böylece iş sürerken hangi ajanın hangi aracı
// kullandığı anında görülür. Her işe sabit bir oturum numarası verilir; iş duraklatılırsa
// veya sunucu kapanırsa aynı oturumdan devam edilebilir.
const { spawn, execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const { aracMetni, short } = require('../arac-metni');

const DELEGE = new Set(['Task', 'Agent']);

function oldur(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === 'win32') execFile('taskkill', ['/pid', String(child.pid), '/T', '/F'], () => {});
  else { try { child.kill('SIGTERM'); } catch {} setTimeout(() => { try { child.kill('SIGKILL'); } catch {} }, 4000); }
}

const LIMIT = require('../limit-durumu');
module.exports = {
  id: 'claude-code',
  ad: 'Claude Code (bu bilgisayarda)',
  // Bu çalıştırıcının gerçekten yapabildikleri
  yetenekler: { iptal: true, duraklat: true, devam: true, canliAkis: true, aracTakibi: true, kullanim: true },

  baslat(ctx) {
    const args = ['-p', '--output-format', 'stream-json', '--verbose', '--max-turns', String(ctx.maxTur || 60)];
    if (ctx.devamEt) args.push('--resume', ctx.oturumId); else args.push('--session-id', ctx.oturumId);
    if (ctx.izinli && ctx.izinli.length) args.push('--allowedTools', ctx.izinli.join(','));
    if (ctx.yasak && ctx.yasak.length) args.push('--disallowedTools', ctx.yasak.join(','));
    if (ctx.model) args.push('--model', ctx.model);
    let cwd = ctx.cwd && fs.existsSync(ctx.cwd) ? ctx.cwd : os.homedir();

    let child, iptalNedeni = null, satir = '', hataMetni = '', sonuc = null, zamanAsimi = false;
    const gorevAjan = new Map(); // Task aracı numarası -> alt ajan kodu
    const kayit = (...a) => { try { ctx.kayit(...a); } catch {} };

    const bitis = new Promise(coz => {
      const bitir = r => { clearTimeout(zaman); coz(r); };
      try {
        child = spawn(ctx.komut || 'claude', args, {
          cwd, shell: process.platform === 'win32', windowsHide: true,
          env: { ...process.env, ...(ctx.ortam || {}) },
        });
      } catch (e) { return coz({ durum: 'hata', hata: e.message, gecici: false }); }
      const zaman = setTimeout(() => { zamanAsimi = true; oldur(child); }, (ctx.zamanAsimiDk || 20) * 60e3);

      child.on('error', e => bitir({
        durum: 'hata', gecici: false,
        hata: e.code === 'ENOENT'
          ? 'Claude Code bulunamadı. Bu bilgisayarda "claude" komutu çalışıyor mu? Gerekirse ayarlar.json içindeki "claudeKomutu" alanına tam yolunu yaz.'
          : e.message,
      }));
      child.stderr.on('data', d => { hataMetni = (hataMetni + d).slice(-4000); });
      child.stdout.on('data', d => {
        satir += d;
        let i;
        while ((i = satir.indexOf('\n')) >= 0) { const s = satir.slice(0, i).trim(); satir = satir.slice(i + 1); if (s) isle(s); }
      });
      child.on('close', kod => {
        if (satir.trim()) isle(satir.trim());
        if (iptalNedeni) return bitir({ durum: iptalNedeni, oturumId: ctx.oturumId });
        if (zamanAsimi) return bitir({ durum: 'hata', gecici: false, hata: `${ctx.zamanAsimiDk} dakikada bitmediği için durduruldu (ayarlar.json → isZamanAsimiDk).` });
        if (sonuc) {
          const ok = !sonuc.is_error && sonuc.subtype === 'success';
          const metin = String(sonuc.result || '').trim();
          return bitir({
            durum: ok && metin ? 'tamam' : 'hata',
            sonuc: metin,
            hata: ok ? (metin ? '' : 'Claude boş bir sonuç döndürdü.')
              : sonuc.subtype === 'error_max_turns' ? `İş ${ctx.maxTur} adımda bitmedi (ayarlar.json → maxTur).` : (metin || sonuc.subtype || 'Claude hata döndürdü'),
            gecici: !ok && /overloaded|rate.?limit|529|timeout|ECONN/i.test(metin + hataMetni),
            maliyet: sonuc.total_cost_usd ?? null,
            kullanim: { girdi: (sonuc.usage?.input_tokens || 0) + (sonuc.usage?.cache_read_input_tokens || 0) + (sonuc.usage?.cache_creation_input_tokens || 0), cikti: sonuc.usage?.output_tokens || 0 },
            turSayisi: sonuc.num_turns ?? null,
            oturumId: sonuc.session_id || ctx.oturumId,
          });
        }
        // Sonuç gelmeden kapandı: büyük ihtimalle geçici bir sorun, aynı oturumdan devam denenebilir
        bitir({ durum: 'hata', gecici: true, hata: (hataMetni.trim() || `Claude Code beklenmedik şekilde kapandı (çıkış kodu ${kod}).`).slice(-1500) });
      });
      child.stdin.on('error', () => {});
      child.stdin.end(ctx.istem);
    });

    function isle(s) {
      let m; try { m = JSON.parse(s); } catch { return; }
      if (m.type === 'system' && m.subtype === 'init') { kayit('oturum', 'Claude Code başladı' + (m.model ? ' · ' + m.model : ''), { oturum: m.session_id }); return; }
      if (m.type === 'result') { sonuc = m; return; }
      if (m.type === 'rate_limit_event' && m.rate_limit_info) { const r = m.rate_limit_info; LIMIT.son[r.rateLimitType || 'genel'] = { ...r, zaman: Date.now() }; LIMIT.zaman = Date.now(); return; }
      const ajanKod = m.parent_tool_use_id ? gorevAjan.get(m.parent_tool_use_id) || '' : '';
      const icerik = m.message && Array.isArray(m.message.content) ? m.message.content : [];
      if (m.type === 'assistant') {
        for (const c of icerik) {
          if (c.type === 'tool_use') {
            if (DELEGE.has(c.name)) {
              const kod = (c.input && c.input.subagent_type) || 'general-purpose';
              gorevAjan.set(c.id, kod);
              kayit('dagitim', short(c.input && (c.input.description || c.input.prompt), 90), { ajan: kod, arac: c.name }, ajanKod);
            } else {
              kayit('arac', aracMetni(c.name, c.input), { arac: c.name, girdi: kisalt(c.input) }, ajanKod);
            }
          } else if (c.type === 'text' && c.text && c.text.trim()) {
            kayit('yanit', short(c.text, 300), {}, ajanKod);
          } else if (c.type === 'thinking') {
            kayit('dusunuyor', 'Düşünüyor…', {}, ajanKod);
          }
        }
      } else if (m.type === 'user') {
        for (const c of icerik) {
          if (c.type !== 'tool_result') continue;
          if (gorevAjan.has(c.tool_use_id)) kayit('teslim', 'İşi teslim etti', { ajan: gorevAjan.get(c.tool_use_id), hata: !!c.is_error }, gorevAjan.get(c.tool_use_id));
          else if (c.is_error) kayit('arac_hata', 'Araç hatası: ' + short(typeof c.content === 'string' ? c.content : JSON.stringify(c.content), 160), {}, ajanKod);
        }
      }
    }

    return {
      iptal(neden = 'iptal') { iptalNedeni = neden; oldur(child); },
      bitis,
    };
  },
};

function kisalt(o) {
  try { const s = JSON.stringify(o); return s.length > 600 ? s.slice(0, 600) + '…' : s; } catch { return ''; }
}
