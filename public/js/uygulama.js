// Arayüz: paneller, komut çubuğu, onaylar. Telefon öncelikli.
// Gerçek işi sunucu yapar; burası sadece gösterir ve istek gönderir.
import { sahneKur, DURUM } from './sahne.js';

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const DENEME = !!window.DENEME;
let V = null, proje = '', secim = null, yigin = [], kaynak = null, isZamanlayici = null;
try { proje = localStorage.getItem('ofisProje') || ''; } catch {}

/* ================= yardımcılar ================= */
const saat = t => t ? new Date(t).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' }) : '';
const tarih = t => {
  if (!t) return '';
  const d = new Date(t), bugun = new Date().toDateString() === d.toDateString();
  return bugun ? saat(t) : d.toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' }) + ' ' + saat(t);
};
const once = t => {
  t = typeof t === 'number' ? t : Date.parse(t);
  if (!t || isNaN(t)) return '';
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 45) return 'az önce'; if (s < 3600) return Math.round(s / 60) + ' dk önce';
  if (s < 86400) return Math.round(s / 3600) + ' sa önce'; return Math.round(s / 86400) + ' gün önce';
};
const para = n => '$' + (Number(n) || 0).toFixed(n >= 10 ? 0 : 2);
const sayi = n => (Number(n) || 0).toLocaleString('tr-TR');
const tok = n => { n = Number(n) || 0; return n >= 1e6 ? (n / 1e6).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + ' mn' : n >= 1e3 ? Math.round(n / 1e3) + ' bin' : String(n); };
const nokta = s => `<span class="nokta" style="background:${(DURUM[s] || DURUM.bos).c}"></span>`;
const durumYazi = s => (DURUM[s] || DURUM.bos).t;
const ajanAd = id => id === 'main' ? (V && V.yonetici) || 'Genel Yönetici' : ((V && (V.ajanlar.find(a => a.id === id) || V.tumAjanlar.find(a => a.id === id))) || {}).ad || id || '—';
const dep = id => V && V.proje.departmanlar.find(d => d.id === id);
const GOREV_DURUM = { havuz: 'Atanmadı', atandi: 'Atandı', bekliyor: 'Sırada', calisiyor: 'Çalışıyor', inceleme: 'Onayını bekliyor', tamamlandi: 'Tamamlandı', basarisiz: 'Başarısız', iptal: 'İptal' };
const GOREV_RENK = { havuz: '#94a3b8', atandi: '#64748b', bekliyor: '#a78bfa', calisiyor: '#22c55e', inceleme: '#f59e0b', tamamlandi: '#3b82f6', basarisiz: '#ef4444', iptal: '#cbd5e1' };
const IS_DURUM = { sirada: 'Sırada', calisiyor: 'Çalışıyor', duraklatildi: 'Duraklatıldı', hazir: 'Bitti', hata: 'Hata', iptal: 'İptal edildi' };
const IS_RENK = { sirada: '#a78bfa', calisiyor: '#22c55e', duraklatildi: '#475569', hazir: '#3b82f6', hata: '#ef4444', iptal: '#94a3b8' };
const ONCELIK = { dusuk: 'Düşük', normal: 'Normal', yuksek: 'Yüksek', acil: 'Acil' };
const IZIN = { izinli: 'Serbest', onayli: 'Onayımla', yasak: 'Kapalı' };
const rozet = (t, c) => `<span class="rozet" style="--r:${c}">${esc(t)}</span>`;

function toast(m, hata) {
  const t = document.createElement('div'); t.className = 'toast' + (hata ? ' hata' : ''); t.textContent = m;
  $('#toastlar').appendChild(t); setTimeout(() => t.classList.add('git'), 2600); setTimeout(() => t.remove(), 3100);
}
async function api(yol, govde, yontem) {
  const yaz = govde !== undefined || yontem === 'DELETE';
  if (DENEME) {
    if (yaz) { toast('Deneme modunda değişiklik yapılamaz. Gerçek ofisi bilgisayarında aç.', true); throw new Error('deneme'); }
    return window.DENEME_API ? window.DENEME_API(yol) : {};
  }
  const r = await fetch(yol, { method: yontem || (yaz ? 'POST' : 'GET'), headers: yaz ? { 'Content-Type': 'application/json' } : {}, body: govde !== undefined ? JSON.stringify(govde) : undefined });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) { kilit(); throw new Error('Erişim anahtarı gerekli'); }
  if (!r.ok) { toast(j.hata || 'Bir hata oldu', true); throw new Error(j.hata || r.status); }
  return j;
}
const pj = yol => yol + (yol.includes('?') ? '&' : '?') + 'proje=' + encodeURIComponent(V ? V.proje.id : proje);
function formVeri(f) {
  const o = {};
  for (const el of f.elements) {
    if (!el.name) continue;
    if (el.type === 'checkbox') { if (el.dataset.liste) { (o[el.name] = o[el.name] || []); if (el.checked) o[el.name].push(el.value); } else o[el.name] = el.checked; }
    else if (el.type === 'radio') { if (el.checked) o[el.name] = el.value; }
    else o[el.name] = el.value;
  }
  return o;
}
function kilit() {
  document.body.innerHTML = `<div class="kilit"><h1>🔒 Erişim anahtarı gerekli</h1><p>Bu ofis şifreli. Bilgisayarındaki ofis ekranında <b>Menü → Telefona bağla</b> kısmındaki QR kodu telefonunla okut.</p></div>`;
}

/* ================= sahne ================= */
const sahne = sahneKur({
  secim: s => sec(s),
  dokunuldu: () => document.body.classList.remove('menu-acik'),
});
function sec(s, odakla) {
  secim = s;
  if (!s) { sahneGuncelle(); return; }
  if (s.tur === 'ajan') ac('ajan', s.id, true);
  else if (s.tur === 'oda') ac('oda', s.oda, true);
  else if (s.tur === 'masa') ac('masa', s, true);
  else if (s.tur === 'toplanti') ac('toplanti', null, true);
  if (odakla !== false) sahne.odakla(s);
  sahneGuncelle();
}
document.addEventListener('markaRengi', e => { const d = $('#projeDugme'); if (d) d.style.setProperty('--proje', e.detail || 'transparent'); });
function sahneGuncelle() { if (V) sahne.guncelle(V, secim); }

/* ================= veri akışı ================= */
function baglan() {
  if (DENEME) { V = window.DENEME_VERI(proje); ciz(); return; }
  if (kaynak) kaynak.close();
  kaynak = new EventSource('/events?proje=' + encodeURIComponent(proje));
  kaynak.onmessage = e => {
    const v = JSON.parse(e.data);
    if (v.hata) return;
    V = v;
    if (V.proje.id !== proje) { proje = V.proje.id; try { localStorage.setItem('ofisProje', proje); } catch {} }
    $('#baglanti').hidden = true;
    ciz();
  };
  kaynak.onerror = () => {
    $('#baglanti').hidden = false;
    fetch('/api/durum').then(r => { if (r.status === 401) kilit(); }).catch(() => {});
  };
}
function projeDegis(id) {
  if (id === proje) return;
  proje = id; try { localStorage.setItem('ofisProje', id); } catch {}
  secim = null; yigin = []; paneliKapat();
  if (DENEME) { V = window.DENEME_VERI(id); ciz(); } else baglan();
}

function ciz() {
  sahneGuncelle();
  // üst çubuk
  $('#projeAd').textContent = V.proje.ad;
  { const m = V.proje.marka || {}, lg = $('#projeDugme .logo'), k = m.logo ? `/api/proje/${encodeURIComponent(V.proje.id)}/logo?v=${m.surum || 0}` : '';
    if (lg.dataset.k !== k) { lg.dataset.k = k; lg.innerHTML = k ? `<img src="${k}" alt="" onerror="this.parentNode.textContent='🏢'">` : '🏢'; } }
  $('#projeKat').textContent = V.proje.kategori || (V.proje.durum !== 'aktif' ? (V.proje.durum === 'beklemede' ? 'Beklemede' : 'Arşivde') : '');
  const ok = V.okunmamis; $('#zilSay').textContent = ok > 9 ? '9+' : ok; $('#zilSay').hidden = !ok;
  const on = V.onaylar.length;
  $('#onayHap').hidden = !on; $('#onayHap b').textContent = on;
  $('#onayHap').classList.toggle('baska', on && !V.onaylar.some(o => o.proje_id === V.proje.id));
  $('#navOnaySay').textContent = on; $('#navOnaySay').hidden = !on; // İşler düğmesindeki sayı
  const cal = V.ajanlar.filter(a => ['calisiyor', 'dusunuyor'].includes(a.durum)).length;
  $('#ozetSatir').innerHTML = `${cal ? `<span class="canli"></span>${cal} çalışıyor` : 'Herkes müsait'} · ${V.ajanlar.length - 1} çalışan`;
  baglamCipi();
  // açık panel canlıysa yenile (yazı yazılıyorsa dokunma)
  const ust = yigin[yigin.length - 1];
  if (ust && PANEL[ust.ad] && PANEL[ust.ad].canli !== false) {
    const aktif = document.activeElement;
    if (!(aktif && $('#panel').contains(aktif) && /INPUT|TEXTAREA|SELECT/.test(aktif.tagName))) panelCiz(false);
  }
}

/* ================= panel yığını ================= */
function ac(ad, arg, yerine) {
  if (yerine) yigin = [];
  yigin.push({ ad, arg, sekme: null, veri: null });
  document.body.classList.add('panel-acik');
  document.body.classList.remove('menu-acik');
  panelCiz(true);
}
function geri() { yigin.pop(); if (!yigin.length) return paneliKapat(); panelCiz(true); }
function paneliKapat() {
  yigin = []; document.body.classList.remove('panel-acik', 'panel-buyuk');
  clearInterval(isZamanlayici);
  if (secim) { secim = null; sahneGuncelle(); }
  navSec(null);
}
async function panelCiz(yeni) {
  const ust = yigin[yigin.length - 1]; if (!ust || !V) return;
  const P = PANEL[ust.ad];
  if (yeni && P.yukle) { ust.veri = null; P.yukle(ust).then(v => { ust.veri = v; if (yigin[yigin.length - 1] === ust) panelCiz(false); }).catch(() => {}); }
  let h;
  try { h = P.ciz(ust); } catch (e) { console.error(e); h = { baslik: 'Hata', govde: `<p class="bos">${esc(e.message)}</p>` }; }
  if (!h) return geri();
  const el = $('#panel');
  const kaydir = yeni ? 0 : $('#panelGovde').scrollTop;
  el.querySelector('#panelBaslik').innerHTML = h.baslik;
  el.querySelector('#panelAlt').innerHTML = h.alt || '';
  el.querySelector('#panelGeri').hidden = yigin.length < 2;
  el.querySelector('#panelSekmeler').innerHTML = h.sekmeler ? h.sekmeler.map(([k, t]) => `<button data-sekme="${k}" class="${(ust.sekme || h.sekmeler[0][0]) === k ? 'sec' : ''}">${t}</button>`).join('') : '';
  el.querySelector('#panelSekmeler').hidden = !h.sekmeler;
  $('#panelGovde').innerHTML = h.govde;
  $('#panelAlt2').innerHTML = h.eylem || '';
  $('#panelAlt2').hidden = !h.eylem;
  $('#panelGovde').scrollTop = kaydir;
  navSec(P.nav || null);
}
function navSec(k) { for (const b of document.querySelectorAll('[data-nav]')) b.classList.toggle('sec', b.dataset.nav === k || (!k && b.dataset.nav === 'ofis')); }

