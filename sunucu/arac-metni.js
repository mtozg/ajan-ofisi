'use strict';
const path = require('path');
const short = (s, n = 70) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const base = p => (p ? path.basename(String(p)) : '');

// Araç kullanımını insanın anlayacağı kısa Türkçe cümleye çevirir
function aracMetni(name, i = {}) {
  switch (name) {
    case 'Read': return '📄 Okuyor: ' + base(i.file_path);
    case 'Write': return '📝 Yazıyor: ' + base(i.file_path);
    case 'Edit': case 'MultiEdit': return '✏️ Düzenliyor: ' + base(i.file_path);
    case 'NotebookEdit': return '✏️ Not defterini düzenliyor: ' + base(i.notebook_path);
    case 'Bash': return '⌨️ Komut çalıştırıyor: ' + short(i.command, 50);
    case 'Grep': return '🔍 Dosyalarda arıyor: ' + short(i.pattern, 40);
    case 'Glob': return '🗂️ Dosya buluyor: ' + short(i.pattern, 40);
    case 'WebSearch': return '🔎 İnternette arıyor: ' + short(i.query, 50);
    case 'WebFetch': try { return '🌐 Sayfa açıyor: ' + new URL(i.url).host; } catch { return '🌐 Sayfa açıyor'; }
    case 'TodoWrite': return '✅ Yapılacaklar listesini güncelledi';
    case 'Task': case 'Agent': return '👉 İş verdi: ' + short(i.description || i.prompt, 50);
    default:
      if (name && name.startsWith('mcp__')) { const p = name.split('__'); return '🔌 ' + p[1] + ': ' + p.slice(2).join(' '); }
      return '🛠️ ' + name;
  }
}

// Araçların izin grupları (ofisteki izin ayarları bunlara göre çalışır)
const GRUPLAR = {
  okuma: { ad: 'Dosya okuma', araclar: ['Read', 'Glob', 'Grep', 'LS', 'NotebookRead'] },
  internet: { ad: 'İnternet', araclar: ['WebSearch', 'WebFetch'] },
  yazma: { ad: 'Dosya yazma/düzenleme', araclar: ['Write', 'Edit', 'MultiEdit', 'NotebookEdit'] },
  komut: { ad: 'Komut çalıştırma', araclar: ['Bash'] },
  baglanti: { ad: 'Bağlı uygulamalar (MCP)', araclar: [] },
};
const VARSAYILAN_IZIN = { okuma: 'izinli', internet: 'izinli', yazma: 'onayli', komut: 'onayli', baglanti: 'onayli' };
function grupOf(arac) {
  if (!arac) return null;
  if (arac.startsWith('mcp__')) return 'baglanti';
  for (const [g, v] of Object.entries(GRUPLAR)) if (v.araclar.includes(arac)) return g;
  return null; // TodoWrite, Task vb. her zaman serbest
}
// Dosya yolu içeren araç girdileri (proje dışına erişimi engellemek için)
function yollar(arac, i = {}) {
  const out = [];
  for (const k of ['file_path', 'notebook_path', 'path']) if (typeof i[k] === 'string' && i[k]) out.push(i[k]);
  return out;
}
module.exports = { aracMetni, short, base, GRUPLAR, VARSAYILAN_IZIN, grupOf, yollar };
