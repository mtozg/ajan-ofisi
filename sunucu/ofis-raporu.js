'use strict';
// Anlık ofis raporu: Claude çalıştırmaz, veritabanındaki gerçek kayıtlardan hazırlanır (ücretsiz).
const pad = n => String(n).padStart(2, '0');
const hm = t => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const dt = t => new Date(t).toLocaleString('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
const sure = ms => { const m = Math.round(ms / 60000); return m < 1 ? "1 dk'dan az" : m < 60 ? m + ' dk' : Math.floor(m / 60) + ' sa ' + (m % 60) + ' dk'; };
const c = s => String(s ?? '').replace(/\|/g, '/').replace(/\s+/g, ' ').trim();

function ofisRaporu({ baslik, proje, ajanlar, olaylar, gorevler, calistirmalar, onaylar, from, to }) {
  const ad = id => (ajanlar[id] && ajanlar[id].ad) || id;
  const liste = Object.values(ajanlar).filter(a => a.id !== 'main');
  const calisan = liste.filter(a => ['calisiyor', 'dusunuyor'].includes(a.durum));
  const inceleme = gorevler.filter(g => g.durum === 'inceleme');
  const biten = gorevler.filter(g => g.durum === 'tamamlandi' && g.guncelleme >= from);
  const basarisiz = calistirmalar.filter(x => x.durum === 'hata' && (x.bitis || 0) >= from);
  const verilen = olaylar.filter(e => e.tur === 'is'), teslim = olaylar.filter(e => e.tur === 'teslim');
  const yarin = Date.now() + 864e5;
  const yaklasan = gorevler.filter(g => g.son_tarih && !['tamamlandi', 'iptal'].includes(g.durum) && new Date(g.son_tarih).getTime() < yarin);
  const maliyet = calistirmalar.filter(x => (x.bitis || 0) >= from).reduce((s, x) => s + (x.maliyet || 0), 0);

  const L = ['# 📊 ' + baslik, `_${c(proje.ad)} · ${dt(from)} – ${dt(to)}_`, ''];
  L.push(`**Kısaca:** ${liste.length} ajan · ${calisan.length} çalışıyor · ${onaylar.length} onay bekliyor. Bu dönemde ${verilen.length} iş verildi, ${teslim.length} iş teslim edildi, ${biten.length} görev tamamlandı.` +
    (maliyet ? ` Tahmini maliyet: $${maliyet.toFixed(2)}.` : ''), '');
  L.push('## ⏳ Seni bekleyenler');
  if (onaylar.length || inceleme.length) {
    onaylar.forEach(o => L.push(`- 🛡️ **${c(ad(o.ajan_id) || 'Ajan')}** izin istiyor: ${c(o.ozet)}`));
    inceleme.forEach(g => L.push(`- 👀 **${c(g.baslik)}** onayını bekliyor`));
  } else L.push('- Bekleyen bir şey yok 👍');
  L.push('', '## 🔨 Şu an çalışanlar');
  if (calisan.length) calisan.forEach(a => L.push(`- **${c(a.ad)}** — ${c(a.is || a.sonHareket || 'Çalışıyor')}`));
  else L.push('- Şu an çalışan yok');
  L.push('', '## ✅ Tamamlanan görevler');
  if (biten.length) biten.slice(0, 15).forEach(g => L.push(`- **${c(g.baslik)}** — ${c(ad(g.ajan_id) || 'Ofis')} · ${hm(g.guncelleme)}`));
  else L.push('- Bu dönemde tamamlanan görev yok');
  if (basarisiz.length) {
    L.push('', '## ⚠️ Tamamlanamayan işler');
    basarisiz.slice(0, 10).forEach(x => L.push(`- **${c(x.ad)}** — ${c(String(x.hata || '').slice(0, 120))}`));
  }
  if (yaklasan.length) {
    L.push('', '## 📅 Son tarihi yaklaşan / geçen');
    yaklasan.forEach(g => L.push(`- **${c(g.baslik)}** — son tarih ${c(g.son_tarih)}`));
  }
  const ist = {};
  for (const e of olaylar) {
    if (!e.ajan_id) continue;
    const s = ist[e.ajan_id] = ist[e.ajan_id] || { is: 0, teslim: 0, hareket: 0 };
    if (e.tur === 'is') s.is++; else if (e.tur === 'teslim') s.teslim++; else s.hareket++;
  }
  const satir = Object.entries(ist).sort((a, b) => (b[1].is + b[1].hareket) - (a[1].is + a[1].hareket));
  if (satir.length) {
    L.push('', '## 👥 Ajan bazında', '', '| Ajan | Verilen iş | Teslim | Hareket |', '|---|---|---|---|');
    satir.forEach(([id, s]) => L.push(`| ${c(ad(id))} | ${s.is} | ${s.teslim} | ${s.hareket} |`));
  }
  const son = olaylar.slice(-10).reverse();
  L.push('', '## 🕒 Son hareketler');
  if (son.length) son.forEach(e => L.push(`- ${hm(e.zaman)} · **${c(ad(e.ajan_id))}** · ${c(e.metin)}`));
  else L.push('- Bu dönemde hareket yok');
  return L.join('\n');
}
module.exports = { ofisRaporu, sure };