/* ================= ortak parçalar ================= */
const bos = m => `<p class="bos">${m}</p>`;
const kart = (ic, ek = '') => `<div class="kart" ${ek}>${ic}</div>`;
const satir = (sol, sag = '', ek = '') => `<div class="satir" ${ek}><div class="sol">${sol}</div>${sag ? `<div class="sag">${sag}</div>` : ''}</div>`;
const sec_ = (ad, ops, deger, ek = '') => `<select name="${ad}" ${ek}>${ops.map(([v, t]) => `<option value="${esc(v)}" ${String(v) === String(deger ?? '') ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
const alan = (etiket, ic, ipucu) => `<label class="alan"><span>${etiket}</span>${ic}${ipucu ? `<small>${ipucu}</small>` : ''}</label>`;
const ajanSecenek = (bosYazi = 'Seç…', yoneticiDahil) => [['', bosYazi], ...V.ajanlar.filter(a => yoneticiDahil || a.id !== 'main').map(a => [a.id, a.ad + (a.rol ? ' · ' + a.rol : '')])];
const akisSatiri = e => `<div class="akis"><span class="zaman">${saat(e.t)}</span><span><b>${esc(e.ad || ajanAd(e.ajan))}</b> ${esc(e.metin)}</span></div>`;
function isSatiri(c) {
  return satir(`<b>${esc(c.ad)}</b><small>${esc(TUR_ADI[c.tur] || c.tur)} · ${tarih(c.olusturma)}${(c.girdi_token || c.cikti_token) ? ' · ' + tok((c.girdi_token || 0) + (c.cikti_token || 0)) + ' token' : ''}</small>`, rozet(c.plan && c.durum === 'hazir' && !c.uygulandi ? 'Plan hazır' : IS_DURUM[c.durum] || c.durum, c.plan && !c.uygulandi && c.durum === 'hazir' ? '#f59e0b' : IS_RENK[c.durum]), `data-ac="is" data-id="${c.id}"`);
}
const TUR_ADI = { ofis: 'Hızlı rapor', rapor: 'Rapor', gorev: 'İş', toplanti: 'Toplantı', ozet: 'Toplantı özeti', plan: 'Komut' };
function gorevSatiri(g) {
  const kim = g.ajan_id ? ajanAd(g.ajan_id) : g.departman_id ? (dep(g.departman_id) || {}).ad + ' (departman)' : 'Atanmadı';
  const gec = g.son_tarih && g.son_tarih < new Date().toISOString().slice(0, 10) && !['tamamlandi', 'iptal'].includes(g.durum);
  return satir(`<b>${esc(g.baslik)}</b><small>${esc(kim)}${g.oncelik !== 'normal' ? ' · ' + ONCELIK[g.oncelik] : ''}${g.son_tarih ? ` · <span class="${gec ? 'kirmizi' : ''}">son: ${esc(g.son_tarih)}</span>` : ''}</small>`, rozet(GOREV_DURUM[g.durum], GOREV_RENK[g.durum]), `data-ac="gorev" data-id="${g.id}"`);
}
function onayKarti(o) {
  return kart(`<div class="onay-bas">⚠️ <b>${esc(o.ajanAd)}</b> izin istiyor <small>${once(o.olusturma)}${o.proje_id !== V.proje.id ? ' · ' + esc(o.projeAd) : ''}</small></div>
    <div class="onay-ozet">${esc(o.ozet)}</div>${o.ayrinti ? `<details><summary>Ayrıntı</summary><pre>${esc(o.ayrinti)}</pre></details>` : ''}
    <div class="dugmeler"><button class="b yesil" data-onay="${o.id}" data-karar="izin">İzin ver</button><button class="b kirmizi" data-onay="${o.id}" data-karar="red">Reddet</button><button class="b" data-onay="${o.id}" data-karar="izin" data-hep="1" title="Bu projede bu tür işlemleri bir daha sormadan yapsın">Hep izin ver</button></div>`, 'class="kart onay"');
}
function izinTablosu(izinler, ad = 'iz') {
  return `<div class="izinler">${Object.entries(V.izinGruplari).map(([k, t]) => `<div class="izin"><span>${esc(t)}</span><div class="secmeli">${Object.entries(IZIN).map(([v, y]) => `<label><input type="radio" name="${ad}_${k}" value="${v}" ${(izinler || {})[k] === v ? 'checked' : ''}><span>${y}</span></label>`).join('')}</div></div>`).join('')}</div>`;
}
const izinOku = (o, ad = 'iz') => Object.fromEntries(Object.keys(V.izinGruplari).filter(k => o[ad + '_' + k]).map(k => [k, o[ad + '_' + k]]));

/* ================= PANELLER ================= */
const PANEL = {};

// ---------- Çalışan ----------
PANEL.ajan = {
  yukle: u => u.arg === 'main' ? Promise.resolve(null) : api(pj('/api/ajan/' + encodeURIComponent(u.arg))),
  ciz(u) {
    if (u.arg === 'main') return PANEL.yonetici.ciz(u);
    const a = V.ajanlar.find(x => x.id === u.arg);
    const t = V.tumAjanlar.find(x => x.id === u.arg);
    if (!a && !t) return { baslik: 'Çalışan', govde: bos('Bu çalışan artık yok.') };
    const ad = (a || t).ad, rol = (a || t).rol;
    const s = u.sekme || 'durum';
    const ust = { baslik: `<span class="avatar" style="background:${(a || t).renk || '#64748b'}">${esc(ad[0] || '?')}</span>${esc(ad)}`, alt: esc(rol || '') + (a ? ` · ${nokta(a.durum)} ${durumYazi(a.durum)}` : ' · bu projede değil'), sekmeler: [['durum', 'Durum'], ['gorev', 'Görev ver'], ['profil', 'Profil'], ['gecmis', 'Geçmiş']] };
    if (!a) return { ...ust, sekmeler: null, govde: kart(`<p>${esc(ad)} bu projede çalışmıyor.</p>`) + `<button class="b ana tam" data-act="projeyeAl" data-id="${u.arg}">Bu projeye al</button>` };
    const isler = V.isler.filter(c => c.hedef === a.id).slice(0, 6);
    const gorevler = V.gorevler.filter(g => g.ajan_id === a.id && !['tamamlandi', 'iptal'].includes(g.durum));
    const ak = V.akis.filter(e => e.ajan === a.id).slice(0, 8);
    if (s === 'durum') {
      const calisan = V.isler.find(c => c.hedef === a.id && ['calisiyor', 'sirada', 'duraklatildi'].includes(c.durum));
      const onay = V.onaylar.filter(o => o.ajan_id === a.id);
      ust.govde = `${onay.map(onayKarti).join('')}
        ${kart(`<div class="buyuk-durum">${nokta(a.durum)} <b>${durumYazi(a.durum)}</b></div>${a.is ? `<p class="is-yazi">${esc(a.is)}</p>` : ''}<small>Son hareket: ${a.sonHareket ? esc(a.sonHareket) + ' · ' + once(a.guncelleme) : '—'} · ${esc((dep(a.departman) || {}).ad || 'Departmansız')}</small>
          ${calisan ? `<div class="dugmeler"><button class="b" data-ac="is" data-id="${calisan.id}">Canlı kaydı aç</button></div>` : ''}`)}
        <h4>Açık görevler</h4>${gorevler.map(gorevSatiri).join('') || bos('Açık görevi yok.')}
        <h4>Son işler</h4>${isler.map(isSatiri).join('') || bos('Henüz iş yapmadı.')}
        <h4>Son hareketler</h4>${ak.map(akisSatiri).join('') || bos('Hareket yok.')}`;
      ust.eylem = `<button class="b" data-act="duraklat" data-id="${a.id}" data-d="${a.duraklatildi ? 0 : 1}">${a.duraklatildi ? '▶ Devam ettir' : '❚❚ Duraklat'}</button><button class="b ana" data-sekme="gorev">Görev ver</button>`;
    } else if (s === 'gorev') {
      ust.govde = `<form data-form="ajanGorev" data-id="${a.id}">
        ${alan('Ne yapsın?', `<textarea name="aciklama" rows="4" required placeholder="Örn: Rakip sitelerin fiyatlarını karşılaştır, kısa bir tablo hazırla"></textarea>`)}
        <div class="iki">${alan('Öncelik', sec_('oncelik', Object.entries(ONCELIK), 'normal'))}${alan('Son tarih', `<input type="date" name="son_tarih">`)}</div>
        ${alan('Beklenen çıktı', `<input name="beklenen_cikti" placeholder="İsteğe bağlı: rapor, dosya, liste…">`)}
        <label class="kutu"><input type="checkbox" name="onay_gerekli"> Bitince sonucu onayıma getir</label>
        <button class="b ana tam">Görevi ver ve başlat</button></form>
        <p class="not">Görev Genel Yönetici üzerinden bu çalışana iletilir. Yönetici işi kendisi yapmaz, sadece dağıtır.</p>`;
    } else if (s === 'profil') {
      const p = u.veri;
      if (!p) ust.govde = bos('Yükleniyor…');
      else {
        const at = p.atamalar.find(x => x.proje_id === V.proje.id) || {};
        ust.govde = `<form data-form="ajanProfil" data-id="${a.id}">
          <div class="iki">${alan('Ad', `<input name="ad" value="${esc(p.ajan.ad)}">`)}${alan('Rol', `<input name="rol" value="${esc(p.ajan.rol)}">`)}</div>
          ${alan('Kısa tanım', `<input name="aciklama" value="${esc(p.ajan.aciklama)}">`, 'Genel Yönetici işi kime vereceğine bu tanıma bakarak karar verir.')}
          ${p.ajan.dosya ? alan('Talimatı', `<textarea name="talimat" rows="7">${esc(p.talimat)}</textarea>`, 'Bu metin ajan dosyasına (.claude/agents) yazılır.') : kart('<small>Bu, Claude Code’un yerleşik ajanı. Talimatı değiştirilemez.</small>')}
          <div class="iki">${alan('Model', `<input name="model" value="${esc(p.ajan.model)}" placeholder="boş = varsayılan">`)}${alan('Renk', `<input type="color" name="renk" value="${esc(p.ajan.renk || '#64748b')}">`)}</div>
          ${alan('Kullanabileceği araçlar', `<input name="araclar" value="${esc(p.ajan.araclar)}" placeholder="boş = hepsi">`, 'Virgülle ayır. Örn: Read, Grep, WebSearch')}
          ${alan('Yetenekler', `<input name="yetenekler" value="${esc(p.ajan.yetenekler)}" placeholder="etiketler">`)}
          <button class="b ana tam">Kaydet</button></form>
          <h4>Masası</h4>
          <form data-form="masa" data-id="${a.id}" class="iki">${alan('Departman', sec_('departman', V.proje.departmanlar.map(d => [d.id, d.ad]), at.departman_id))}${alan('Masa no', `<input type="number" name="masa" min="1" max="12" value="${(at.masa ?? 0) + 1}">`)}<button class="b">Taşı</button></form>
          <h4>Bu projedeki izinleri</h4>
          <form data-form="ajanIzin" data-id="${a.id}">${izinTablosu(a.izinler)}<button class="b tam">İzinleri kaydet</button></form>
          <h4>Kullanım</h4>${kart(`<div class="sayilar"><div><b>${sayi(p.kullanim.is)}</b><small>iş</small></div><div><b>${sayi(p.kullanim.token)}</b><small>token</small></div></div>`)}
          <h4>Çalıştığı projeler</h4>${p.atamalar.filter(x => x.aktif).map(x => satir(esc(x.proje_ad), esc(x.departman_ad || ''))).join('') || bos('—')}
          <div class="tehlike"><button class="b" data-act="cikar" data-id="${a.id}">Bu projeden çıkar</button><button class="b kirmizi" data-act="sil" data-id="${a.id}" data-ad="${esc(p.ajan.ad)}">Kalıcı olarak kaldır</button></div>
          <p class="not">Kaldırılan çalışanın geçmişi silinmez; ajan dosyası çöp klasörüne taşınır.</p>`;
      }
    } else {
      const p = u.veri;
      ust.govde = !p ? bos('Yükleniyor…') : `<h4>İşler</h4>${p.isler.map(c => isSatiri({ ...c, hedef: a.id })).join('') || bos('Yok')}
        <h4>Görevler</h4>${p.gorevler.map(g => satir(`<b>${esc(g.baslik)}</b><small>${tarih(g.guncelleme)}</small>`, rozet(GOREV_DURUM[g.durum], GOREV_RENK[g.durum]), `data-ac="gorev" data-id="${g.id}"`)).join('') || bos('Yok')}
        <h4>Hareketler</h4>${p.olaylar.map(e => akisSatiri({ ...e, ad: ' ' })).join('') || bos('Yok')}`;
    }
    return ust;
  },
};

// ---------- Genel Yönetici ----------
PANEL.yonetici = {
  ciz(u) {
    const m = V.ajanlar.find(a => a.id === 'main');
    const s = u.sekme || 'durum';
    const ust = { baslik: `<span class="avatar" style="background:#ef6c3a">★</span>${esc(V.yonetici)}`, alt: `Yönetir, işi kendisi yapmaz · ${nokta(m.durum)} ${durumYazi(m.durum)}`, sekmeler: [['durum', 'Durum'], ['rapor', 'Rapor'], ['talimat', 'Talimat'], ['zamanla', 'Zamanla'], ['gecmis', 'Geçmiş']] };
    if (s === 'durum') {
      const aj = V.ajanlar.filter(a => a.id !== 'main');
      const say = k => aj.filter(a => k.includes(a.durum)).length;
      const uyarilar = [
        ...V.onaylar.filter(o => o.proje_id === V.proje.id).map(o => ['⚠️', `${o.ajanAd} onay bekliyor: ${o.ozet}`, `data-ac="onaylar"`]),
        ...V.gorevler.filter(g => g.durum === 'inceleme').map(g => ['🟡', `İncelemeni bekliyor: ${g.baslik}`, `data-ac="gorev" data-id="${g.id}"`]),
        ...V.gorevler.filter(g => g.durum === 'basarisiz').map(g => ['🔴', `Başarısız: ${g.baslik}`, `data-ac="gorev" data-id="${g.id}"`]),
        ...aj.filter(a => a.durum === 'hata').map(a => ['🔴', `${a.ad} hata verdi`, `data-ac="ajan" data-id="${a.id}"`]),
        ...V.gorevler.filter(g => g.son_tarih && g.son_tarih < new Date().toISOString().slice(0, 10) && !['tamamlandi', 'iptal'].includes(g.durum)).map(g => ['⏰', `Süresi geçti: ${g.baslik}`, `data-ac="gorev" data-id="${g.id}"`]),
      ];
      const yuk = aj.map(a => ({ a, n: V.gorevler.filter(g => g.ajan_id === a.id && !['tamamlandi', 'iptal'].includes(g.durum)).length })).sort((x, y) => y.n - x.n);
      const enCok = Math.max(1, ...yuk.map(x => x.n));
      const saglik = uyarilar.some(x => x[0] === '🔴') ? ['Dikkat gerekiyor', '#ef4444'] : uyarilar.length ? ['Seni bekleyen işler var', '#f59e0b'] : ['Her şey yolunda', '#22c55e'];
      ust.govde = `${kart(`<div class="saglik" style="--r:${saglik[1]}"><span></span><b>${saglik[0]}</b></div>
          <div class="sayilar"><div><b>${say(['calisiyor', 'dusunuyor'])}</b><small>çalışıyor</small></div><div><b>${say(['bekliyor'])}</b><small>sırada</small></div><div><b>${say(['onay'])}</b><small>onay bekliyor</small></div><div><b>${say(['bos', 'bitti'])}</b><small>müsait</small></div></div>`)}
        ${m.is ? kart(`<small>Şu an:</small> ${esc(m.is)}`) : ''}
        <h4>Uyarılar</h4>${uyarilar.slice(0, 12).map(([i, t, e]) => satir(`${i} ${esc(t)}`, '', e)).join('') || bos('Uyarı yok.')}
        <h4>İş yükü</h4>${yuk.map(({ a, n }) => `<div class="yuk" data-ac="ajan" data-id="${a.id}"><span>${nokta(a.durum)} ${esc(a.ad)}</span><div class="cubuk"><i style="width:${n / enCok * 100}%"></i></div><b>${n}</b></div>`).join('') || bos('Bu projede çalışan yok.')}
        <h4>Son hareketler</h4>${V.akis.slice(0, 10).map(akisSatiri).join('') || bos('—')}`;
      ust.eylem = `<button class="b" data-act="hizliRapor">📋 Anlık rapor</button><button class="b ana" data-sekme="talimat">Talimat ver</button>`;
    } else if (s === 'rapor') {
      ust.govde = `${kart(`<b>Anlık ofis raporu</b><p class="not">Ofisin kayıtlarından hemen hazırlanır. Yapay zekâ kullanmaz, ücretsizdir.</p>
          <form data-form="hizliRapor" class="iki">${alan('Dönem', sec_('periyot', [['saat', 'Son 1 saat'], ['bugun', 'Bugün'], ['hafta', 'Son 7 gün']], 'bugun'))}<button class="b ana">Hazırla</button></form>`)}
        ${kart(`<b>Yorumlu rapor</b><p class="not">Yönetici çalışanlara sorar, durumu yorumlar ve öneri yazar. Claude kullanır.</p>
          <form data-form="aiRapor">${alan('Neye odaklansın?', `<textarea name="talimat" rows="3" placeholder="Örn: Bu haftaki ilerlemeyi ve riskleri özetle"></textarea>`)}<button class="b ana tam">Rapor iste</button></form>`)}
        <h4>Son raporlar</h4>${V.isler.filter(c => ['ofis', 'rapor'].includes(c.tur)).slice(0, 10).map(isSatiri).join('') || bos('Henüz rapor yok.')}`;
    } else if (s === 'talimat') {
      ust.govde = `<form data-form="talimat">
        ${alan('Ne yapılsın?', `<textarea name="talimat" rows="5" required placeholder="Örn: Ana sayfa için 3 başlık önerisi hazırlansın, SEO uzmanı da kontrol etsin"></textarea>`)}
        ${alan('Kime gitsin?', sec_('hedef', [['', 'Yönetici uygun kişiyi seçsin'], ...ajanSecenek().slice(1)], ''))}
        <button class="b ana tam">Gönder</button></form>
        <p class="not">Yönetici işi ekibe dağıtır, sonucu toplar. Kendisi dosya yazmaz, kod çalıştırmaz.</p>
        <h4>Çok adımlı iş</h4>${kart(`<p class="not">Birden fazla kişinin sırayla çalışacağı işler için iş akışı veya toplantı kur.</p><div class="dugmeler"><button class="b" data-ac="yeniAkis">🔗 İş akışı kur</button><button class="b" data-ac="toplanti">🤝 Toplantı yap</button></div>`)}`;
    } else if (s === 'zamanla') {
      ust.govde = `${V.zamanlamalar.map(z => kart(`<div class="satir"><div class="sol"><b>${esc(z.ad || TUR_ADI[z.tur])}</b><small>${esc(SIKLIK[z.siklik] || z.siklik)}${z.siklik === 'saatlik' ? ` · her saatin ${z.dakika}. dakikası` : ' · ' + esc(z.saat)}${z.siklik === 'haftalik' ? ' · ' + GUN[z.gun] : ''}${z.hedef ? ' · ' + esc(ajanAd(z.hedef)) : ''}${z.son_calisma ? ' · son: ' + tarih(z.son_calisma) : ''}</small></div>
          <label class="anahtar"><input type="checkbox" data-act="zamanlamaAc" data-id="${z.id}" ${z.aktif ? 'checked' : ''}><span></span></label></div>
          <div class="dugmeler"><button class="b kucuk" data-act="zamanlamaCalistir" data-id="${z.id}">Şimdi çalıştır</button><button class="b kucuk kirmizi" data-act="zamanlamaSil" data-id="${z.id}">Sil</button></div>`)).join('') || bos('Zamanlanmış iş yok.')}
        <h4>Yeni zamanlama</h4>
        <form data-form="zamanlama">
          ${alan('Ne yapılsın?', sec_('tur', [['ofis', 'Anlık ofis raporu (ücretsiz)'], ['rapor', 'Yorumlu rapor (Claude)'], ['gorev', 'Talimat ver (Claude)']], 'ofis', 'data-degis="zamanTur"'))}
          ${alan('Adı', `<input name="ad" placeholder="Örn: Sabah raporu">`)}
          <div class="iki">${alan('Ne sıklıkla?', sec_('siklik', Object.entries(SIKLIK), 'gunluk'))}${alan('Saat', `<input type="time" name="saat" value="09:00">`)}</div>
          <div class="iki">${alan('Haftanın günü', sec_('gun', GUN.map((g, i) => [i, g]), 1), 'Sadece haftalık için')}${alan('Dakika', `<input type="number" name="dakika" min="0" max="59" value="0">`, 'Sadece saatlik için')}</div>
          <div class="zamanTalimat" hidden>${alan('Talimat', `<textarea name="talimat" rows="3"></textarea>`)}${alan('Kime', sec_('hedef', [['', 'Yönetici seçsin'], ...ajanSecenek().slice(1)], ''))}</div>
          <button class="b ana tam">Ekle</button></form>`;
    } else {
      ust.govde = V.isler.map(isSatiri).join('') || bos('Henüz iş yok.');
    }
    return ust;
  },
};
const SIKLIK = { saatlik: 'Her saat', gunluk: 'Her gün', haftaici: 'Hafta içi her gün', haftalik: 'Her hafta' };
const GUN = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];

