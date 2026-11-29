#!/usr/bin/env node
// Claude Code her adımda bu dosyayı çalıştırır; olayı ofis sunucusuna iletir.
// - Normal oturumlarda: sadece bilgi verir, Claude Code'u asla yavaşlatmaz veya durdurmaz.
// - Ofisin başlattığı işlerde (AJAN_OFISI_IS): riskli araçtan önce ofisten izin bekler.
// Sunucu kapalıysa sessizce çıkar.
const http = require('http');
const port = Number(process.env.AJAN_OFISI_PORT || 3333);
const ofisIsi = process.env.AJAN_OFISI_IS || '';
let data = '';
process.stdin.on('data', c => (data += c));
process.stdin.on('end', async () => {
  let p = {};
  try { p = JSON.parse(data || '{}'); } catch {}
  if (ofisIsi) p.ofis_is = ofisIsi;
  const govde = JSON.stringify(p);
  // Bilgi olayı (en fazla 1 sn)
  const bilgi = gonder('/hook', govde, 900).catch(() => null);
  if (p.hook_event_name === 'PreToolUse') {
    // İzin sorusu: ofisin işi değilse sunucu hemen "serbest" der; ofisin işiyse sen karar verene kadar bekler
    const bekle = ofisIsi ? 15 * 60e3 : 1500;
    try {
      const k = JSON.parse(await gonder('/hook/onay', govde, bekle));
      if (k && k.karar === 'red') {
        process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: k.neden || 'Ofis bu işleme izin vermedi.' } }));
      }
      // Bağlı uygulama (MCP) araçları ofisin izin listesine joker ile yazılamıyor; ofis izin verdiyse burada açıkça izin ver
      else if (ofisIsi && k && k.karar === 'serbest' && /^mcp__/.test(p.tool_name || '')) {
        process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'allow', permissionDecisionReason: 'Ofis izin verdi.' } }));
      }
    } catch {
      // Ofisin işi ama sunucuya ulaşılamıyor: güvenli taraf, riskli adımı durdur
      if (ofisIsi && /^(Write|Edit|MultiEdit|NotebookEdit|Bash)$|^mcp__/.test(p.tool_name || '')) {
        process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: 'Ofis sunucusuna ulaşılamadı; onay alınamadığı için bu adım atlandı.' } }));
      }
    }
  }
  await bilgi;
  process.exit(0);
});

function gonder(yol, govde, sure) {
  return new Promise((ok, no) => {
    const req = http.request({ host: '127.0.0.1', port, path: yol, method: 'POST', timeout: sure,
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(govde) } }, res => {
      let b = ''; res.on('data', c => (b += c)); res.on('end', () => (res.statusCode === 200 ? ok(b) : no(new Error(String(res.statusCode)))));
    });
    req.on('error', no);
    req.on('timeout', () => { req.destroy(); no(new Error('zaman aşımı')); });
    req.end(govde);
  });
}
