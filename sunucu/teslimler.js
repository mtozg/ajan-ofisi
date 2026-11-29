'use strict';
// İşler ekranı için: GitHub'da ana dala henüz birleşmemiş dallar ve içlerindeki görseller.
// Hiç yapay zekâ kullanmaz (kota harcamaz); sadece git komutları. Ayrıca projenin durum dosyasını
// GitHub'daki ana daldan okur; yönetici her işte bunu görür, "bekleyen yok" diyemez.
const { execFile, execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const git = (cwd, args, buffer = false) => new Promise(res => {
  execFile('git', args, { cwd, timeout: 60000, windowsHide: true, maxBuffer: 64 * 1024 * 1024, encoding: buffer ? 'buffer' : 'utf8' },
    (e, out) => res({ ok: !e, out: buffer ? out : String(out || '').trim() }));
});
const GORSEL = /\.(png|jpe?g|webp|gif)$/i;
const TIP = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif' };
const NOT_SINIR = 1500;
const DURUM_DOSYALARI = ['docs/DURUM_DEVAM.md', 'docs/DURUM.md', 'DURUM.md', 'docs/ROADMAP.md'];

module.exports = function teslimlerKur(O) {
  const { CFG } = O;
  const onbellek = new Map(); // pid -> { zaman, ana, dallar, durumYol, durumMetin, github }

  async function anaDal(k) {
    const r = await git(k, ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD']);
    if (r.ok && r.out) return r.out;
    for (const d of ['origin/main', 'origin/master']) if ((await git(k, ['rev-parse', '--verify', '-q', d])).ok) return d;
    return null;
  }
  function githubAdresi(url) {
    const m = String(url || '').match(/github\.com[:/]([^/]+)\/(.+?)(\.git)?$/);
    return m ? `https://github.com/${m[1]}/${m[2]}` : '';
  }

  O.teslimleriYenile = async (pid, getir = false) => {
    const p = O.proje(pid);
    if (!p || !p.klasor || !fs.existsSync(path.join(p.klasor, '.git'))) { onbellek.set(pid, { zaman: Date.now(), git: false, dallar: [] }); return onbellek.get(pid); }
    const k = p.klasor;
    if (getir) await git(k, ['fetch', '--quiet', '--prune']);
    const ana = await anaDal(k);
    const sonuc = { zaman: Date.now(), git: true, ana, dallar: [], durumYol: '', durumMetin: '', github: githubAdresi((await git(k, ['remote', 'get-url', 'origin'])).out) };
    if (!ana) { onbellek.set(pid, sonuc); return sonuc; }
    for (const f of DURUM_DOSYALARI) {
      const r = await git(k, ['show', `${ana}:${f}`]);
      if (r.ok && r.out) { sonuc.durumYol = f; sonuc.durumMetin = r.out; break; }
    }
    const liste = await git(k, ['for-each-ref', 'refs/remotes/origin', '--no-merged', ana, '--sort=-committerdate', '--format=%(refname:short)%09%(committerdate:unix)%09%(subject)']);
    const satirlar = liste.ok ? liste.out.split('\n').filter(Boolean).slice(0, Number(CFG.teslimDalSayisi || 25)) : [];
    for (const s of satirlar) {
      const [dal, t, ...konu] = s.split('\t');
      if (!dal || dal === 'origin/HEAD' || dal === ana) continue;
      let fark = await git(k, ['diff', '--name-only', `${ana}...${dal}`]);
      if (!fark.ok) fark = await git(k, ['diff', '--name-only', '--diff-filter=AM', ana, dal]); // ortak geçmişi olmayan dal
      const dosyalar = fark.ok ? fark.out.split('\n').filter(Boolean) : [];
      // Önce son teslimin (son 3 değişiklik kaydı) görselleri, onlar içinde de önizleme/render olanlar
      const son = await git(k, ['log', '-3', '--name-only', '--format=', dal]);
      const sonDosyalar = new Set(son.ok ? son.out.split('\n').filter(Boolean) : []);
      // Her görselin dalda en son ne zaman değiştiği (en yeni önce)
      const gz = new Map();
      const lg = await git(k, ['log', '-n', '400', '--format=@%ct', '--name-only', `${ana}..${dal}`]);
      let tz = 0;
      for (const l of (lg.ok ? lg.out.split('\n') : [])) { if (l.startsWith('@')) tz = Number(l.slice(1)) * 1000; else if (l && GORSEL.test(l) && !gz.has(l)) gz.set(l, tz); }
      const gorseller = dosyalar.filter(f => GORSEL.test(f)).map(f => ({ yol: f, zaman: gz.get(f) || 0 }))
        .sort((a, b) => b.zaman - a.zaman || (sonDosyalar.has(b.yol) ? 1 : 0) - (sonDosyalar.has(a.yol) ? 1 : 0)).slice(0, Number(CFG.teslimGorselSayisi || 24));
      const ileri = await git(k, ['rev-list', '--count', `${ana}..${dal}`]);
      // Dalda durum dosyasına eklenen notlar (henüz birleşmemiş işin "ne yaptım" yazısı)
      let not = '';
      const durumDegisen = DURUM_DOSYALARI.filter(f => dosyalar.includes(f));
      if (durumDegisen.length) {
        const nf = await git(k, ['diff', '--unified=0', '--no-color', `${ana}...${dal}`, '--', ...durumDegisen]);
        if (nf.ok) not = nf.out.split('\n').filter(l => l.startsWith('+') && !l.startsWith('+++')).map(l => l.slice(1)).filter(l => l.trim()).join('\n');
      }
      if (!not) { // Durum dosyasına yazmadıysa teslim notunu (NOT.md, RAPOR.md…) al; en yenisini seç
        const notlar = dosyalar.filter(f => /(^|\/)(not|notlar|rapor|report|ozet)[^/]*\.md$/i.test(f)).sort((a, b) => (sonDosyalar.has(b) ? 1 : 0) - (sonDosyalar.has(a) ? 1 : 0));
        if (notlar.length) { const r = await git(k, ['show', `${dal}:${notlar[0]}`]); if (r.ok && r.out) not = `(${notlar[0]})\n` + r.out; }
      }
      if (not) {
        if (not.length > NOT_SINIR) not = not.slice(0, NOT_SINIR) + '\n…(devamı dalda)';
      }
      // Ana dalla çakışma var mı? (git 2.38+; dosyalara dokunmadan dener)
      const mt = await git(k, ['merge-tree', '--write-tree', '--no-messages', ana, dal]);
      const cakisma = !mt.ok && /^[0-9a-f]{40}/.test(mt.out || '') ? true : false;
      sonuc.dallar.push({ cakisma, not, dal, ad: dal.replace(/^origin\//, ''), zaman: Number(t) * 1000, konu: konu.join('\t'), dosyaSayisi: dosyalar.length, commit: Number(ileri.out) || 0, gorseller, gorselToplam: dosyalar.filter(f => GORSEL.test(f)).length });
    }
    onbellek.set(pid, sonuc);
    return sonuc;
  };

  O.teslimOnbellek = pid => onbellek.get(pid) || null;
  O.teslimler = async (pid, yenile) => {
    const c = onbellek.get(pid);
    const s = (!c || yenile || Date.now() - c.zaman > 5 * 60e3) ? await O.teslimleriYenile(pid, !!yenile) : c;
    return { ...s, durumMetin: undefined, durumVar: !!s.durumMetin };
  };

  // Yöneticiye giden özet (önbellekten; her iş başında senkron okunur)
  O.projeDurumOzeti = pid => {
    const c = onbellek.get(pid);
    if (!c || !c.git) return '';
    const L = [];
    if (c.durumMetin) L.push(`PROJENİN DURUM DOSYASI (${c.durumYol}, GitHub'daki ana daldan; kalıcı hafıza budur):`, c.durumMetin.slice(0, Number(CFG.durumDosyasiKarakter || 6000)) + (c.durumMetin.length > 6000 ? '\n…(devamı dosyada)' : ''), '');
    if (c.dallar.length) {
      const g = t => new Date(t).toLocaleDateString('tr-TR');
      L.push("GITHUB'DA ANA DALA BİRLEŞMEMİŞ DALLAR (Mehmet'in onayını / birleştirmesini bekleyebilir; en yeni üstte):",
        ...c.dallar.slice(0, 15).map(d => `- ${d.ad} · ${g(d.zaman)} · ${d.konu}${d.gorselToplam ? ` · ${d.gorselToplam} görsel` : ''}`),
        'Mehmet görselleri ofisteki alt menüde "📋 İşler" ekranında görür: birleştirilmeyi bekleyen dalların görselleri "Senden beklenen" kısmında, GitHub\'a gönderilmemiş PC görselleri en altta "🖼️ Bu PC\'de yeni oluşan görseller" bölümünde. Ona sadece "İşler ekranında" de; başka ekran adı uydurma.', '');
    }
    const notlu = c.dallar.filter(d => d.not).slice(0, 6);
    if (notlu.length) {
      L.push('BU DALLARDA YAZILMIŞ, HENÜZ ANA DALA GELMEMİŞ DURUM NOTLARI (bulutta ya da başka oturumda yapılan işler; en son ne olduğunu sorarsa bunları da söyle):');
      let toplam = 0;
      for (const d of notlu) { if (toplam > 5000) break; L.push(`[${d.ad}]`, d.not, ''); toplam += d.not.length; }
    }
    return L.join('\n');
  };

  O.teslimGorseli = async (pid, dal, yol) => {
    const c = onbellek.get(pid) || await O.teslimleriYenile(pid);
    const d = (c.dallar || []).find(x => x.dal === dal);
    if (!d || !GORSEL.test(yol) || yol.includes('..')) return null;
    const r = await git(O.proje(pid).klasor, ['show', `${dal}:${yol}`], true);
    return r.ok ? { veri: r.out, tip: TIP[path.extname(yol).toLowerCase()] || 'application/octet-stream' } : null;
  };

  // GitHub'daki hareketler (bulutta ya da PC'de yapılan, GitHub'a gönderilmiş her şey): dallardaki yeni kayıtlar ve ana dala birleşenler
  O.githubHareket = async (pid, bas) => {
    const p = O.proje(pid);
    if (!p || !p.klasor || !fs.existsSync(path.join(p.klasor, '.git'))) return { dallar: [], birlesen: [] };
    const k = p.klasor, ana = await anaDal(k);
    if (!ana) return { dallar: [], birlesen: [] };
    const sn = Math.floor(bas / 1000);
    const bir = await git(k, ['log', ana, '--first-parent', `--since=@${sn}`, '--format=%ct%x09%s%x09%b', '-n', '40']);
    const birlesen = (bir.ok ? bir.out.split('\n') : []).filter(Boolean).map(l => { const [t, konu, govde] = l.split('\t'); const m = /Merge pull request #(\d+) from [^/]+\/(.+)/.exec(konu || ''); return { zaman: Number(t) * 1000, pr: m ? Number(m[1]) : null, dal: m ? m[2] : '', konu: m ? (govde || m[2]) : konu }; });
    const ref = await git(k, ['for-each-ref', 'refs/remotes/origin', '--sort=-committerdate', '--format=%(refname:short)%09%(committerdate:unix)%09%(subject)']);
    const dallar = [];
    for (const l of (ref.ok ? ref.out.split('\n') : [])) {
      const [dal, t, ...konu] = l.split('\t');
      if (!dal || dal === ana || dal === 'origin' || dal === 'origin/HEAD' || Number(t) < sn) continue;
      const say = await git(k, ['rev-list', '--count', `--since=@${sn}`, `${ana}..${dal}`]);
      if (!(Number(say.out) > 0)) continue; // ana dala zaten birleşmiş
      dallar.push({ ad: dal.replace(/^origin\//, ''), zaman: Number(t) * 1000, son: konu.join('\t'), kayit: Number(say.out) || 0 });
      if (dallar.length >= 15) break;
    }
    return { dallar, birlesen };
  };

  // PC'de yeni üretilmiş ama GitHub'a gönderilmemiş görseller (örn. work/ klasöründeki önizlemeler)
  const ATLA = new Set(['.git', 'node_modules', '.venv', 'venv', '__pycache__', '.cache', 'dist', 'build', '.next']);
  const yerelOnbellek = new Map();
  O.yerelGorseller = pid => {
    const p = O.proje(pid);
    if (!p || !p.klasor || !fs.existsSync(p.klasor)) return { gorseller: [] };
    const c = yerelOnbellek.get(pid);
    if (c && Date.now() - c.zaman < 60e3) return c;
    const sinir = Date.now() - Number(CFG.yerelGorselGun || 3) * 864e5;
    const bulunan = []; let sayac = 0;
    // GitHub'dan gelip değişmemiş dosyalar sayılmaz (git pull dosya tarihini yeniler, "yeni" sanılmasın)
    let gitte = null;
    if (fs.existsSync(path.join(p.klasor, '.git'))) {
      try {
        const sec = { cwd: p.klasor, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, windowsHide: true, timeout: 30000 };
        const izli = execFileSync('git', ['ls-files', '-z'], sec).split('\0').filter(f => GORSEL.test(f));
        const degisen = new Set(execFileSync('git', ['diff', '--name-only', '-z', 'HEAD'], sec).split('\0'));
        gitte = new Set(izli.filter(f => !degisen.has(f)));
      } catch { gitte = null; }
    }
    const gez = (d, derin) => {
      if (derin > 10 || sayac > 40000) return;
      let girdiler; try { girdiler = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
      for (const g of girdiler) {
        sayac++;
        const tam = path.join(d, g.name);
        if (g.isDirectory()) { if (!ATLA.has(g.name)) gez(tam, derin + 1); }
        else if (g.isFile() && GORSEL.test(g.name)) {
          let st; try { st = fs.statSync(tam); } catch { continue; }
          const yol = path.relative(p.klasor, tam).split(path.sep).join('/');
          if (st.mtimeMs >= sinir && !(gitte && gitte.has(yol))) bulunan.push({ yol, zaman: st.mtimeMs, boyut: st.size });
        }
      }
    };
    gez(p.klasor, 0);
    bulunan.sort((a, b) => b.zaman - a.zaman);
    const sonuc = { zaman: Date.now(), gun: Number(CFG.yerelGorselGun || 3), gorseller: bulunan.slice(0, Number(CFG.yerelGorselSayisi || 60)) };
    yerelOnbellek.set(pid, sonuc);
    return sonuc;
  };
  O.yerelGorsel = (pid, yol) => {
    const p = O.proje(pid);
    if (!p || !p.klasor || !GORSEL.test(yol || '')) return null;
    const kok = path.resolve(p.klasor), tam = path.resolve(kok, yol);
    if (tam !== kok && !tam.startsWith(kok + path.sep)) return null;
    try { return { veri: fs.readFileSync(tam), tip: TIP[path.extname(tam).toLowerCase()] || 'application/octet-stream' }; } catch { return null; }
  };

  // Açılışta ve sonra düzenli olarak tazele (git fetch otomatik güncellemede yapılıyor)
  const hepsiniYenile = async () => { for (const p of O.projeler()) { try { await O.teslimleriYenile(p.id); } catch {} } };
  setTimeout(hepsiniYenile, 8000);
  setInterval(hepsiniYenile, 15 * 60 * 1000);
};