// ---------- Boş masa ----------
PANEL.masa = {
  ciz(u) {
    const { oda, no } = u.arg;
    const d = V.proje.departmanlar.find(x => x.oda === oda);
    const disaridakiler = V.tumAjanlar.filter(a => a.durum === 'aktif' && !V.ajanlar.some(x => x.id === a.id) && (a.kapsam === 'genel' || a.kapsam === V.proje.id));
    const buradakiler = V.ajanlar.filter(a => a.id !== 'main');
    return {
      baslik: '🪑 Boş masa', alt: d ? esc(d.ad) + ` · ${no + 1}. masa` : 'Bu odada departman yok',
      govde: !d ? kart(`<p>Bu odaya önce bir departman kur.</p>`) + `<button class="b ana tam" data-ac="oda" data-id="${oda}">Departman kur</button>` : `
        <button class="b ana tam" data-ac="yeniAjan" data-id='${JSON.stringify({ departman: d.id, masa: no })}'>+ Bu masaya yeni çalışan</button>
        ${disaridakiler.length ? `<h4>Başka projelerden / boşta olanlar</h4>${disaridakiler.map(a => satir(`<b>${esc(a.ad)}</b><small>${esc(a.rol || '')}</small>`, `<button class="b kucuk" data-act="masayaAl" data-id="${a.id}" data-dep="${d.id}" data-masa="${no}">Buraya al</button>`)).join('')}` : ''}
        ${buradakiler.length ? `<h4>Bu projedeki birini buraya taşı</h4>${buradakiler.map(a => satir(`${nokta(a.durum)} <b>${esc(a.ad)}</b><small>${esc((dep(a.departman) || {}).ad || '')}</small>`, `<button class="b kucuk" data-act="masaTasi" data-id="${a.id}" data-dep="${d.id}" data-masa="${no}">Taşı</button>`)).join('')}` : ''}`,
    };
  },
};

// ---------- Oda / departman ----------
PANEL.oda = {
  ciz(u) {
    const i = Number(u.arg);
    const d = V.proje.departmanlar.find(x => x.oda === i);
    if (!d) return {
      baslik: '🚪 Boş oda', alt: `${i + 1}. oda`,
      govde: `<form data-form="departmanKur" data-oda="${i}">${alan('Departman adı', `<input name="ad" required placeholder="Örn: Pazarlama">`)}${alan('Ne iş yapar?', `<input name="aciklama" placeholder="İsteğe bağlı">`)}<button class="b ana tam">Kur</button></form>`,
    };
    const kisiler = V.ajanlar.filter(a => a.departman === d.id);
    const gorevler = V.gorevler.filter(g => g.departman_id === d.id || kisiler.some(a => a.id === g.ajan_id));
    const acik = gorevler.filter(g => !['tamamlandi', 'iptal'].includes(g.durum));
    const s = u.sekme || 'durum';
    const ust = { baslik: '🏢 ' + esc(d.ad), alt: `${kisiler.length} kişi · ${acik.length} açık görev`, sekmeler: [['durum', 'Durum'], ['gorev', 'Görev ver'], ['ayar', 'Ayarlar']] };
    if (s === 'durum') {
      ust.govde = `${d.aciklama ? `<p class="not">${esc(d.aciklama)}</p>` : ''}
        ${kart(`<div class="sayilar"><div><b>${kisiler.filter(a => ['calisiyor', 'dusunuyor'].includes(a.durum)).length}</b><small>çalışıyor</small></div><div><b>${acik.length}</b><small>açık görev</small></div><div><b>${gorevler.filter(g => g.durum === 'inceleme').length}</b><small>incelemede</small></div><div><b>${gorevler.filter(g => g.durum === 'tamamlandi').length}</b><small>bitti (14 gün)</small></div></div>`)}
        <h4>Ekip</h4>${kisiler.map(a => satir(`${nokta(a.durum)} <b>${esc(a.ad)}</b><small>${esc(a.is || durumYazi(a.durum))}</small>`, '', `data-ac="ajan" data-id="${a.id}"`)).join('') || bos('Bu departmanda kimse yok.')}
        <h4>Görevler</h4>${acik.map(gorevSatiri).join('') || bos('Açık görev yok.')}`;
      ust.eylem = `<button class="b" data-ac="yeniAjan" data-id='${JSON.stringify({ departman: d.id })}'>+ Çalışan</button><button class="b ana" data-sekme="gorev">Görev ver</button>`;
    } else if (s === 'gorev') {
      ust.govde = `<form data-form="depGorev" data-id="${d.id}">${alan('Ne yapılsın?', `<textarea name="aciklama" rows="4" required></textarea>`)}
        <div class="iki">${alan('Öncelik', sec_('oncelik', Object.entries(ONCELIK), 'normal'))}${alan('Son tarih', `<input type="date" name="son_tarih">`)}</div>
        <button class="b ana tam">Departmana ver</button></form><p class="not">Departmandaki en uygun ve en boş kişi seçilir.</p>`;
    } else {
      ust.govde = `<form data-form="departmanDuzenle" data-id="${d.id}">${alan('Ad', `<input name="ad" value="${esc(d.ad)}">`)}${alan('Açıklama', `<input name="aciklama" value="${esc(d.aciklama)}">`)}
        ${alan('Oda', sec_('oda', Array.from({ length: V.yerlesim.odaSayisi }, (_, k) => [k, `${k + 1}. oda${V.proje.departmanlar.some(x => x.oda === k && x.id !== d.id) ? ' (dolu: yer değiştirir)' : ''}`]), d.oda))}
        <button class="b ana tam">Kaydet</button></form>
        <div class="tehlike"><button class="b kirmizi" data-act="departmanSil" data-id="${d.id}" data-ad="${esc(d.ad)}">Departmanı kaldır</button></div><p class="not">İçindeki çalışanlar silinmez, departmansız kalır.</p>`;
    }
    return ust;
  },
};

