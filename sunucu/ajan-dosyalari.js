'use strict';
// Ajanların asıl kaynağı Claude Code'un ajan dosyalarıdır (.claude/agents/*.md).
// Ofis bu dosyaları okur; ofisten eklenen/düzenlenen ajanı da aynı yere yazar.
// Böylece ofis kapalıyken de Claude Code aynı ajanlarla çalışmaya devam eder.
const fs = require('fs');
const path = require('path');
const os = require('os');

const GENEL_KLASOR = path.join(os.homedir(), '.claude', 'agents');
const klasorOf = projeKlasoru => (projeKlasoru ? path.join(projeKlasoru, '.claude', 'agents') : GENEL_KLASOR);

function coz(metin) {
  const m = /^---\s*\r?\n([\s\S]*?)\r?\n---\s*\r?\n?([\s\S]*)$/.exec(metin);
  if (!m) return { alanlar: {}, sira: [], govde: metin.trim() };
  const alanlar = {}, sira = [];
  let son = null;
  for (const satir of m[1].split(/\r?\n/)) {
    const k = /^([A-Za-z_][\w-]*):\s*(.*)$/.exec(satir);
    if (k) { son = k[1]; sira.push(son); alanlar[son] = k[2].trim().replace(/^["']|["']$/g, ''); }
    else if (son && /^\s+/.test(satir)) alanlar[son] += '\n' + satir; // çok satırlı değerleri koru
  }
  return { alanlar, sira, govde: m[2].trim() };
}

const tirnak = v => (/[:#\n"']|^\s|\s$/.test(v) ? JSON.stringify(v) : v);
function olustur({ alanlar, sira, govde }) {
  const anahtarlar = [...new Set([...(sira || []), ...Object.keys(alanlar)])].filter(k => alanlar[k] !== undefined && alanlar[k] !== '');
  const fm = anahtarlar.map(k => `${k}: ${String(alanlar[k]).includes('\n  ') ? alanlar[k] : tirnak(String(alanlar[k]))}`).join('\n');
  return `---\n${fm}\n---\n\n${(govde || '').trim()}\n`;
}

// Bir klasördeki ajan dosyalarını listeler
function tara(klasor) {
  let dosyalar = [];
  try { dosyalar = fs.readdirSync(klasor).filter(f => f.endsWith('.md')); } catch { return []; }
  const out = [];
  for (const f of dosyalar) {
    const dosya = path.join(klasor, f);
    let metin; try { metin = fs.readFileSync(dosya, 'utf8'); } catch { continue; }
    const { alanlar, govde } = coz(metin);
    out.push({
      kod: alanlar.name || f.replace(/\.md$/, ''),
      aciklama: (alanlar.description || '').replace(/\s+/g, ' ').trim(),
      model: alanlar.model || '',
      araclar: (alanlar.tools || '').replace(/\s+/g, ''),
      talimat: govde,
      dosya,
    });
  }
  return out;
}

function oku(dosya) {
  const { alanlar, govde } = coz(fs.readFileSync(dosya, 'utf8'));
  return { kod: alanlar.name, aciklama: alanlar.description || '', model: alanlar.model || '', araclar: alanlar.tools || '', talimat: govde };
}

const kodYap = s => String(s || '').toLocaleLowerCase('tr')
  .replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's').replace(/ı/g, 'i').replace(/ö/g, 'o').replace(/ç/g, 'c')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'ajan';

// Yeni ajan dosyası yazar (varsa üzerine yazmaz)
function yaz({ klasor, kod, aciklama, model, araclar, talimat }) {
  fs.mkdirSync(klasor, { recursive: true });
  const dosya = path.join(klasor, kod + '.md');
  if (fs.existsSync(dosya)) throw new Error(`"${kod}" adında bir ajan dosyası zaten var: ${dosya}`);
  const alanlar = { name: kod, description: aciklama || kod };
  if (araclar) alanlar.tools = araclar;
  if (model && model !== 'inherit') alanlar.model = model;
  fs.writeFileSync(dosya, olustur({ alanlar, sira: ['name', 'description', 'tools', 'model'], govde: talimat || '' }));
  return dosya;
}

// Mevcut dosyayı günceller; bilmediğimiz alanlara dokunmaz
function guncelle(dosya, { aciklama, model, araclar, talimat }) {
  const p = coz(fs.readFileSync(dosya, 'utf8'));
  fs.writeFileSync(dosya + '.yedek', fs.readFileSync(dosya));
  if (aciklama !== undefined) p.alanlar.description = aciklama;
  if (model !== undefined) { if (model && model !== 'inherit') p.alanlar.model = model; else delete p.alanlar.model; }
  if (araclar !== undefined) { if (araclar) p.alanlar.tools = araclar; else delete p.alanlar.tools; }
  if (talimat !== undefined) p.govde = talimat;
  fs.writeFileSync(dosya, olustur(p));
  try { fs.unlinkSync(dosya + '.yedek'); } catch {}
}

// Silme yerine taşıma: dosya kaybolmaz, veri/silinen-ajanlar klasörüne gider
function kaldir(dosya, cop) {
  fs.mkdirSync(cop, { recursive: true });
  const hedef = path.join(cop, Date.now() + '-' + path.basename(dosya));
  fs.renameSync(dosya, hedef);
  return hedef;
}

module.exports = { GENEL_KLASOR, klasorOf, tara, oku, yaz, guncelle, kaldir, kodYap, coz, olustur };