// ---------- Toplantı ----------
PANEL.toplanti = {
  ciz() {
    const t = V.toplanti;
    const akis = t && V.akislar.find(a => a.id === t.id);
    return {
      baslik: '🤝 Toplantı odası', alt: t ? 'Toplantı sürüyor' : 'Boş',
      govde: `${t ? kart(`<b>${esc(t.ad)}</b><div class="katilim">${t.katilimcilar.map(id => `<span>${esc(ajanAd(id))}</span>`).join('')}</div>${akis ? adimlar(akis) : ''}`) : ''}
        <h4>${t ? 'Yeni toplantı (bu bitince)' : 'Toplantı başlat'}</h4>
        <form data-form="toplanti">${alan('Konu / amaç', `<textarea name="amac" rows="3" required placeholder="Örn: Yeni oyun modu için fikir toplayalım"></textarea>`)}
        <div class="alan"><span>Katılanlar</span><div class="cokluSec">${V.ajanlar.filter(a => a.id !== 'main').map(a => `<label><input type="checkbox" name="katilimcilar" data-liste="1" value="${a.id}"><span>${esc(a.ad)}</span></label>`).join('')}</div></div>
        <button class="b ana tam">Toplantıyı başlat</button></form>
        <p class="not">Herkes sırayla görüşünü yazar. Sonunda yönetici özet ve yapılacaklar listesi çıkarır; yapılacaklar görev olarak eklenir.</p>
        <h4>Geçmiş toplantılar</h4>${V.akislar.filter(a => a.tur === 'toplanti' && a.id !== (t || {}).id).map(a => satir(`<b>${esc(a.ad)}</b><small>${tarih(a.olusturma)}</small>`, rozet(a.durum === 'tamamlandi' ? 'Bitti' : a.durum, a.durum === 'tamamlandi' ? '#3b82f6' : '#94a3b8'), a.gorev_id ? `data-ac="gorev" data-id="${a.gorev_id}"` : '')).join('') || bos('—')}`,
    };
  },
};
// Tek satıra sıkışmış maddeli cevabı satırlara böler (" - **Başlık:** …" → ayrı satırlar)
function cevapDuzenle(t) {
  t = String(t).replace(/\\n/g, '\n');
  return t.split('\n').map(sat => sat.replace(/\s+-\s+(?=\*\*|[A-ZÇĞİÖŞÜ])/g, '\n- ')).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
function adimlar(a) {
  return `<ol class="adimlar">${a.adimDurum.map(g => `<li style="--r:${GOREV_RENK[g.durum]}" data-ac="gorev" data-id="${g.id}"><b>${esc(ajanAd(g.ajan_id))}</b><span>${GOREV_DURUM[g.durum]}</span></li>`).join('')}</ol>`;
}

// ---------- Görev panosu ----------
PANEL.gorevler = {
  nav: 'menu',
  ciz(u) {
    const s = u.sekme || 'acik';
    const filtre = { acik: g => ['havuz', 'atandi', 'bekliyor', 'calisiyor'].includes(g.durum), inceleme: g => g.durum === 'inceleme', biten: g => ['tamamlandi', 'basarisiz', 'iptal'].includes(g.durum) };
    const say = k => V.gorevler.filter(filtre[k]).length;
    const ust = { baslik: '📌 Görevler', alt: esc(V.proje.ad), sekmeler: [['acik', `Açık (${say('acik')})`], ['inceleme', `Onayımda (${say('inceleme')})`], ['biten', 'Biten'], ['akis', 'İş akışları'], ['yeni', '+ Yeni']] };
    if (s === 'yeni') return { ...ust, govde: yeniGorevFormu() };
    if (s === 'akis') return { ...ust, govde: `<button class="b ana tam" data-ac="yeniAkis">+ Yeni iş akışı</button>${V.akislar.filter(a => a.tur === 'akis').map(a => kart(`<div class="satir" data-ac="gorev" data-id="${a.gorev_id}"><div class="sol"><b>${esc(a.ad)}</b><small>${tarih(a.olusturma)}</small></div></div>${adimlar(a)}`)).join('') || bos('İş akışı yok. İş akışı: bir işin sırayla birkaç kişiden geçmesi (örn: araştır → yaz → kontrol et).')}` };
    const liste = V.gorevler.filter(filtre[s]);
    ust.govde = liste.map(gorevSatiri).join('') || bos(s === 'inceleme' ? 'Onayını bekleyen iş yok.' : 'Görev yok.');
    ust.eylem = `<button class="b ana" data-sekme="yeni">+ Yeni görev</button>`;
    return ust;
  },
};
function yeniGorevFormu() {
  return `<form data-form="gorev">${alan('Başlık', `<input name="baslik" required placeholder="Kısa bir ad">`)}
    ${alan('Ayrıntı', `<textarea name="aciklama" rows="4" placeholder="Ne yapılacak, neye dikkat edilecek"></textarea>`)}
    <div class="iki">${alan('Kime', sec_('ajan', [['', 'Atama yapma (havuz)'], ...ajanSecenek().slice(1)], ''))}${alan('veya Departman', sec_('departman', [['', '—'], ...V.proje.departmanlar.map(d => [d.id, d.ad])], ''))}</div>
    <div class="iki">${alan('Öncelik', sec_('oncelik', Object.entries(ONCELIK), 'normal'))}${alan('Son tarih', `<input type="date" name="son_tarih">`)}</div>
    ${alan('Beklenen çıktı', `<input name="beklenen_cikti">`)}
    ${alan('Önce bitmesi gereken görev', sec_('bagimlilik', [['', 'Yok'], ...V.gorevler.filter(g => !['tamamlandi', 'iptal', 'basarisiz'].includes(g.durum)).map(g => [g.id, g.baslik])], ''))}
    <label class="kutu"><input type="checkbox" name="onay_gerekli"> Bitince onayıma getir</label>
    <label class="kutu"><input type="checkbox" name="baslat" checked> Hemen başlasın</label>
    <button class="b ana tam">Görevi oluştur</button></form>`;
}

// ---------- Görev ayrıntısı ----------
PANEL.gorev = {
  yukle: u => api('/api/gorev/' + u.arg),
  ciz(u) {
    const g0 = V.gorevler.find(g => g.id === u.arg);
    const d = u.veri;
    const g = { ...(d && d.gorev), ...(g0 || {}) };
    if (!g.id) return { baslik: 'Görev', govde: bos(d ? 'Görev bulunamadı.' : 'Yükleniyor…') };
    const akis = g.akis_id && V.akislar.find(a => a.id === g.akis_id);
    const kim = g.ajan_id ? ajanAd(g.ajan_id) : g.departman_id ? (dep(g.departman_id) || {}).ad : 'Atanmadı';
    const sonuc = d && d.gorev && d.gorev.sonuc;
    const dosyalar = d ? [...new Set(d.isler.flatMap(c => (c.ayar && c.ayar.dosyalar) || []))] : [];
    const e = [];
    if (g.durum === 'inceleme') e.push(`<button class="b" data-act="geriGonder" data-id="${g.id}">↩ Geri gönder</button>`, `<button class="b yesil" data-act="gorevOnayla" data-id="${g.id}">✓ Onayla</button>`);
    else if (['havuz', 'atandi', 'basarisiz'].includes(g.durum)) e.push(`<button class="b ana" data-act="gorevCalistir" data-id="${g.id}">▶ ${g.durum === 'basarisiz' ? 'Tekrar dene' : 'Başlat'}</button>`);
    if (!['tamamlandi', 'iptal'].includes(g.durum)) e.unshift(`<button class="b kirmizi" data-act="gorevIptal" data-id="${g.id}">İptal</button>`);
    return {
      baslik: '📌 ' + esc(g.baslik), alt: `${rozet(GOREV_DURUM[g.durum], GOREV_RENK[g.durum])} · ${esc(kim)} · ${ONCELIK[g.oncelik] || ''}`,
      govde: `${g.aciklama ? kart(`<div class="metin">${esc(g.aciklama)}</div>`) : ''}
        ${g.beklenen_cikti ? satir('Beklenen çıktı', esc(g.beklenen_cikti)) : ''}${g.son_tarih ? satir('Son tarih', esc(g.son_tarih)) : ''}
        ${(g.bagimliliklar || []).length ? satir('Önce bitmesi gereken', g.bagimliliklar.map(b => esc((V.gorevler.find(x => x.id === b) || {}).baslik || b)).join(', ')) : ''}
        ${akis ? `<h4>İş akışı</h4>${adimlar(akis)}` : ''}
        ${g.durum === 'inceleme' ? `<form data-form="geriNot" data-id="${g.id}">${alan('Geri gönderirsen notun', `<textarea name="not" rows="2" placeholder="Neyi düzeltsin?"></textarea>`)}</form>` : ''}
        ${sonuc ? `<h4>Sonuç</h4>${kart(`<div class="metin md">${md(sonuc)}</div>`)}` : ''}
        ${dosyalar.length ? `<h4>Değişen dosyalar</h4>${dosyalar.map(f => satir(`<code>${esc(f)}</code>`)).join('')}` : ''}
        ${d ? `<h4>Çalıştırmalar</h4>${d.isler.map(c => isSatiri({ ...c, plan: false })).join('') || bos('Henüz çalışmadı.')}
          ${d.onaylar.length ? `<h4>Onay geçmişi</h4>${d.onaylar.map(o => satir(`${esc(o.ozet)}<small>${tarih(o.olusturma)}${o.notu ? ' · ' + esc(o.notu) : ''}</small>`, rozet(onayDurumYazi(o) || o.durum, o.durum === 'izin' ? '#22c55e' : o.durum === 'bekliyor' ? '#f59e0b' : '#ef4444'))).join('')}` : ''}
          <h4>Geçmiş</h4>${d.olaylar.map(x => akisSatiri({ t: x.zaman, ad: ajanAd(x.ajan_id), metin: x.metin })).join('') || bos('—')}` : bos('Yükleniyor…')}`,
      eylem: e.join(''),
    };
  },
};
const onayDurumYazi = o => o.durum === 'red' && /^(Proje klasörü dışında|İzin ayarı)/.test(o.notu || '') ? 'Kendiliğinden engellendi' : ONAY_D[o.durum];
const ONAY_D = { izin: 'İzin verildi', red: 'Reddedildi', bekliyor: 'Bekliyor', zaman_asimi: 'Zaman aşımı', kapandi: 'Kapandı' };

// ---------- Çalıştırma (iş) ayrıntısı ----------
PANEL.is = {
  yukle: async u => {
    const j = await api('/api/is/' + u.arg);
    clearInterval(isZamanlayici);
    if (['calisiyor', 'sirada', 'duraklatildi'].includes(j.durum) && !DENEME) {
      isZamanlayici = setInterval(async () => {
        if (yigin[yigin.length - 1] !== u) return clearInterval(isZamanlayici);
        const son = (u.veri.kayitlar.at(-1) || {}).id || 0;
        const y = await api('/api/is/' + u.arg + '?sonra=' + son).catch(() => null); if (!y) return;
        u.veri = { ...y, kayitlar: [...u.veri.kayitlar, ...y.kayitlar].slice(-500) };
        const g = $('#panelGovde'), altta = g.scrollHeight - g.scrollTop - g.clientHeight < 60;
        panelCiz(false); if (altta) g.scrollTop = g.scrollHeight;
        if (!['calisiyor', 'sirada', 'duraklatildi'].includes(y.durum)) clearInterval(isZamanlayici);
      }, 2000);
    }
    return j;
  },
  ciz(u) {
    const c = u.veri, m = V.isler.find(x => x.id === u.arg);
    if (!c) return { baslik: 'İş', govde: bos('Yükleniyor…') };
    const durum = (m && m.durum) || c.durum;
    const plan = c.ayar && c.ayar.plan;
    const e = [];
    if (durum === 'calisiyor' || durum === 'sirada') e.push(`<button class="b" data-act="isDuraklat" data-id="${c.id}">❚❚ Duraklat</button>`, `<button class="b kirmizi" data-act="isIptal" data-id="${c.id}">Durdur</button>`);
    if (durum === 'duraklatildi') e.push(`<button class="b kirmizi" data-act="isIptal" data-id="${c.id}">Durdur</button>`, `<button class="b ana" data-act="isDevam" data-id="${c.id}">▶ Devam et</button>`);
    if (['hata', 'iptal'].includes(durum) && c.tur !== 'ofis') e.push(`<button class="b ana" data-act="isTekrar" data-id="${c.id}">↻ Tekrar dene</button>`);
    if (plan && durum === 'hazir' && !c.ayar.uygulandi) e.push(`<button class="b ana" data-act="planUygula" data-id="${c.id}">✓ Planı uygula</button>`);
    return {
      baslik: esc(c.ad), alt: `${rozet(IS_DURUM[durum] || durum, IS_RENK[durum])} · ${esc(TUR_ADI[c.tur] || c.tur)} · ${c.hedef ? esc(ajanAd(c.hedef)) : esc(V.yonetici)}${(c.girdi_token || c.cikti_token) ? ' · ' + tok((c.girdi_token || 0) + (c.cikti_token || 0)) + ' token' : ''}`,
      govde: `${c.talimat && c.tur !== 'ofis' ? `<details class="kart"><summary>Talimat</summary><div class="metin">${esc(c.talimat)}</div></details>` : ''}
        ${c.hata ? kart(`<b class="kirmizi">Hata:</b> ${esc(c.hata)}`) : ''}
        ${plan && c.ayar.cevap ? `<h4>Cevap</h4>${kart(`<div class="metin md">${md(cevapDuzenle(c.sonuc || ''))}</div>`)}` : ''}
        ${plan && !c.ayar.cevap ? `<h4>Önerilen plan</h4>${kart(`<p>${esc(plan.ozet || '')}</p><ol class="plan">${(plan.adimlar || []).map(a => `<li>${esc(PLAN_AD[a.islem] || a.islem)}: <b>${esc(a.ad || a.baslik || a.amac || a.metin || ({ saat: 'son 1 saat', bugun: 'bugün', hafta: 'son 7 gün' }[a.periyot] || a.periyot) || '')}</b>${a.ajan || a.hedef ? ' → ' + esc(ajanAd(a.ajan || a.hedef)) : ''}</li>`).join('')}</ol>${c.ayar.uygulandi ? '<small>✅ Uygulandı</small>' : '<small>Uygulamadan önce hiçbir şey değişmez.</small>'}`)}` : ''}
        ${c.sonuc && !plan ? `<h4>Sonuç</h4>${kart(`<div class="metin md">${md(c.sonuc)}</div>`)}` : ''}
        ${c.onaylar && c.onaylar.length ? `<h4>İzin istekleri</h4>${c.onaylar.map(o => o.durum === 'bekliyor' ? onayKarti({ ...o, ajanAd: ajanAd(o.ajan_id), projeAd: '' }) : satir(`${esc(o.ozet)}${o.notu ? `<small>${esc(o.notu)}</small>` : ''}`, rozet(onayDurumYazi(o), o.durum === 'izin' ? '#22c55e' : '#ef4444'))).join('')}` : ''}
        <h4>Canlı kayıt ${durum === 'calisiyor' ? '<span class="canli"></span>' : ''}</h4>
        <div class="kayitlar">${(c.kayitlar || []).map(k => `<div class="kayit ${esc(k.tur)}"><span class="zaman">${saat(k.zaman)}</span>${k.ajan_id && k.ajan_id !== 'main' ? `<b>${esc(ajanAd(k.ajan_id) || k.ajan_id)}</b> ` : ''}${esc(k.metin)}</div>`).join('') || bos(durum === 'sirada' ? 'Sırasını bekliyor…' : 'Kayıt yok.')}</div>`,
      eylem: e.join(''),
    };
  },
};
const PLAN_AD = { ajan_ekle: '👤 Çalışan ekle', proje_olustur: '🏗️ Proje oluştur', gorev: '📌 Görev', toplanti: '🤝 Toplantı', ofis_raporu: '📊 Rapor', talimat: '💬 Talimat' };

// ---------- Yeni iş akışı ----------
PANEL.yeniAkis = {
  canli: false,
  ciz(u) {
    const n = u.adim || 3;
    return {
      baslik: '🔗 Yeni iş akışı', alt: 'İş sırayla bir kişiden diğerine geçer',
      govde: `<form data-form="akis">${alan('Adı', `<input name="ad" required placeholder="Örn: Blog yazısı hazırlama">`)}${alan('Amaç', `<textarea name="amac" rows="2"></textarea>`)}
        ${Array.from({ length: n }, (_, i) => kart(`<b>${i + 1}. adım</b>${alan('Kim', sec_('ajan' + i, ajanSecenek(), ''))}${alan('Ne yapacak', `<input name="talimat${i}" placeholder="Örn: Konuyu araştır">`)}<label class="kutu"><input type="checkbox" name="onay${i}"> Bu adımdan sonra onayımı beklesin</label>`)).join('')}
        <button type="button" class="b tam" data-act="adimEkle">+ Adım ekle</button>
        <p class="not">Her adım bir öncekinin sonucunu alır. En sonda iş senin onayına gelir.</p>
        <button class="b ana tam">Akışı başlat</button></form>`,
    };
  },
};

// ---------- Ekip ----------
PANEL.ekip = {
  nav: 'ekip',
  ciz(u) {
    const s = u.sekme || 'proje';
    const ust = { baslik: '👥 Ekip', alt: esc(V.proje.ad), sekmeler: [['proje', 'Bu proje'], ['hepsi', 'Tüm çalışanlar']] };
    if (s === 'proje') {
      ust.govde = V.proje.departmanlar.map(d => `<h4>${esc(d.ad)}</h4>${V.ajanlar.filter(a => a.departman === d.id).map(a => satir(`${nokta(a.durum)} <b>${esc(a.ad)}</b><small>${esc(a.rol || '')} · ${esc(a.is || durumYazi(a.durum))}</small>`, '', `data-ac="ajan" data-id="${a.id}"`)).join('') || bos('Boş')}`).join('')
        + (() => { const x = V.ajanlar.filter(a => a.id !== 'main' && !a.departman); return x.length ? `<h4>Departmansız</h4>${x.map(a => satir(`${nokta(a.durum)} <b>${esc(a.ad)}</b>`, '', `data-ac="ajan" data-id="${a.id}"`)).join('')}` : ''; })();
    } else {
      ust.govde = V.tumAjanlar.filter(a => a.durum !== 'arsiv').map(a => satir(`<span class="avatar kucuk" style="background:${a.renk || '#64748b'}">${esc((a.ad || '?')[0])}</span><b>${esc(a.ad)}</b><small>${esc(a.rol || '')} · ${a.projeler.length} proje${a.kapsam === 'yerlesik' ? ' · yerleşik' : a.kapsam !== 'genel' ? ' · sadece bir proje' : ''}${a.durum !== 'aktif' ? ' · ' + (a.durum === 'kayip' ? 'dosyası bulunamadı' : 'pasif') : ''}</small>`, a.projeler.includes(V.proje.id) ? '' : `<button class="b kucuk" data-act="projeyeAl" data-id="${a.id}">Projeye al</button>`, `data-ac="ajan" data-id="${a.id}"`)).join('');
    }
    ust.eylem = `<button class="b ana" data-ac="yeniAjan">+ Yeni çalışan</button>`;
    return ust;
  },
};

// ---------- Yeni çalışan sihirbazı ----------
PANEL.yeniAjan = {
  canli: false,
  ciz(u) {
    const on = typeof u.arg === 'string' ? JSON.parse(u.arg || '{}') : (u.arg || {});
    const sb = u.sablon && V.sablonlar.find(s => s.kod === u.sablon);
    if (!u.adim2) return {
      baslik: '👤 Yeni çalışan', alt: '1/2 · Ne iş yapacak?',
      govde: `<div class="sablonlar">${V.sablonlar.map(s => `<button class="sablon" data-act="sablonSec" data-kod="${s.kod}" style="--r:${s.renk}"><b>${esc(s.ad)}</b><small>${esc(s.aciklama)}</small></button>`).join('')}<button class="sablon" data-act="sablonSec" data-kod="" style="--r:#64748b"><b>Boş başla</b><small>Her şeyi kendin yaz</small></button></div>`,
    };
    return {
      baslik: '👤 Yeni çalışan', alt: '2/2 · Ayrıntılar',
      govde: `<form data-form="yeniAjan" data-sablon="${sb ? sb.kod : ''}">
        <div class="iki">${alan('Ad', `<input name="ad" required value="${esc(sb ? sb.ad : '')}">`)}${alan('Rol', `<input name="rol" value="${esc(sb ? sb.rol : '')}">`)}</div>
        ${alan('Kısa tanım', `<input name="aciklama" value="${esc(sb ? sb.aciklama : '')}">`, 'Yönetici işi kime vereceğine buna bakar.')}
        ${alan('Talimatı', `<textarea name="talimat" rows="5" placeholder="${sb ? 'Boş bırakırsan şablonun talimatı kullanılır' : 'Nasıl çalışsın, neye dikkat etsin'}"></textarea>`)}
        <div class="iki">${alan('Çalıştıran', sec_('saglayici', V.calistiricilar.map(c => [c.id, c.ad]), 'claude-code'))}${alan('Model', `<input name="model" placeholder="boş = varsayılan">`)}</div>
        <div class="iki">${alan('Departman', sec_('departman', [['', 'Otomatik'], ...V.proje.departmanlar.map(d => [d.id, d.ad])], on.departman || ''))}${alan('Masa no', `<input type="number" name="masa" min="1" max="12" value="${on.masa != null ? on.masa + 1 : ''}" placeholder="boş = ilk boş masa">`)}</div>
        ${alan('Nerede kullanılsın?', sec_('kapsam', [['genel', 'Tüm projelerde (önerilen)'], ...(V.proje.klasor ? [['proje', 'Sadece bu projede']] : [])], 'genel'), 'Ajan dosyası ~/.claude/agents klasörüne yazılır; Claude Code’da da görünür.')}
        <details class="kart"><summary>İzinler (bu projede)</summary>${izinTablosu(V.proje.izinler, 'iz')}</details>
        <button class="b ana tam">Çalışanı ekle</button></form>`,
    };
  },
};

// ---------- Departmanlar ----------
PANEL.departmanlar = {
  ciz() {
    return {
      baslik: '🏢 Departmanlar', alt: esc(V.proje.ad),
      govde: `${V.proje.departmanlar.map(d => satir(`<b>${esc(d.ad)}</b><small>${d.oda + 1}. oda · ${V.ajanlar.filter(a => a.departman === d.id).length} kişi</small>`, '', `data-ac="oda" data-id="${d.oda}"`)).join('')}
        <h4>Yeni departman</h4><form data-form="departmanKur">${alan('Ad', `<input name="ad" required>`)}${alan('Açıklama', `<input name="aciklama">`)}<button class="b ana tam">Ekle</button></form>
        <p class="not">Bina tüm projelerde aynıdır. Departmanlar boş odalara yerleşir; oda kalmazsa bina büyür.</p>`,
    };
  },
};

// ---------- Projeler ----------
PANEL.projeler = {
  ciz(u) {
    const s = u.sekme || 'liste';
    const ust = { baslik: '🗂️ Projeler', sekmeler: [['liste', 'Projeler'], ['yeni', '+ Yeni proje']] };
    if (s === 'liste') {
      const oz = Object.fromEntries(V.genel.projeOzet.map(p => [p.id, p]));
      ust.govde = V.projeler.map(p => { const o = oz[p.id] || {}; return kart(`<div class="satir" data-act="projeSec" data-id="${p.id}"><div class="sol"><b>${esc(p.ad)}${p.id === V.proje.id ? ' <small class="yesil">· açık</small>' : ''}</b><small>${esc(p.kategori || '')} ${p.durum !== 'aktif' ? '· ' + (p.durum === 'beklemede' ? 'beklemede' : 'arşivde') : ''}</small></div><div class="sag">${p.id === V.varsayilanProje ? '⭐' : ''}</div></div>
        <div class="mini">${o.ajan || 0} çalışan · ${o.calisan || 0} çalışıyor · ${o.acikGorev || 0} açık görev${o.onay ? ` · <b class="turuncu">${o.onay} onay</b>` : ''}${o.basarisiz ? ` · <b class="kirmizi">${o.basarisiz} başarısız</b>` : ''}</div>`); }).join('');
    } else {
      ust.govde = `<form data-form="projeYeni">${alan('Proje adı', `<input name="ad" required>`)}${alan('Açıklama', `<textarea name="aciklama" rows="2"></textarea>`)}
        <div class="iki">${alan('Kategori', `<input name="kategori" placeholder="Örn: Oyun, Web, İş">`)}${alan('Varsayılan model', `<input name="varsayilan_model" placeholder="boş = varsayılan">`)}</div>
        ${alan('Proje klasörü', `<input name="klasor" placeholder="Örn: C:\\Users\\Mehmet\\projeler\\oyun">`, 'Çalışanlar sadece bu klasörde dosya açabilir. Boşsa genel çalışma klasörü kullanılır.')}
        ${alan('Departmanlar', `<input name="departmanlar" value="Ekip" placeholder="Virgülle ayır: Tasarım, Yazılım, Test">`)}
        ${alan('Proje talimatı', `<textarea name="talimatlar" rows="3" placeholder="Bu projedeki herkesin bilmesi gerekenler"></textarea>`)}
        <div class="alan"><span>Başlangıç ekibi</span><div class="cokluSec">${V.tumAjanlar.filter(a => a.durum === 'aktif' && a.kapsam === 'genel').map(a => `<label><input type="checkbox" name="ekip" data-liste="1" value="${a.id}"><span>${esc(a.ad)}</span></label>`).join('')}</div></div>
        <button class="b ana tam">Projeyi oluştur</button></form>`;
    }
    return ust;
  },
};

// ---------- Proje ayarları ----------
PANEL.ayarlar = {
  canli: false,
  ciz() {
    const p = V.proje;
    return {
      baslik: '⚙️ Proje ayarları', alt: esc(p.ad),
      govde: `<form data-form="projeAyar">
        <div class="iki">${alan('Ad', `<input name="ad" value="${esc(p.ad)}">`)}${alan('Kategori', `<input name="kategori" value="${esc(p.kategori)}">`)}</div>
        ${alan('Açıklama', `<textarea name="aciklama" rows="2">${esc(p.aciklama)}</textarea>`)}
        ${alan('Durum', sec_('durum', [['aktif', 'Aktif'], ['beklemede', 'Beklemede (zamanlamalar çalışmaz)'], ['arsiv', 'Arşivle (listeden kalkar)']], p.durum))}
        ${alan('Proje klasörü', `<input name="klasor" value="${esc(p.klasor)}">`, `Boşsa: ${esc(V.calismaKlasoru)}`)}
        ${alan('Ek klasörler', `<textarea name="ek_klasorler" rows="2" placeholder="Her satıra bir klasör">${esc((p.ek_klasorler || []).join('\n'))}</textarea>`, 'Çalışanların dosya açabileceği başka klasörler.')}
        ${alan('Proje talimatı', `<textarea name="talimatlar" rows="4">${esc(p.talimatlar)}</textarea>`)}
        ${alan('Varsayılan model', `<input name="varsayilan_model" value="${esc(p.varsayilan_model)}">`)}
        <h4>Ne yapabilsinler?</h4>${izinTablosu(p.izinler)}
        <p class="not"><b>Serbest:</b> sormadan yapar. <b>Onayımla:</b> her seferinde sana sorar. <b>Kapalı:</b> hiç yapamaz. Çalışana özel ayar, çalışanın profilinden yapılır.</p>
        <button class="b ana tam">Kaydet</button></form>
        ${p.id !== V.varsayilanProje ? `<button class="b tam" data-act="varsayilan">⭐ Açılışta bu proje gelsin</button>` : ''}
        ${markaAyar(p)}
        ${yilbasiAyar()}`,
    };
  },
};

const markaYenile = m => { if (!m) return; delete m.yol; V.proje.marka = m; sahneGuncelle(); panelCiz(false); };
const yilbasiDurum = () => { try { return localStorage.getItem('yilbasi') || 'oto'; } catch { return 'oto'; } };
const yilbasiAyar = () => `<h4>🎄 Yılbaşı teması</h4>${kart(`<div class="dugmeler">${[['oto', 'Kendiliğinden'], ['acik', 'Açık'], ['kapali', 'Kapalı']].map(([k, a]) => `<button class="b kucuk ${yilbasiDurum() === k ? 'ana' : ''}" data-act="yilbasi" data-id="${k}">${a}</button>`).join('')}</div><p class="not">Kendiliğinden: 25 Kasım – 10 Ocak arası açık.</p>`)}`;
// Ofis görünümü: logo (duvardaki tabela) ve proje rengi
function markaAyar(p) {
  const m = p.marka || {};
  return `<h4>🎨 Ofis görünümü</h4>${kart(`<div class="markaon">${m.logo ? `<img src="/api/proje/${encodeURIComponent(p.id)}/logo?v=${m.surum || 0}" alt="">` : '<span>Logo yok</span>'}<p class="not">${m.logo ? (m.kendi ? 'Yüklediğin logo kullanılıyor.' : 'Logo proje klasöründen bulundu.') : 'Proje klasöründe logo bulunamadı.'} Ofisin arka duvarındaki tabelada görünür.</p></div>
    <div class="dugmeler"><label class="b kucuk">📁 Logo yükle<input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" data-degis="markaLogo" hidden></label>${m.kendi ? '<button class="b kucuk" data-act="markaLogoSil">Klasördekine dön</button>' : ''}</div>
    <div class="dugmeler"><label class="b kucuk">🎨 Renk seç <input type="color" value="${esc(m.renk || '#f2b13a')}" data-degis="markaRenk"></label><button class="b kucuk ${m.renk ? '' : 'ana'}" data-act="markaRenkOto">Logodan al</button></div>
    <p class="not">${m.renk ? 'Seçtiğin renk kullanılıyor.' : 'Renk logodan otomatik alınıyor.'} Zemine ve duvarlara hafifçe yansır.</p>`)}`;
}

// ---------- Komuta merkezi ----------
PANEL.komuta = {
  ciz() {
    const g = V.genel;
    return {
      baslik: '📊 Komuta merkezi', alt: 'Tüm projeler',
      govde: `<div class="sayilar kutular">${[[g.aktifProje, 'aktif proje'], [g.toplamAjan, 'çalışan'], [g.calisan, 'şu an çalışıyor'], [g.bekleyen, 'sırada'], [g.onayBekleyen, 'onay bekliyor', g.onayBekleyen ? 'turuncu' : ''], [g.aktifGorev, 'aktif görev'], [g.basarisizGorev, 'başarısız', g.basarisizGorev ? 'kirmizi' : ''], [tok(g.token), 'toplam token']].map(([v, t, c]) => `<div class="${c || ''}"><b>${v}</b><small>${t}</small></div>`).join('')}</div>
        <h4>Projeler</h4>${g.projeOzet.map(p => kart(`<div class="satir" data-act="projeSec" data-id="${p.id}"><div class="sol"><b>${esc(p.ad)}</b><small>${p.ajan} çalışan · ${p.calisan} çalışıyor · ${p.acikGorev} açık görev</small></div><div class="sag">${p.onay ? rozet(p.onay + ' onay', '#f59e0b') : ''}${p.basarisiz ? rozet(p.basarisiz + ' hata', '#ef4444') : ''}${p.inceleme ? rozet(p.inceleme + ' inceleme', '#a78bfa') : ''}</div></div>`)).join('')}`,
    };
  },
};

// ---------- Özet: kim ne yaptı, ne bitti, senden ne bekleniyor ----------
let ozetSaat = 24;
try { ozetSaat = Number(localStorage.getItem('ozetSaat')) || 24; } catch {}
// GitHub'a gönderilmiş her şey (bulutta ya da PC'de yapılmış fark etmez)
function githubBolum(g, t) {
  if (!g || (!g.dallar.length && !g.birlesen.length)) return '';
  const url = (t && t.github) || '';
  const bir = g.birlesen.map(b => `<div class="satir"><div class="sol"><b>🔀 ${esc(b.konu || b.dal)}</b><small>Birleştirildi${b.pr ? ' · #' + b.pr : ''} · ${once(b.zaman)}</small></div></div>`).join('');
  const dal = g.dallar.map(d => `<${url ? `a href="${esc(url + '/tree/' + d.ad)}" target="_blank" rel="noopener"` : 'div'} class="satir"><div class="sol"><b>📝 ${esc(d.son)}</b><small>${d.kayit ? d.kayit + ' yeni kayıt · ' : ''}${once(d.zaman)}</small></div>${url ? '<div class="sag">↗</div></a>' : '</div>'}`).join('');
  return `<h4>☁️ GitHub'da olanlar (bulut + PC)</h4><p class="not">PC kapalıyken bulutta yapılanlar da burada görünür.</p>${kart(bir + dal)}`;
}

PANEL.ozet = {
  nav: 'ozet',
  yukle: async () => {
    const pid = V.proje.id;
    const [o, t, y] = await Promise.all([
      api(`/api/proje/${pid}/ozet?saat=${ozetSaat}`).catch(() => null),
      api(`/api/proje/${pid}/teslimler`).catch(() => null),
      api(`/api/proje/${pid}/yerel-gorseller`).catch(() => null)]);
    return o && { ...o, teslim: t, yerel: y, zaman: Date.now() };
  },
  ciz(u) {
    const o = u.veri;
    const ust = { baslik: '📋 İşler', alt: `${esc(V.proje.ad)} · son ${ozetSaat >= 48 ? ozetSaat / 24 + ' gün' : ozetSaat + ' saat'}${o && o.kullanim ? ` · ${o.kullanim.is} iş · ${tok(o.kullanim.token)} token` : ''}` };
    if (!o) { ust.govde = bos('Yükleniyor…'); return ust; }
    // Açıkken 20 sn'de bir sessizce tazele
    if (!u.tazeleniyor && Date.now() - (o.zaman || 0) > 20000) { u.tazeleniyor = true; PANEL.ozet.yukle().then(v => { if (v) u.veri = v; u.tazeleniyor = false; if (yigin[yigin.length - 1] === u) panelCiz(false); }).catch(() => { u.tazeleniyor = false; }); }
    const sinir = Date.now() - ozetSaat * 3600e3;
    const sure = `<div class="dugmeler sureler">${[[12, '12 saat'], [24, '24 saat'], [72, '3 gün'], [168, '1 hafta']].map(([h, t]) => `<button class="b kucuk ${h === ozetSaat ? 'ana' : ''}" data-act="ozetSure" data-id="${h}">${t}</button>`).join('')}</div>`;
    const kim = x => esc(x.kim.join(', '));
    const isKart = (x, ikon) => kart(`<div class="satir" data-ac="is" data-id="${x.id}"><div class="sol"><b>${ikon} ${esc(x.ad)}</b><small>${kim(x)} · ${once(x.zaman)}${x.dosya ? ` · ${x.dosya} dosya` : ''}</small></div><div class="sag">›</div></div>${x.ozet ? `<div class="ozetmetin">${esc(x.ozet)}</div>` : ''}`);
    // Senden beklenen: izinler (canlı, tüm projeler) + yöneticinin soruları + planlar + birleştirilecek dallar (görselleriyle)
    const t = o.teslim || {}, dallar = (t.dallar || []);
    const yeniDal = dallar.filter(d => d.zaman >= sinir), eskiDal = dallar.filter(d => d.zaman < sinir);
    const y = o.yerel || { gorseller: [] };
    // "görsellere bak" diyen bekleyen işin yanına PC'deki yeni görselleri koy (GitHub'a gönderilmemiş olabilir)
    const gorselEk = b => {
      if (!/g[öo]rsel|foto|[öo]nizleme|render|resim|png|ekran g[öo]r/i.test((b.ad || '') + ' ' + (b.ozet || '')) || !y.gorseller.length) return '';
      const yakin = y.gorseller.filter(g => g.zaman >= (b.zaman || 0) - 12 * 3600e3).slice(0, 8);
      return yakin.length ? `<details class="dalnot" open><summary>🖼️ Bu PC'deki ilgili görseller (${yakin.length})</summary>${pcGorselKartlari({ gorseller: yakin })}</details>` : '';
    };
    const digerBek = o.bekleyen.filter(b => b.tur !== 'izin' && b.tur !== 'dal').map(b => kart(`<div class="satir" ${b.tur === 'gorev' ? `data-ac="gorev" data-id="${b.id}"` : `data-ac="is" data-id="${b.id}"`}><div class="sol"><b>${esc(b.ad)}</b><small>${once(b.zaman)}${b.ozet && b.tur === 'is' ? ' · ' + esc(b.ozet) : ''}</small></div><div class="sag">›</div></div>${b.ozet && b.tur !== 'is' ? `<div class="ozetmetin">${esc(b.ozet)}</div>` : ''}${gorselEk(b)}${b.tur === 'is' ? `<div class="dugmeler"><button class="b kucuk" data-act="beklenenKapat" data-id="${b.id}">✓ Hallettim</button></div>` : ''}`, 'class="kart onay"'));
    const bekSay = V.onaylar.length + digerBek.length + yeniDal.length;
    const bek = V.onaylar.map(onayKarti).join('') + digerBek.join('') + yeniDal.map(d => dalKarti(t, d, true)).join('');
    const kisi = Object.entries(o.kisiler || {});
    // Üç sekme: senden beklenen · görseller · olanlar
    const gDallar = dallar.filter(d => d.gorseller && d.gorseller.length);
    const gSay = gDallar.reduce((n, d) => n + d.gorseller.filter(g => (g.zaman || d.zaman) >= sinir).length, 0) + y.gorseller.filter(g => g.zaman >= sinir).length;
    ust.sekmeler = [['bekleyen', `⚠️ Bekleyen${bekSay ? ` (${bekSay})` : ''}`], ['gorsel', `🖼️ Görseller${gSay ? ` (${gSay} yeni)` : ''}`], ['olan', '📜 Olanlar']];
    const s = u.sekme || 'bekleyen';
    if (s === 'bekleyen') ust.govde = `${bek || bos('Senden beklenen bir şey yok. 👍')}
      ${eskiDal.length ? `<details><summary>📦 Daha eski, birleşmemiş işler (${eskiDal.length})</summary>${eskiDal.map(d => dalKarti(t, d)).join('')}</details>` : ''}
      ${gSay ? `<button class="b tam" data-sekme="gorsel">🖼️ Yeni görselleri gör (${gSay})</button>` : ''}
      <button class="b tam" data-act="teslimYenileOzet">🔄 GitHub'ı şimdi kontrol et</button>`;
    else if (s === 'gorsel') {
      // Görselleri kaynağa göre topla; seçilen sürede değişenler "yeni", gerisi kapalı "daha eski" bölümünde
      const gruplar = [];
      for (const d of gDallar) gruplar.push({ ikon: '📤', ad: dalAdi(d.ad), alt: 'GitHub\'da, birleştirmeni bekliyor', url: g => `/api/proje/${encodeURIComponent(V.proje.id)}/gorsel?dal=${encodeURIComponent(d.dal)}&yol=${encodeURIComponent(g.yol)}`, liste: d.gorseller.map(g => typeof g === 'string' ? { yol: g, zaman: d.zaman } : g) });
      const pcK = {};
      for (const g of y.gorseller) { const k = g.yol.includes('/') ? g.yol.slice(0, g.yol.lastIndexOf('/')) : '.'; (pcK[k] = pcK[k] || []).push(g); }
      for (const [k, l] of Object.entries(pcK)) gruplar.push({ ikon: '💻', ad: k, alt: 'Bu PC\'de, henüz GitHub\'a gönderilmedi', url: g => `/api/proje/${encodeURIComponent(V.proje.id)}/yerel-gorsel?yol=${encodeURIComponent(g.yol)}`, liste: l });
      const bol = yeniMi => gruplar.map(gr => ({ ...gr, liste: gr.liste.filter(g => (g.zaman >= sinir) === yeniMi).sort((a, b) => b.zaman - a.zaman) })).filter(gr => gr.liste.length).sort((a, b) => b.liste[0].zaman - a.liste[0].zaman);
      const yeni = bol(true), eski = bol(false);
      const ciz = gr => kart(`<div class="satir"><div class="sol"><b>${gr.ikon} ${esc(gr.ad)}</b><small>${gr.alt} · ${gr.liste.length} görsel · en yenisi ${once(gr.liste[0].zaman)}</small></div></div>
        <div class="gorseller">${gr.liste.map(g => `<a href="${gr.url(g)}" target="_blank" rel="noopener" title="${esc(g.yol)}"><img loading="lazy" src="${gr.url(g)}" alt=""><span>${esc(g.yol.split('/').pop())} · ${once(g.zaman)}</span></a>`).join('')}</div>`);
      const yeniSay = yeni.reduce((n, g) => n + g.liste.length, 0), eskiSay = eski.reduce((n, g) => n + g.liste.length, 0);
      ust.govde = `${sure}
        <h4>🆕 Bu sürede yeni (${yeniSay})</h4><p class="not">En yeni en üstte. Seçili süre: ${ozetSaat >= 48 ? ozetSaat / 24 + ' gün' : ozetSaat + ' saat'}.</p>
        ${yeni.map(ciz).join('') || bos('Bu sürede yeni görsel yok. Süreyi uzatabilirsin.')}
        ${eskiSay ? `<details><summary>🗄️ Daha eski görseller (${eskiSay})</summary>${eski.map(ciz).join('')}</details>` : ''}
        <button class="b tam" data-act="ozetYenile">🔄 Yenile</button>`;
    }
    else ust.govde = `${sure}
      <h4>⏳ Şu an</h4>${o.calisiyor.map(x => isKart(x, x.durum === 'sirada' ? '🕒' : x.durum === 'duraklatildi' ? '⏸️' : '🟢')).join('') || bos('Şu an çalışan yok.')}
      ${o.sorunlu.length ? `<h4>❌ Yarım kalan / hata (${o.sorunlu.length})</h4>${o.sorunlu.map(x => isKart(x, '❌')).join('')}` : ''}
      <h4>✅ Bitenler (${o.biten.length})</h4>${kisi.length ? `<p class="not">${kisi.map(([k, n]) => `<b>${esc(k)}</b>: ${n} iş`).join(' · ')}</p>` : ''}${o.biten.map(x => isKart(x, '✅')).join('') || bos('Bu sürede biten iş yok.')}
      ${githubBolum(o.github, t)}
      ${o.cevaplar.length ? `<h4>💬 Son cevaplar</h4>${o.cevaplar.map(c => kart(`<div class="satir" data-ac="is" data-id="${c.id}"><div class="sol"><b>${esc(c.ad)}</b><small>${once(c.zaman)}</small></div><div class="sag">›</div></div><div class="ozetmetin">${esc(c.ozet)}</div>`)).join('')}` : ''}`;
    return ust;
  },
};

const dalAdi = a => String(a || '').replace(/^claude\//, '').replace(/[-_/]+/g, ' ');
// Birleşmeyi bekleyen bir dalın kartı (görselleri, notu, birleştir düğmesi)
function dalKarti(t, d, bekleyen) {
  const ana = String(t.ana || 'origin/main').replace(/^origin\//, '');
  const gorsel = yol => `/api/proje/${encodeURIComponent(V.proje.id)}/gorsel?dal=${encodeURIComponent(d.dal)}&yol=${encodeURIComponent(yol)}`;
  const gor = (bekleyen ? d.gorseller.slice(0, 4) : d.gorseller).map(g => g.yol || g);
  return kart(`<div class="satir"><div class="sol"><b>${bekleyen ? 'Birleştirmeni bekliyor: ' : ''}${esc(d.ad)}${d.cakisma ? ' ⚠️ çakışma var' : ''}</b><small>${once(d.zaman)} · ${esc(d.konu)}</small></div></div>
    ${d.cakisma ? '<div class="ozetmetin">Ana dalla çakışıyor. Yöneticiye "bu dalı ana dalla eşitle" de, sonra birleştir.</div>' : ''}
    ${d.not ? `<details class="dalnot"><summary>📝 Bu işin notu</summary><pre>${esc(d.not)}</pre></details>` : ''}
    ${gor.length ? `<div class="gorseller">${gor.map(yol => `<a href="${gorsel(yol)}" target="_blank" rel="noopener" title="${esc(yol)}"><img loading="lazy" src="${gorsel(yol)}" alt="${esc(yol.split('/').pop())}"><span>${esc(yol.split('/').pop())}</span></a>`).join('')}</div>${d.gorselToplam > gor.length ? `<div class="mini">+${d.gorselToplam - gor.length} görsel daha (GitHub'da)</div>` : ''}` : ''}
    ${t.github ? `<div class="dugmeler"><a class="b kucuk ana" href="${esc(t.github)}/compare/${encodeURI(ana)}...${encodeURI(d.ad)}" target="_blank" rel="noopener">GitHub'da aç · birleştir</a></div>` : ''}`, bekleyen ? 'class="kart onay"' : '');
}
function pcGorselKartlari(y) {
  const gorsel = yol => `/api/proje/${encodeURIComponent(V.proje.id)}/yerel-gorsel?yol=${encodeURIComponent(yol)}`;
  const gruplar = {};
  for (const g of (y.gorseller || [])) { const k = g.yol.includes('/') ? g.yol.slice(0, g.yol.lastIndexOf('/')) : '.'; (gruplar[k] = gruplar[k] || []).push(g); }
  return Object.entries(gruplar).map(([k, l]) => kart(`<div class="satir"><div class="sol"><b>📁 ${esc(k)}</b><small>${once(l[0].zaman)} · ${l.length} görsel</small></div></div>
    <div class="gorseller">${l.map(g => `<a href="${gorsel(g.yol)}" target="_blank" rel="noopener" title="${esc(g.yol)}"><img loading="lazy" src="${gorsel(g.yol)}" alt="${esc(g.yol.split('/').pop())}"><span>${esc(g.yol.split('/').pop())}</span></a>`).join('')}</div>`)).join('') || bos(`Son ${y.gun || 3} günde bu PC'de yeni görsel oluşmamış.`);
}

// ---------- Bildirimler ----------
// ---------- Kullanım: abonelik sınırından ne kadar kaldı + token ortalamaları ----------
let KUL = null;
const kulRenk = kalan => kalan <= 15 ? '#dc2626' : kalan <= 40 ? '#f59e0b' : '#16a34a';
const kalanSure = t => { if (!t) return ''; const dk = Math.max(0, Math.round((t - Date.now()) / 60e3)); return dk >= 1440 ? `${Math.floor(dk / 1440)} gün ${Math.floor(dk % 1440 / 60)} sa` : dk >= 60 ? `${Math.floor(dk / 60)} sa ${dk % 60} dk` : `${dk} dk`; };
async function kullanimYukle() {
  try { KUL = await api('/api/kullanim'); } catch { return; }
  // Üstte hangisi daha azsa o görünür (5 saatlik ya da haftalık): asıl sınırlayan odur
  const h = $('#kulHap'), s = KUL.sinir || {}, adaylar = [['5 saatlik', s.bes], ['Haftalık', s.hafta]].filter(x => x[1]);
  if (!adaylar.length) { h.hidden = true; return; }
  const [ad, w] = adaylar.sort((a, b) => b[1].kullanilan - a[1].kullanilan)[0], kalan = 100 - w.kullanilan;
  h.hidden = false; h.querySelector('b').textContent = `%${kalan}`;
  h.style.setProperty('--kul', kulRenk(kalan)); h.querySelector('.cubuk i').style.width = kalan + '%';
  h.title = `${ad} sınırdan %${kalan} kaldı`;
  if (yigin.length && yigin[yigin.length - 1].ad === 'kullanim') panelCiz(false);
}
setInterval(kullanimYukle, 120e3); setTimeout(kullanimYukle, 1500);
$('#kulHap').onclick = () => ac('kullanim', null, true);

PANEL.kullanim = {
  ciz() {
    const k = KUL;
    if (!k) return { baslik: '⚡ Kullanım', govde: bos('Yükleniyor…') };
    const s = k.sinir || {}, t = k.token;
    const pen = (ad, w, kalanTok) => w ? kart(`<div class="satir"><div class="sol"><b>${ad}: %${100 - w.kullanilan} kaldı</b><small>%${w.kullanilan} kullanıldı${w.sifirlanma ? ` · ${kalanSure(w.sifirlanma)} sonra sıfırlanır` : ''}</small></div></div>
      <div class="kulbar"><i style="width:${100 - w.kullanilan}%;background:${kulRenk(100 - w.kullanilan)}"></i></div>
      ${kalanTok ? `<p class="not">Kalan ≈ ${tok(kalanTok)} token (kaba tahmin)</p>` : ''}`) : '';
    const sinirVar = s.bes || s.hafta;
    return {
      baslik: '⚡ Kullanım', alt: 'Claude aboneliğinin sınırları ve ofisteki işlerin harcaması',
      govde: `<h4>🔋 Kalan</h4>
        ${sinirVar ? pen('5 saatlik pencere', s.bes, k.kalanTahmin.besSaat) + pen('Haftalık', s.hafta, k.kalanTahmin.hafta) + (s.haftaOpus ? pen('Haftalık (Opus)', s.haftaOpus) : '') + (s.haftaSonnet ? pen('Haftalık (Sonnet)', s.haftaSonnet) : '')
          : bos('Sınır bilgisi okunamadı. Bir iş çalıştırınca ya da Claude Code\'a tekrar giriş yapınca gelir.')}
        ${sinirVar && k.sinir.kaynak === 'is' ? '<p class="not">Bilgi, son çalışan işten geldi; birkaç dakika eski olabilir.</p>' : ''}
        <h4>📊 Ofisteki işlerin harcaması</h4>
        <div class="kulsayi">
          <div><b>${tok(t.isBasiOrtalama)}</b><small>iş başına ortalama token (7 gün)</small></div>
          <div><b>${tok(t.besSaat)}</b><small>son 5 saat · ${t.besSaatIs} iş</small></div>
          <div><b>${tok(t.gun)}</b><small>son 24 saat · ${t.gunIs} iş</small></div>
          <div><b>${tok(t.hafta)}</b><small>son 7 gün · ${t.haftaIs} iş</small></div>
        </div>
        ${k.kalanIsTahmin.besSaat ? `<p class="not">Bu hızla 5 saatlik pencerede yaklaşık <b>${k.kalanIsTahmin.besSaat} iş</b> daha yapılabilir.</p>` : ''}
        <p class="not">Yüzdeler Claude'un kendi sayacından gelir; bulutta ve telefonda yaptıkların da buna dahil. Token sayıları ve tahminler ise sadece ofisteki işlerden hesaplanır.</p>
        <button class="b tam" data-act="kullanimYenile">🔄 Yenile</button>`,
    };
  },
};

PANEL.bildirimler = {
  ciz() {
    const ik = { onay: '⚠️', hata: '🔴', tamam: '✅', inceleme: '🟡', rapor: '📋', son_tarih: '⏰', bilgi: '🔄', uyari: '⚠️' };
    return {
      baslik: '🔔 Bildirimler',
      govde: V.bildirimler.map(b => { const h = typeof b.hedef === 'string' ? JSON.parse(b.hedef || '{}') : (b.hedef || {}); return satir(`${ik[b.tur] || '•'} <b>${esc(b.baslik)}</b><small>${once(b.zaman)}${b.metin ? ' · ' + esc(b.metin.slice(0, 90)) : ''}</small>`, b.okundu ? '' : '<span class="yeni"></span>', `data-act="bildirim" data-id="${b.id}" data-h='${esc(JSON.stringify(h))}'`); }).join('') || bos('Bildirim yok.'),
      eylem: V.okunmamis ? `<button class="b" data-act="hepsiOkundu">Hepsini okundu say</button>` : '',
    };
  },
};

// ---------- Onaylar ----------
PANEL.onaylar = {
  nav: 'ozet',
  yukle: async () => {
    const [t, y] = await Promise.all([api(`/api/proje/${V.proje.id}/teslimler`).catch(() => null), api(`/api/proje/${V.proje.id}/yerel-gorseller`).catch(() => null)]);
    return { ...(t || {}), yuklendi: !!t, yerel: y };
  },
  ciz(u) {
    if (!u.sekme) u.sekme = u.arg === 'github' ? 'github' : u.arg === 'pc' ? 'pc' : 'izin';
    const s = u.sekme;
    const t = u.veri || {};
    const ust = { baslik: '⚠️ Onay bekleyenler', alt: s === 'github' ? 'GitHub\'da birleştirilmeyi bekleyen işler' : 'Riskli işlemler senin iznini bekler', sekmeler: [['izin', 'İzinler' + (V.onaylar.length ? ` (${V.onaylar.length})` : '')], ['github', '📦 GitHub' + (t.dallar && t.dallar.length ? ` (${t.dallar.length})` : '')], ['pc', '🖼️ PC' + (t.yerel && t.yerel.gorseller.length ? ` (${t.yerel.gorseller.length})` : '')]] };
    if (s === 'izin') {
      ust.govde = V.onaylar.map(onayKarti).join('') || bos('Bekleyen onay yok. 👍') + (V.gorevler.some(g => g.durum === 'inceleme') ? `<h4>İncelemeni bekleyen görevler</h4>${V.gorevler.filter(g => g.durum === 'inceleme').map(gorevSatiri).join('')}` : '');
      return ust;
    }
    if (!u.veri) { ust.govde = bos('Yükleniyor…'); return ust; }
    if (s === 'pc') {
      const y = t.yerel || { gorseller: [] };
      const gorsel = yol => `/api/proje/${encodeURIComponent(V.proje.id)}/yerel-gorsel?yol=${encodeURIComponent(yol)}`;
      const gruplar = {};
      for (const g of y.gorseller) { const k = g.yol.includes('/') ? g.yol.slice(0, g.yol.lastIndexOf('/')) : '.'; (gruplar[k] = gruplar[k] || []).push(g); }
      ust.alt = 'Bu PC\'de yeni üretilmiş görseller';
      ust.govde = `<p class="not">Son ${y.gun || 3} günde bu bilgisayarda oluşan görseller (GitHub'a gönderilmemiş olanlar dahil). En yeni üstte. Görsele dokununca büyür.</p>
        <button class="b tam" data-act="pcGorselYenile">🔄 Yenile</button>
        ${Object.entries(gruplar).map(([k, l]) => kart(`<div class="satir"><div class="sol"><b>📁 ${esc(k)}</b><small>${once(l[0].zaman)} · ${l.length} görsel</small></div></div>
          <div class="gorseller">${l.map(g => `<a href="${gorsel(g.yol)}" target="_blank" rel="noopener" title="${esc(g.yol)}"><img loading="lazy" src="${gorsel(g.yol)}" alt="${esc(g.yol.split('/').pop())}"><span>${esc(g.yol.split('/').pop())}</span></a>`).join('')}</div>`)).join('') || bos('Son günlerde bu PC\'de yeni görsel oluşmamış.')}`;
      return ust;
    }
    if (!t.git) { ust.govde = bos('Bu projenin klasörü bir GitHub projesi değil. Proje ayarlarından GitHub\'dan indirdiğin klasörü seç.'); return ust; }
    const ana = String(t.ana || 'origin/main').replace(/^origin\//, '');
    const kartDal = d => {
      const gorsel = y => `/api/proje/${encodeURIComponent(V.proje.id)}/gorsel?dal=${encodeURIComponent(d.dal)}&yol=${encodeURIComponent(y)}`;
      return kart(`<div class="satir"><div class="sol"><b>${esc(d.ad)}</b><small>${once(d.zaman)} · ${esc(d.konu)}</small></div></div>
        <div class="mini">${d.commit} değişiklik kaydı · ${d.dosyaSayisi} dosya${d.gorselToplam ? ` · ${d.gorselToplam} görsel` : ''}</div>
        ${d.not ? `<details class="dalnot"><summary>📝 Bu işin notu</summary><pre>${esc(d.not)}</pre></details>` : ''}
        ${d.gorseller.length ? `<div class="gorseller">${d.gorseller.map(g => g.yol || g).map(y => `<a href="${gorsel(y)}" target="_blank" rel="noopener" title="${esc(y)}"><img loading="lazy" src="${gorsel(y)}" alt="${esc(y.split('/').pop())}"><span>${esc(y.split('/').pop())}</span></a>`).join('')}</div>` : ''}
        ${t.github ? `<div class="dugmeler"><a class="b kucuk" href="${esc(t.github)}/compare/${encodeURI(ana)}...${encodeURI(d.ad)}" target="_blank" rel="noopener">GitHub'da aç · birleştir</a></div>` : ''}`);
    };
    const sinir = Date.now() - 14 * 864e5;
    const yeni = t.dallar.filter(d => d.zaman >= sinir), eski = t.dallar.filter(d => d.zaman < sinir);
    ust.govde = `<p class="not">Ana dala (${esc(ana)}) henüz birleştirilmemiş dallar. Görsele dokununca büyür. Onaylamak için "GitHub'da aç" → PR oluştur / birleştir. ${t.zaman ? 'Son kontrol: ' + once(t.zaman) : ''}</p>
      <button class="b tam" data-act="teslimYenile">🔄 GitHub'dan yenile</button>
      ${yeni.map(kartDal).join('') || bos('Son 2 haftada bekleyen dal yok. 👍')}
      ${eski.length ? `<details><summary>Daha eski ${eski.length} dal</summary>${eski.map(kartDal).join('')}</details>` : ''}`;
    return ust;
  },
};

// ---------- Telefona bağla ----------
PANEL.telefon = {
  canli: false,
  yukle: () => DENEME ? Promise.resolve({ deneme: true }) : fetch('/api/erisim').then(r => r.status === 403 ? { uzak: true } : r.json()),
  ciz(u) {
    const e = u.veri;
    let g;
    if (!e) g = bos('Yükleniyor…');
    else if (e.deneme) g = kart('Bu bir deneme ekranı. Gerçek ofisi bilgisayarına kurunca telefondan buradan bağlanırsın.');
    else if (e.uzak) g = kart('✅ Zaten uzaktan bağlısın. QR kodu sadece ofisin çalıştığı bilgisayarda görünür.');
    else if (!e.acik) g = kart(`Telefondan erişim kapalı. Açmak için bilgisayarda <code>kurulum</code> dosyasını tekrar çalıştır veya <code>ayarlar.json</code> içinde <code>"telefondanErisim": true</code> yap ve ofisi yeniden başlat.`);
    else g = `${e.adresler.map((a, i) => kart(`<b>${a.tailscale ? '🌍 Her yerden (Tailscale)' : '🏠 Ev / ofis Wi-Fi’ı'}</b><small>${esc(a.ad)}</small><div class="qr" data-qr="${esc(a.url)}"></div><code class="kucuk">${esc(a.url)}</code>`)).join('')}
      <p class="not">1) Telefon aynı Wi-Fi’da olsun (veya ikisinde de Tailscale açık olsun). 2) Kamerayla QR’ı okut. 3) Açılan sayfada Paylaş → <b>Ana Ekrana Ekle</b>. Artık uygulama gibi açılır.</p>
      ${e.ntfy ? '' : kart('📱 Anlık bildirim almak istersen: telefona <b>ntfy</b> uygulamasını kur, BENİOKU’daki adımları izle.')}`;
    return { baslik: '📱 Telefona bağla', govde: g };
  },
};

// ---------- Daha fazla menüsü ----------
PANEL.menu = {
  nav: 'menu',
  ciz() {
    const m = [['komuta', '📊', 'Komuta merkezi', 'Tüm projelerin özeti'], ['projeler', '🗂️', 'Projeler', 'Proje değiştir, yeni proje'], ['departmanlar', '🏢', 'Departmanlar', 'Odalar ve ekipler'], ['ajan:main', '★', 'Genel Yönetici', 'Rapor, talimat, zamanlama'], ['toplanti', '🤝', 'Toplantı odası', ''], ['gorevler', '📌', 'Görev listesi', 'Elle verilen görevler, iş akışları'], ['bildirimler', '🔔', 'Bildirimler', V.okunmamis ? V.okunmamis + ' okunmamış' : ''], ['ayarlar', '⚙️', 'Proje ayarları', 'İzinler, klasör, talimat'], ['telefon', '📱', 'Telefona bağla', 'QR kod']];
    return {
      baslik: 'Menü', alt: esc(V.kullanici || ''),
      govde: m.map(([k, i, t, s]) => satir(`<span class="ikon">${i}</span><b>${t}</b>${s ? `<small>${esc(s)}</small>` : ''}`, '›', `data-ac="${k}"`)).join('')
        + `<h4>Görünüm</h4><div class="dugmeler"><button class="b kucuk" data-act="kamera">🎯 Kamerayı sıfırla</button><button class="b kucuk" data-act="etiket">🏷️ ${etiketModu === 'hepsi' ? 'Sadece çalışanların adı' : 'Tüm adları göster'}</button></div>`,
    };
  },
};
let etiketModu = 'hepsi';
try { etiketModu = localStorage.getItem('ofisEtiket') || 'hepsi'; } catch {}
sahne.etiketler(etiketModu);

/* ================= basit markdown ================= */
function md(s) {
  let h = esc(s);
  h = h.replace(/```[\s\S]*?```/g, m => `<pre>${m.slice(3, -3).replace(/^\w*\n/, '')}</pre>`);
  h = h.replace(/^### (.*)$/gm, '<h5>$1</h5>').replace(/^## (.*)$/gm, '<h4>$1</h4>').replace(/^# (.*)$/gm, '<h4>$1</h4>');
  h = h.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/`([^`\n]+)`/g, '<code>$1</code>');
  h = h.replace(/^\s*[-*] (.*)$/gm, '<li>$1</li>').replace(/(<li>.*<\/li>\n?)+/g, m => `<ul>${m}</ul>`);
  h = h.replace(/^\|(.+)\|$/gm, (m, r) => /^[\s|:-]+$/.test(r) ? '' : `<tr>${r.split('|').map(c => `<td>${c.trim()}</td>`).join('')}</tr>`).replace(/(<tr>.*<\/tr>\n?)+/g, m => `<table>${m}</table>`);
  return h.replace(/\n{2,}/g, '<br><br>').replace(/\n/g, '<br>');
}

/* ================= olaylar ================= */
document.addEventListener('click', async e => {
  const t = e.target.closest('[data-ac],[data-act],[data-sekme],[data-onay],[data-nav]');
  if (!t) return;
  if (t.dataset.sekme && !t.closest('form')) { const u = yigin[yigin.length - 1]; if (u) { u.sekme = t.dataset.sekme; panelCiz(false); $('#panelGovde').scrollTop = 0; } return; }
  if (t.dataset.nav) {
    const k = t.dataset.nav;
    if (k === 'ofis') { paneliKapat(); return; }
    const ad = { ozet: 'ozet', gorev: 'gorevler', ekip: 'ekip', onay: 'onaylar', menu: 'menu' }[k];
    if (yigin.length === 1 && yigin[0].ad === ad) return paneliKapat();
    return ac(ad, null, true);
  }
  if (t.dataset.onay) {
    t.disabled = true;
    await api('/api/onay/' + t.dataset.onay, { karar: t.dataset.karar, hep: !!t.dataset.hep }).catch(() => {});
    toast(t.dataset.karar === 'izin' ? (t.dataset.hep ? 'İzin verildi; bu projede artık sormayacak' : 'İzin verildi') : 'Reddedildi');
    return;
  }
  if (t.dataset.ac) {
    let [ad, arg] = t.dataset.ac.split(':');
    arg = arg ?? t.dataset.id ?? null;
    if (ad === 'ajan' || ad === 'oda') { secim = ad === 'ajan' ? { tur: 'ajan', id: arg } : { tur: 'oda', oda: Number(arg) }; sahne.odakla(secim); sahneGuncelle(); }
    if (ad === 'toplanti') sahne.odakla({ tur: 'toplanti' });
    ac(ad, arg, !!t.closest('#panelMenu'));
    return;
  }
  const a = t.dataset.act, id = t.dataset.id;
  try {
    switch (a) {
      case 'duraklat': await api(`/api/ajan/${encodeURIComponent(id)}/duraklat`, { duraklat: t.dataset.d === '1' }); toast(t.dataset.d === '1' ? 'Duraklatıldı. Yeni iş almaz, sürdürdüğü iş beklemeye alınır.' : 'Devam ediyor'); break;
      case 'cikar': if (confirm('Bu çalışan bu projeden çıkarılsın mı? Geçmişi silinmez.')) { await api(`/api/ajan/${encodeURIComponent(id)}/cikar`, { proje: V.proje.id }); toast('Projeden çıkarıldı'); paneliKapat(); } break;
      case 'sil': {
        const y = prompt(`"${t.dataset.ad}" kalıcı olarak kaldırılacak. Ajan dosyası çöp klasörüne taşınır, geçmişi kalır.\n\nOnaylamak için adını aynen yaz:`);
        if (y === null) break;
        await api(`/api/ajan/${encodeURIComponent(id)}/sil`, { onay: y }); toast('Kaldırıldı'); paneliKapat(); break;
      }
      case 'projeyeAl': await api(`/api/ajan/${encodeURIComponent(id)}/ata`, { proje: V.proje.id }); toast('Projeye alındı'); break;
      case 'masayaAl': await api(`/api/ajan/${encodeURIComponent(id)}/ata`, { proje: V.proje.id, departman: t.dataset.dep, masa: Number(t.dataset.masa) }); toast('Masaya oturdu'); paneliKapat(); break;
      case 'masaTasi': await api('/api/masa', { proje: V.proje.id, ajan: id, departman: t.dataset.dep, masa: Number(t.dataset.masa) }); toast('Taşındı'); paneliKapat(); break;
      case 'hizliRapor': { const c = await api('/api/is', { proje: V.proje.id, tur: 'ofis', periyot: 'bugun' }); ac('is', c.id); break; }
      case 'zamanlamaAc': await api('/api/zamanlama/' + id, { aktif: t.checked }); break;
      case 'zamanlamaCalistir': { const c = await api(`/api/zamanlama/${id}/calistir`, {}); ac('is', c.id); break; }
      case 'zamanlamaSil': if (confirm('Bu zamanlama silinsin mi?')) await api('/api/zamanlama/' + id, undefined, 'DELETE'); break;
      case 'gorevOnayla': await api(`/api/gorev/${id}/onayla`, {}); toast('Onaylandı'); break;
      case 'geriGonder': { const n = document.querySelector('[data-form="geriNot"] textarea'); await api(`/api/gorev/${id}/geri`, { not: n ? n.value : '' }); toast('Geri gönderildi, yeniden çalışacak'); break; }
      case 'gorevCalistir': await api(`/api/gorev/${id}/calistir`, {}); toast('Başladı'); break;
      case 'gorevIptal': if (confirm('Görev iptal edilsin mi?')) { await api(`/api/gorev/${id}/iptal`, {}); toast('İptal edildi'); } break;
      case 'isDuraklat': await api(`/api/is/${id}/duraklat`, {}); toast('Duraklatıldı'); yenile(); break;
      case 'isDevam': await api(`/api/is/${id}/devam`, {}); toast('Kaldığı yerden devam ediyor'); yenile(); break;
      case 'isIptal': if (confirm('İş durdurulsun mu?')) { await api(`/api/is/${id}/iptal`, {}); toast('Durduruldu'); yenile(); } break;
      case 'isTekrar': { const c = await api(`/api/is/${id}/tekrar`, {}); toast('Yeniden başladı'); yigin.pop(); ac('is', c.id); break; }
      case 'pcGorselYenile': { const u = yigin[yigin.length - 1]; u.veri = { ...(u.veri || {}), yerel: await api(`/api/proje/${V.proje.id}/yerel-gorseller`) }; u.sekme = 'pc'; panelCiz(false); break; }
      case 'ozetYenile': { const u = yigin[yigin.length - 1]; u.veri = await PANEL.ozet.yukle(); panelCiz(false); break; }
      case 'teslimYenileOzet': { toast('GitHub kontrol ediliyor…'); await api(`/api/proje/${V.proje.id}/teslimler?yenile=1`).catch(() => {}); const u = yigin[yigin.length - 1]; u.veri = await PANEL.ozet.yukle(); panelCiz(false); toast('Güncel'); break; }
      case 'beklenenKapat': { await api(`/api/is/${id}/beklenen-kapat`, {}); const u = yigin[yigin.length - 1]; u.veri = await PANEL.ozet.yukle(); panelCiz(false); break; }
      case 'ozetSure': { ozetSaat = Number(id) || 24; try { localStorage.setItem('ozetSaat', ozetSaat); } catch {} const u = yigin[yigin.length - 1]; u.veri = await PANEL.ozet.yukle(); panelCiz(false); break; }
      case 'teslimYenile': { const u = yigin[yigin.length - 1]; toast('GitHub kontrol ediliyor…'); u.veri = { ...(await api(`/api/proje/${V.proje.id}/teslimler?yenile=1`)), yerel: u.veri && u.veri.yerel }; u.sekme = 'github'; panelCiz(false); break; }
      case 'planUygula': { const r = await api(`/api/is/${id}/uygula`, {}); alert(r.sonuc.map(x => x.split('|')[0]).join('\n')); yenile(); break; }
      case 'adimEkle': { const u = yigin[yigin.length - 1]; const f = t.closest('form'); const eski = formVeri(f); u.adim = (u.adim || 3) + 1; panelCiz(false); const yf = $('#panelGovde form'); for (const [k, v] of Object.entries(eski)) { const el = yf.elements[k]; if (el) el.type === 'checkbox' ? el.checked = v : el.value = v; } break; }
      case 'sablonSec': { const u = yigin[yigin.length - 1]; u.sablon = t.dataset.kod; u.adim2 = true; panelCiz(true); break; }
      case 'departmanSil': if (confirm(`"${t.dataset.ad}" departmanı kaldırılsın mı?`)) { await api('/api/departman/' + id, undefined, 'DELETE'); toast('Kaldırıldı'); paneliKapat(); } break;
      case 'projeSec': projeDegis(id); toast('Proje açıldı'); break;
      case 'markaRenkOto': markaYenile(await api(`/api/proje/${V.proje.id}/marka`, { renk: '' })); toast('Renk logodan alınacak'); break;
      case 'markaLogoSil': markaYenile(await api(`/api/proje/${V.proje.id}/marka`, { logo: '' })); toast('Klasördeki logo kullanılacak'); break;
      case 'kullanimYenile': await kullanimYukle(); panelCiz(false); break;
      case 'yilbasi': try { localStorage.setItem('yilbasi', id); } catch {} sahne.temaYenile(); panelCiz(false); break;
      case 'varsayilan': await api(`/api/proje/${V.proje.id}/varsayilan`, {}); toast('Açılış projesi yapıldı'); break;
      case 'bildirim': {
        await api(`/api/bildirim/${id}/oku`, {}).catch(() => {});
        const h = JSON.parse(t.dataset.h || '{}');
        if (h.proje && h.proje !== V.proje.id) projeDegis(h.proje);
        if (h.gorev) ac('gorev', h.gorev); else if (h.is) ac('is', h.is); else if (h.onay) ac('onaylar');
        break;
      }
      case 'hepsiOkundu': for (const b of V.bildirimler.filter(b => !b.okundu)) await api(`/api/bildirim/${b.id}/oku`, {}).catch(() => {}); break;
      case 'kamera': sahne.sifirla(); paneliKapat(); break;
      case 'etiket': etiketModu = etiketModu === 'hepsi' ? 'calisanlar' : 'hepsi'; try { localStorage.setItem('ofisEtiket', etiketModu); } catch {} sahne.etiketler(etiketModu); panelCiz(false); break;
    }
  } catch (er) { if (er.message !== 'deneme') console.warn(er); }
});
function yenile() { const u = yigin[yigin.length - 1]; if (u) { if (PANEL[u.ad].yukle) PANEL[u.ad].yukle(u).then(v => { u.veri = v; panelCiz(false); }); } }

document.addEventListener('change', async e => {
  const dg = e.target.dataset.degis;
  if (dg === 'markaRenk') { try { markaYenile(await api(`/api/proje/${V.proje.id}/marka`, { renk: e.target.value })); toast('Renk kaydedildi'); } catch (er) { toast(er.message, true); } return; }
  if (dg === 'markaLogo') {
    const d = e.target.files && e.target.files[0]; if (!d) return;
    if (d.size > 1e6) { toast('Logo en fazla 1 MB olmalı', true); return; }
    const veri = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(d); });
    try { markaYenile(await api(`/api/proje/${V.proje.id}/marka`, { logo: veri })); toast('Logo kaydedildi'); } catch (er) { toast(er.message, true); }
    return;
  }
  if (e.target.dataset.degis === 'zamanTur') { const f = e.target.closest('form'); f.querySelector('.zamanTalimat').hidden = e.target.value === 'ofis'; }
});

document.addEventListener('submit', async e => {
  const f = e.target.closest('form[data-form]'); if (!f) return;
  e.preventDefault();
  const o = formVeri(f), id = f.dataset.id, P = V.proje.id;
  const btn = f.querySelector('button:not([type=button])'); if (btn) btn.disabled = true;
  try {
    switch (f.dataset.form) {
      case 'ajanGorev': { const g = await api('/api/gorev', { proje: P, ajan: id, baslik: o.aciklama.split('\n')[0].slice(0, 80), aciklama: o.aciklama, oncelik: o.oncelik, son_tarih: o.son_tarih, beklenen_cikti: o.beklenen_cikti, onay_gerekli: o.onay_gerekli, baslat: true }); toast('Görev verildi'); ac('gorev', g.id); break; }
      case 'depGorev': { const g = await api('/api/gorev', { proje: P, departman: id, baslik: o.aciklama.split('\n')[0].slice(0, 80), aciklama: o.aciklama, oncelik: o.oncelik, son_tarih: o.son_tarih, baslat: true }); toast('Departmana verildi'); ac('gorev', g.id); break; }
      case 'gorev': { const g = await api('/api/gorev', { proje: P, ...o, bagimliliklar: o.bagimlilik ? [o.bagimlilik] : [] }); toast('Görev oluşturuldu'); ac('gorev', g.id); break; }
      case 'ajanProfil': await api('/api/ajan/' + encodeURIComponent(id), o); toast('Kaydedildi'); yenile(); break;
      case 'ajanIzin': await api(`/api/ajan/${encodeURIComponent(id)}/izin`, { proje: P, izinler: izinOku(o) }); toast('İzinler kaydedildi'); break;
      case 'masa': await api('/api/masa', { proje: P, ajan: id, departman: o.departman, masa: Number(o.masa) - 1 }); toast('Taşındı'); break;
      case 'hizliRapor': { const c = await api('/api/is', { proje: P, tur: 'ofis', periyot: o.periyot }); ac('is', c.id); break; }
      case 'aiRapor': { const c = await api('/api/is', { proje: P, tur: 'rapor', talimat: o.talimat || 'Ofisin genel durumunu raporla: kim ne yaptı, ne bitti, ne takıldı, ne önerirsin?' }); toast('Rapor isteği yöneticiye gitti'); ac('is', c.id); break; }
      case 'talimat': { const c = await api('/api/is', { proje: P, tur: 'gorev', talimat: o.talimat, hedef: o.hedef }); toast('Talimat verildi'); ac('is', c.id); break; }
      case 'zamanlama': await api('/api/zamanlama', { proje: P, ...o, dakika: Number(o.dakika), gun: Number(o.gun), ad: o.ad || TUR_ADI[o.tur] }); toast('Zamanlama eklendi'); f.reset(); break;
      case 'toplanti': { if (!(o.katilimcilar || []).length) { toast('En az bir kişi seç', true); break; } await api('/api/toplanti', { proje: P, amac: o.amac, katilimcilar: o.katilimcilar }); toast('Toplantı başladı'); sahne.odakla({ tur: 'toplanti' }); break; }
      case 'akis': {
        const adimlar = []; for (let i = 0; i < 20; i++) if (o['ajan' + i] && (o['talimat' + i] || '').trim()) adimlar.push({ ajan: o['ajan' + i], talimat: o['talimat' + i], onay: !!o['onay' + i] });
        const a = await api('/api/akis', { proje: P, ad: o.ad, amac: o.amac, adimlar }); toast('İş akışı başladı'); ac('gorev', a.gorev_id, true); break;
      }
      case 'yeniAjan': {
        const a = await api('/api/ajan', { ...o, proje: P, sablon: f.dataset.sablon, masa: o.masa ? Number(o.masa) - 1 : undefined, izinler: izinOku(o), talimat: o.talimat || undefined });
        toast(a.ad + ' ofise katıldı'); secim = { tur: 'ajan', id: a.id }; ac('ajan', a.id, true); setTimeout(() => sahne.odakla(secim), 400); break;
      }
      case 'departmanKur': { const d = await api('/api/departman', { proje: P, ad: o.ad, aciklama: o.aciklama }); if (f.dataset.oda !== undefined && d.oda !== Number(f.dataset.oda)) await api('/api/departman/' + d.id, { oda: Number(f.dataset.oda) }).catch(() => {}); toast('Departman kuruldu'); break; }
      case 'departmanDuzenle': await api('/api/departman/' + id, { ad: o.ad, aciklama: o.aciklama, oda: Number(o.oda) }); toast('Kaydedildi'); break;
      case 'projeYeni': { const p = await api('/api/proje', { ...o, departmanlar: o.departmanlar.split(',').map(s => s.trim()).filter(Boolean) }); toast('Proje oluşturuldu'); projeDegis(p.id); break; }
      case 'projeAyar': await api('/api/proje/' + P, { ...o, izinler: izinOku(o), ek_klasorler: o.ek_klasorler.split('\n').map(s => s.trim()).filter(Boolean) }); toast('Kaydedildi'); break;
    }
  } catch (er) { if (er.message !== 'deneme') console.warn(er); }
  finally { if (btn) btn.disabled = false; }
});

// QR kodları panel çizildikten sonra üret
new MutationObserver(() => {
  for (const el of document.querySelectorAll('[data-qr]:not([data-ok])')) {
    el.dataset.ok = 1;
    if (!window.qrcode) continue;
    const q = window.qrcode(0, 'M'); q.addData(el.dataset.qr); q.make();
    el.innerHTML = q.createSvgTag({ cellSize: 5, margin: 2, scalable: true });
  }
}).observe(document.getElementById('panelGovde'), { childList: true, subtree: true });

/* ================= komut çubuğu ================= */
function baglamCipi() {
  const c = $('#komutCip');
  let yazi = '';
  if (secim && secim.tur === 'ajan' && secim.id !== 'main') yazi = '→ ' + ajanAd(secim.id);
  else if (secim && secim.tur === 'oda') { const d = V.proje.departmanlar.find(x => x.oda === secim.oda); if (d) yazi = '→ ' + d.ad; }
  c.hidden = !yazi; c.querySelector('span').textContent = yazi;
  $('#komut').placeholder = yazi ? 'Ne yapsın?' : 'Yöneticiye yaz: “2 yeni çalışan ekle”, “rapor ver”…';
}
$('#komutCip button').onclick = () => { secim = null; baglamCipi(); sahneGuncelle(); };
$('#komutForm').onsubmit = async e => {
  e.preventDefault();
  const metin = $('#komut').value.trim(); if (!metin) return;
  const b = { proje: V.proje.id, metin };
  if (secim && secim.tur === 'ajan' && secim.id !== 'main') b.ajan = secim.id;
  else if (secim && secim.tur === 'oda') { const d = V.proje.departmanlar.find(x => x.oda === secim.oda); if (d) b.departman = d.id; }
  $('#komut').disabled = true;
  try {
    const r = await api('/api/komut', b);
    $('#komut').value = ''; $('#komut').blur();
    if (r.tur === 'plan') { toast('Yönetici planlıyor; plan hazır olunca onayına gelecek'); ac('is', r.is.id, true); }
    else { toast('Görev verildi'); ac('gorev', r.gorev.id, true); }
  } catch {} finally { $('#komut').disabled = false; }
};

/* ================= üst çubuk ================= */
$('#projeDugme').onclick = () => {
  const m = $('#projeMenu');
  if (!m.hidden) { m.hidden = true; return; }
  m.innerHTML = V.projeler.map(p => `<button data-proje="${p.id}" class="${p.id === V.proje.id ? 'sec' : ''}">${esc(p.ad)}<small>${esc(p.kategori || '')}</small></button>`).join('') + `<button data-ac="projeler" class="ekle">Tüm projeler / yeni proje</button>`;
  m.hidden = false;
};
$('#projeMenu').addEventListener('click', e => { const b = e.target.closest('[data-proje]'); if (b) projeDegis(b.dataset.proje); $('#projeMenu').hidden = true; });
document.addEventListener('pointerdown', e => { if (!e.target.closest('#projeMenu,#projeDugme')) $('#projeMenu').hidden = true; });
$('#zil').onclick = () => ac('bildirimler', null, true);
$('#onayHap').onclick = () => ac('ozet', null, true);
$('#panelKapat').onclick = paneliKapat;
$('#panelGeri').onclick = geri;
$('#gezinme').onclick = e => {
  const g = e.target.closest('[data-gez]'); if (!g) return;
  ({ yakin: () => sahne.yakinlas(1.25), uzak: () => sahne.yakinlas(0.8), sol: () => sahne.dondur(Math.PI / 8), sag: () => sahne.dondur(-Math.PI / 8), ev: () => sahne.sifirla() })[g.dataset.gez]();
};
$('#panelTutamak').onclick = () => document.body.classList.toggle('panel-buyuk');
// Telefonda paneli aşağı çekerek kapat
(() => {
  let y0 = null;
  const h = $('#panelBas');
  h.addEventListener('touchstart', e => { y0 = e.touches[0].clientY; }, { passive: true });
  h.addEventListener('touchend', e => {
    if (y0 == null) return; const dy = e.changedTouches[0].clientY - y0; y0 = null;
    if (dy > 70) { if (document.body.classList.contains('panel-buyuk')) document.body.classList.remove('panel-buyuk'); else paneliKapat(); }
    else if (dy < -50) document.body.classList.add('panel-buyuk');
  });
})();
addEventListener('keydown', e => { if (e.key === 'Escape') { if (yigin.length > 1) geri(); else paneliKapat(); } });
if (DENEME) document.body.classList.add('deneme');
baglan();
