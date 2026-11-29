// 3D ofis sahnesi. Sadece GÖSTERİR: veriyi sunucudan gelen görüntüden alır, iş çalıştırmaz.
// Bina geometrisi sabittir (yerleşim değişmedikçe yeniden kurulmaz); proje değişince sadece masalardaki kişiler değişir.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

const PALETTE = ['#2563eb','#db2777','#0d9488','#7c3aed','#ea580c','#16a34a','#0891b2','#ca8a04','#be123c','#4f46e5','#475569','#65a30d'];
const SKIN = ['#f1c27d','#e0ac69','#c68642','#ffdbac','#a86b3c','#f5d0a9'];
const HAIR = ['#2b1d14','#4a3121','#161616','#7a4b2a','#c9a36b','#5a3825'];
const PANTS = ['#1f2937','#334155','#3f3f46','#1e3a5f','#44403c'];
const THEMES = [
  { floor:'#cdb89c', accent:'#ef6c3a', desk:'#f5f3ef', panel:'#5b6b7d' },   // açık meşe
  { floor:'#323a48', accent:'#3b82f6', desk:'#f8fafc', panel:'#1f2937' },   // koyu halı
  { floor:'#b9c7c1', accent:'#10b981', desk:'#f5f3ef', panel:'#4b5d55' },   // adaçayı
  { floor:'#c9b5c8', accent:'#a855f7', desk:'#f8fafc', panel:'#5b4a63' },   // lila
];
const isMobile = () => innerWidth < 760;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const DURUM = {
  bos:          { c: '#94a3b8', t: 'Müsait' },
  calisiyor:    { c: '#22c55e', t: 'Çalışıyor' },
  dusunuyor:    { c: '#8b5cf6', t: 'Düşünüyor' },
  bekliyor:     { c: '#64748b', t: 'Sırada bekliyor' },
  onay:         { c: '#f59e0b', t: 'Onayını bekliyor' },
  duraklatildi: { c: '#475569', t: 'Duraklatıldı' },
  hata:         { c: '#ef4444', t: 'Hata' },
  bitti:        { c: '#3b82f6', t: 'Bitirdi' },
  cevrimdisi:   { c: '#cbd5e1', t: 'Çevrimdışı' },
};

export function sahneKur(cb) {
const wrap = document.getElementById('scene');
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
wrap.appendChild(renderer.domElement);
const labelR = new CSS2DRenderer();
labelR.domElement.className = 'labels';
wrap.appendChild(labelR.domElement);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog('#d3e8f7', 75, 140);
const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
const CAM_DIR = new THREE.Vector3(30, 28, 30);
const controls = new OrbitControls(camera, labelR.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI / 2.4;
controls.minZoom = 0.6; controls.maxZoom = 5;
// Gezinme: tek parmak / sol tık sürükle = ofiste kaydır; iki parmak = yakınlaştır + döndür; sağ tık sürükle = döndür
controls.screenSpacePanning = false;
controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
controls.panSpeed = 1.1;
const SINIR = { x0: -22, x1: 22, z0: -16, z1: 16 }; // kamera binanın dışına kaçmasın
function sinirla() {
  const t = controls.target, x = Math.min(SINIR.x1, Math.max(SINIR.x0, t.x)), z = Math.min(SINIR.z1, Math.max(SINIR.z0, t.z));
  if (x !== t.x || z !== t.z) { const d = new THREE.Vector3(x - t.x, 0, z - t.z); t.add(d); camera.position.add(d); }
}
// Klavye: ok tuşları / WASD = kaydır, + / - = yakınlaştır, Q / E = döndür
const tuslar = new Set();
const yaziyor = () => { const a = document.activeElement; return a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable); };
const GEZ = ['arrowup','arrowdown','arrowleft','arrowright','w','a','s','d','q','e','+','=','-','_'];
addEventListener('keydown', e => {
  if (yaziyor() || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase(); if (!GEZ.includes(k)) return;
  tuslar.add(k); focus = null; e.preventDefault();
});
addEventListener('keyup', e => { tuslar.delete(e.key.toLowerCase()); if (!tuslar.size) { clearTimeout(kayitZaman); kayitZaman = setTimeout(kameraKaydet, 600); } });
addEventListener('blur', () => tuslar.clear());
function gez(ileri, sag, dt) {
  const f = controls.target.clone().sub(camera.position).setY(0).normalize();
  const r = new THREE.Vector3(-f.z, 0, f.x);
  const hiz = 22 / camera.zoom * dt;
  const d = f.multiplyScalar(ileri * hiz).add(r.multiplyScalar(sag * hiz));
  controls.target.add(d); camera.position.add(d);
}
function yakinlas(kat) { camera.zoom = Math.min(controls.maxZoom, Math.max(controls.minZoom, camera.zoom * kat)); camera.updateProjectionMatrix(); }
function dondur(aci) {
  const o = camera.position.clone().sub(controls.target);
  o.applyAxisAngle(new THREE.Vector3(0, 1, 0), aci); camera.position.copy(controls.target).add(o);
}
function klavyeAdim(dt) {
  if (!tuslar.size) return;
  const h = k => tuslar.has(k) ? 1 : 0;
  const ileri = h('arrowup') + h('w') - h('arrowdown') - h('s'), sag = h('arrowright') + h('d') - h('arrowleft') - h('a');
  if (ileri || sag) gez(ileri, sag, dt);
  if (h('+') || h('=')) yakinlas(1 + dt * 1.6);
  if (h('-') || h('_')) yakinlas(1 - dt * 1.4);
  if (h('q')) dondur(dt * 1.4);
  if (h('e')) dondur(-dt * 1.4);
}

let homeTarget = new THREE.Vector3(0, 1.5, 0), homeZoom = 1;
function resetView() {
  controls.target.copy(homeTarget); camera.position.copy(CAM_DIR).add(homeTarget);
  camera.zoom = homeZoom; camera.updateProjectionMatrix();
}
function resize() {
  const w = wrap.clientWidth, h = wrap.clientHeight, a = w / h;
  renderer.setSize(w, h); labelR.setSize(w, h);
  const d = Math.max(15.5, 25 / a);
  camera.left = -d * a; camera.right = d * a; camera.top = d; camera.bottom = -d;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

scene.add(new THREE.HemisphereLight('#ffffff', '#a89a8a', 1.35));
const sun = new THREE.DirectionalLight('#fff1dc', 2.6);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0005; sun.shadow.normalBias = .02;
scene.add(sun, sun.target);

/* ---------- yardımcılar ---------- */
const GC = {}, MC = {};
const geo = (k, f) => GC[k] || (GC[k] = f());
const mat = (c, o = {}) => { const k = c + JSON.stringify(o); return MC[k] || (MC[k] = new THREE.MeshStandardMaterial({ color: c, roughness: .72, ...o })); };
function mesh(p, g, m, x, y, z, o = {}) {
  const me = new THREE.Mesh(g, m); me.position.set(x, y, z);
  me.castShadow = o.cast !== false; me.receiveShadow = o.recv !== false; p.add(me); return me;
}
const box = (p, w, h, d, c, x, y, z, o = {}) => mesh(p, geo(`b${w}|${h}|${d}`, () => new THREE.BoxGeometry(w, h, d)), o.material || mat(c, o.m), x, y, z, o);
const cyl = (p, rt, rb, h, c, x, y, z, o = {}) => mesh(p, geo(`c${rt}|${rb}|${h}`, () => new THREE.CylinderGeometry(rt, rb, h, 20)), o.material || mat(c, o.m), x, y, z, o);
const sph = (p, r, c, x, y, z, o = {}) => mesh(p, geo(`s${r}`, () => new THREE.SphereGeometry(r, 20, 14)), mat(c, o.m), x, y, z, o);
const cap = (p, r, l, c, x, y, z, o = {}) => mesh(p, geo(`k${r}|${l}`, () => new THREE.CapsuleGeometry(r, l, 6, 14)), mat(c, o.m), x, y, z, o);
const group = (p, x = 0, y = 0, z = 0, ry = 0) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; p.add(g); return g; };
const glassMat = new THREE.MeshStandardMaterial({ color:'#cfe9ff', transparent:true, opacity:.2, roughness:.05, metalness:.1, depthWrite:false });
// Sabit tohumlu rastgele sayı: ofis her yeniden kurulduğunda ağaçlar, süsler aynı yerde kalsın (titreşip yer değiştirmesin)
let tohum = 7;
const rnd = () => (tohum = (tohum * 16807) % 2147483647) / 2147483647;

/* ---------- ekran ve durum simgeleri ---------- */
function canvasTex(draw, w = 256, h = 144) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const codeTex = [0, 1, 2].map(v => {
  const t = canvasTex((g, w, h) => {
    g.fillStyle = ['#0b1220','#111827','#0f1a2e'][v]; g.fillRect(0, 0, w, h * 2);
    const cols = ['#4ade80','#60a5fa','#f472b6','#facc15','#94a3b8','#c084fc'];
    for (let i = 0; i < 26; i++) {
      let x = 10 + (i * 7 % 4) * 14;
      for (let k = 0; k < 1 + (i * 3 + v) % 4; k++) {
        const len = 18 + ((i * 37 + k * 23 + v * 11) % 70);
        g.fillStyle = cols[(i + k + v) % cols.length]; g.fillRect(x, 8 + i * 11, len, 5); x += len + 8;
      }
    }
  }, 256, 288);
  t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, .5); return t;
});
const idleTex = canvasTex((g, w, h) => {
  const gr = g.createLinearGradient(0, 0, w, h); gr.addColorStop(0, '#1e293b'); gr.addColorStop(1, '#0f172a');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(255,255,255,.18)'; g.beginPath(); g.arc(w/2, h/2, 22, 0, 7); g.fill();
});
const iconTex = (bg, ch) => canvasTex((g, w, h) => {
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.fillStyle = '#fff'; g.font = 'bold 90px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, w/2, h/2 + 6);
});
const kapaliTex = canvasTex((g, w, h) => { g.fillStyle = '#0b0f16'; g.fillRect(0, 0, w, h); });
const SCREEN = { kapali: kapaliTex, bos: idleTex, onay: iconTex('#d97706', '!'), bitti: iconTex('#2563eb', '✓'), hata: iconTex('#dc2626', '×'),
  duraklatildi: iconTex('#475569', 'II'), dusunuyor: iconTex('#6d28d9', '?'), bekliyor: iconTex('#334155', '…'), cevrimdisi: kapaliTex };
const badge = (bg, ch) => canvasTex((g, w, h) => {
  g.fillStyle = bg; g.beginPath(); g.arc(64, 64, 58, 0, 7); g.fill();
  g.strokeStyle = '#fff'; g.lineWidth = 8; g.stroke();
  g.fillStyle = '#fff'; g.font = 'bold 72px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(ch, 64, 70);
}, 128, 128);
const BADGE = { onay: badge('#f59e0b', '!'), hata: badge('#ef4444', '×'), duraklatildi: badge('#475569', 'II'), dusunuyor: badge('#8b5cf6', '?'), bekliyor: badge('#64748b', '…') };

/* ================= Mobilya ================= */
function plant(p, x, z, s = 1, y = 0) {
  const g = group(p, x, y, z); g.scale.setScalar(s);
  cyl(g, .34, .26, .62, '#efece6', 0, .31, 0);
  cyl(g, .3, .3, .04, '#5b4636', 0, .6, 0, { cast:false });
  [[0,1.05,0,.42],[.26,1.38,.08,.33],[-.22,1.34,-.14,.32],[.05,1.62,-.05,.26],[-.1,.88,.2,.28]].forEach(([a,b,c,r], i) =>
    sph(g, r, ['#3f8f4a','#4fa35a','#367a40'][i % 3], a, b, c));
  return g;
}
function bookshelf(p, x, y, z, ry = 0, w = 2.4) {
  const g = group(p, x, y, z, ry);
  box(g, w, 3.1, .5, '#3b2f28', 0, 1.55, 0);
  box(g, w - .16, 2.9, .3, '#2a211c', 0, 1.55, .12, { cast:false });
  const n = Math.floor((w - .3) / .26);
  for (let r = 0; r < 4; r++) {
    box(g, w - .1, .05, .44, '#4a3b32', 0, .2 + r * .72, .02, { cast:false });
    for (let b = 0; b < n; b++) {
      if (rnd() < .15) continue;
      const h = .4 + rnd() * .22;
      box(g, .2, h, .34, PALETTE[(r * 5 + b * 3) % PALETTE.length], -w/2 + .3 + b * .26, .23 + r * .72 + h/2, .05, { cast:false });
    }
  }
  return g;
}
function sofa(p, x, y, z, ry = 0, w = 3.4, c = '#3d4a5c') {
  const g = group(p, x, y, z, ry);
  box(g, w, .42, 1.1, c, 0, .33, 0);
  box(g, w - .6, .18, .95, '#4b5a6e', 0, .62, .05);
  box(g, w, .85, .3, c, 0, .78, .45);
  box(g, .3, .62, 1.1, c, -w/2 + .15, .5, 0); box(g, .3, .62, 1.1, c, w/2 - .15, .5, 0);
  for (const sx of [-1, 1]) box(g, .08, .12, .08, '#222', sx * (w/2 - .2), .06, 0);
  return g;
}
function armchair(p, x, y, z, ry = 0, c = '#ef6c3a') {
  const g = group(p, x, y, z, ry);
  box(g, 1.05, .42, 1, c, 0, .33, 0); box(g, 1.05, .7, .22, c, 0, .7, .42);
  box(g, .18, .5, 1, c, -.47, .55, 0); box(g, .18, .5, 1, c, .47, .55, 0);
  return g;
}
function officeChair(p, x, y, z, ry = 0, c = '#2d333b', boss = false) {
  const g = group(p, x, y, z, ry);
  for (let i = 0; i < 5; i++) {
    const leg = box(g, .05, .05, .42, '#2a2a2a', 0, .06, 0); leg.rotation.y = i * Math.PI * 2 / 5;
    leg.position.set(Math.sin(i * 1.2566) * .2, .06, Math.cos(i * 1.2566) * .2);
  }
  cyl(g, .035, .035, .45, '#555', 0, .32, 0);
  box(g, .66, .1, .62, c, 0, .58, 0);
  box(g, .62, boss ? 1.05 : .78, .08, c, 0, boss ? 1.18 : 1.03, .33);
  box(g, .06, .05, .4, '#2a2a2a', -.34, .82, .02); box(g, .06, .05, .4, '#2a2a2a', .34, .82, .02);
  return g;
}

/* ================= Kişi ================= */
function person(p, color, idx, x, y, z) {
  const g = group(p, x, y, z);
  const skin = SKIN[idx % SKIN.length], hair = HAIR[(idx * 3) % HAIR.length], pants = PANTS[idx % PANTS.length];
  for (const sx of [-.12, .12]) {
    const th = cap(g, .1, .34, pants, sx, .06, -.2); th.rotation.x = Math.PI / 2;
    cap(g, .085, .34, pants, sx, -.22, -.42);
    box(g, .14, .09, .26, '#1c1917', sx, -.5, -.5);
  }
  const body = group(g, 0, 0, 0);
  cap(body, .23, .36, color, 0, .43, .03);
  cyl(body, .07, .08, .12, skin, 0, .8, .02);
  const head = group(body, 0, 1.02, .02);
  const hd = sph(head, .2, skin, 0, 0, 0); hd.scale.set(1, 1.1, 1);
  const style = idx % 4;
  const hm = mesh(head, geo('hair', () => new THREE.SphereGeometry(.215, 20, 12, 0, Math.PI * 2, 0, Math.PI / 1.9)), mat(hair), 0, .03, .02);
  if (style === 1) box(head, .38, .38, .12, hair, 0, -.12, .14);        // uzun saç
  if (style === 2) sph(head, .1, hair, 0, .12, .2);                     // topuz
  if (style === 3) { hm.scale.set(1.02, .8, 1.02); }                     // kısa
  const arms = [];
  for (const sx of [-1, 1]) {
    const up = cap(body, .072, .24, color, sx * .3, .55, -.05); up.rotation.x = .35;
    const fore = group(body, sx * .29, .4, -.12);
    const fa = cap(fore, .065, .26, skin === '#ffdbac' ? color : color, 0, 0, -.18); fa.rotation.x = Math.PI / 2;
    sph(fore, .065, skin, 0, .01, -.4);
    arms.push(fore);
  }
  return { g, body, head, arms };
}

/* ================= Masa (kişisiz) ================= */
const clickable = [];
const isaretle = (g, ud) => g.traverse(o => { if (o.isMesh) { o.userData = { ...o.userData, ...ud }; if (!clickable.includes(o)) clickable.push(o); } });
function masa(parent, theme, idx, x, y, z, w = 2.9, boss = false, ud = {}) {
  const g = group(parent, x, y, z);
  const deskC = boss ? '#6b4f3a' : theme.desk;
  box(g, w, .08, 1.35, deskC, 0, 1.05, 0);
  if (boss) { box(g, w - .1, .9, .08, '#5a4230', 0, .58, -.6); box(g, .1, 1, 1.3, '#5a4230', -w/2 + .08, .5, 0); box(g, .1, 1, 1.3, '#5a4230', w/2 - .08, .5, 0); }
  else for (const sx of [-1, 1]) { box(g, .06, 1, .06, '#3b4450', sx * (w/2 - .12), .5, -.55); box(g, .06, 1, .06, '#3b4450', sx * (w/2 - .12), .5, .55); box(g, .06, .06, 1.1, '#3b4450', sx * (w/2 - .12), .12, 0); }
  if (!boss) box(g, w - .04, .5, .05, theme.panel, 0, 1.35, -.66);
  const ekranlar = [];
  const monitor = (mx, sw = 1.15) => {
    box(g, .3, .03, .2, '#2a2f36', mx, 1.105, -.32);
    box(g, .05, .3, .05, '#2a2f36', mx, 1.25, -.35);
    box(g, sw, .68, .05, '#16191e', mx, 1.68, -.33);
    const s = mesh(g, geo(`pl${sw}`, () => new THREE.PlaneGeometry(sw - .08, .6)), new THREE.MeshBasicMaterial({ map: SCREEN.kapali, toneMapped:false }), mx, 1.68, -.303, { cast:false, recv:false });
    ekranlar.push(s);
  };
  const kind = boss ? 0 : idx % 3;
  if (kind === 0) { monitor(-.6, 1.1); monitor(.6, 1.1); ekranlar[1].rotation.y = -.15; ekranlar[0].rotation.y = .15; }
  else monitor(0, 1.25);
  box(g, .78, .03, .24, '#e5e7eb', 0, 1.105, .28);
  box(g, .12, .03, .18, '#e5e7eb', .55, 1.105, .3);
  cyl(g, .065, .06, .15, ['#ffffff','#ef6c3a','#1f2937'][idx % 3], -w/2 + .35, 1.165, .15);
  if (kind === 1) { const lp = group(g, w/2 - .55, 1.09, .05, -.4); box(lp, .62, .025, .42, '#a1a1aa', 0, .01, 0); const sc = box(lp, .62, .4, .02, '#a1a1aa', 0, .2, -.2); sc.rotation.x = -.25; }
  if (kind === 2) { const lm = group(g, w/2 - .4, 1.09, -.25); cyl(lm, .1, .12, .03, '#222', 0, .02, 0); cyl(lm, .015, .015, .5, '#222', 0, .27, 0); cyl(lm, .06, .14, .14, '#222', .06, .5, .05); }
  if (idx % 2) box(g, .32, .015, .42, '#ffffff', -w/2 + .55, 1.1, -.05);
  if (idx % 4 === 1) plant(g, -w/2 + .3, -.35, .28, 1.09);
  officeChair(g, 0, 0, .95, 0, boss ? '#1c1917' : '#2d333b', boss);
  isaretle(g, ud);
  const bubble = new THREE.Sprite(new THREE.SpriteMaterial({ map: BADGE.onay, depthTest:false }));
  bubble.scale.set(.6, .6, 1); bubble.position.set(0, 2.85, .9); bubble.visible = false; bubble.renderOrder = 10; g.add(bubble);
  const el = document.createElement('div');
  el.className = 'tag' + (boss ? ' boss' : '');
  el.addEventListener('pointerdown', e => e.stopPropagation());
  el.addEventListener('click', e => { e.stopPropagation(); if (d.ajanId) cb.secim({ tur: 'ajan', id: d.ajanId }); });
  const label = new CSS2DObject(el); label.position.set(0, 3.3, .7); g.add(label);
  el.classList.add('yok');
  const d = { g, ekranlar, bubble, el, label, kisi: null, ajanId: null, anahtar: '', phase: idx * 1.7, tex: codeTex[idx % 3], boss, ud, durum: 'bos' };
  return d;
}
function oturt(d, a, idx) {
  const anahtar = a ? [a.id, a.renk, a.durum === 'cevrimdisi'].join('|') : '';
  if (anahtar === d.anahtar) return;
  if (d.kisi) { d.g.remove(d.kisi.g); for (const o of d.kisi.meshes) { const i = clickable.indexOf(o); if (i >= 0) clickable.splice(i, 1); } d.kisi = null; }
  d.anahtar = anahtar; d.ajanId = a ? a.id : null;
  if (!a) { d.el.className = 'tag yok'; d.html = ''; return; }
  const renk = a.durum === 'cevrimdisi' ? '#a8b0bb' : (a.renk || PALETTE[idx % PALETTE.length]);
  const p = person(d.g, renk, idx, 0, .66, .92);
  const meshes = []; p.g.traverse(o => { if (o.isMesh) { o.userData = { tur: 'ajan', id: a.id }; clickable.push(o); meshes.push(o); } });
  d.kisi = { ...p, meshes };
  d.el.classList.remove('yok');
}

/* ================= Oda ================= */
function odaKabuk(p, r, theme, isLeft) {
  const { x0, x1, z0, z1 } = r, w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const zemin = box(p, w, .04, d, null, cx, .02, cz, { cast:false, material: new THREE.MeshStandardMaterial({ color: theme.floor, roughness: .9 }) });
  // cam duvarlar (bina duvarına dayanan kenarlar hariç), kapı ortadaki koridora bakar
  const H = 3.1, door = 1.8;
  const wallAlongX = (z, from, to, gapAt) => {
    const segs = gapAt == null ? [[from, to]] : [[from, gapAt - door/2], [gapAt + door/2, to]];
    for (const [a, b] of segs) if (b - a > .1) {
      box(p, b - a, H, .06, null, (a + b) / 2, H/2 + .02, z, { material: glassMat, cast:false });
      box(p, b - a, .08, .1, '#1f2937', (a + b) / 2, H + .02, z);
      box(p, b - a, .06, .1, '#1f2937', (a + b) / 2, .05, z, { cast:false });
    }
    for (let xx = from; xx <= to + .01; xx += (to - from) / Math.max(1, Math.round((to - from) / 3.2)))
      if (gapAt == null || Math.abs(xx - gapAt) > door/2 + .05) box(p, .08, H, .08, '#1f2937', xx, H/2, z);
  };
  const wallAlongZ = (x, from, to, gapAt) => {
    const segs = gapAt == null ? [[from, to]] : [[from, gapAt - door/2], [gapAt + door/2, to]];
    for (const [a, b] of segs) if (b - a > .1) {
      box(p, .06, H, b - a, null, x, H/2 + .02, (a + b) / 2, { material: glassMat, cast:false });
      box(p, .1, .08, b - a, '#1f2937', x, H + .02, (a + b) / 2);
      box(p, .1, .06, b - a, '#1f2937', x, .05, (a + b) / 2, { cast:false });
    }
    for (let zz = from; zz <= to + .01; zz += (to - from) / Math.max(1, Math.round((to - from) / 3.2)))
      if (gapAt == null || Math.abs(zz - gapAt) > door/2 + .05) box(p, .08, H, .08, '#1f2937', x, H/2, zz);
  };
  const touchesBack = z0 <= -13.4, touchesLeft = x0 <= -19.4;
  if (!touchesBack) wallAlongX(z0, x0, x1);
  wallAlongX(z1, x0, x1, isLeft ? null : x0 + 2.2);
  if (!touchesLeft) wallAlongZ(x0, z0, z1);
  wallAlongZ(isLeft ? x1 : x0, z0, z1, cz);
  if (!isLeft) wallAlongZ(x1, z0, z1);
  // oda süsü
  if (touchesBack) {
    const tv = group(p, x0 + 3.4, 0, z0 + .32);
    box(tv, 4, 2.1, .08, '#111827', 0, 2.7, 0, { cast:false });
    const map = canvasTex((g, w, h) => { g.fillStyle = '#0b1324'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(96,165,250,${.25 + (i % 5) * .12})`; g.fillRect(20 + (i * 53 % 216), 18 + (i * 29 % 108), 3, 3); }
      g.fillStyle = '#f59e0b'; [[70,50],[150,40],[190,90]].forEach(([a,b]) => { g.beginPath(); g.arc(a, b, 4, 0, 7); g.fill(); }); });
    mesh(tv, new THREE.PlaneGeometry(3.85, 1.95), new THREE.MeshBasicMaterial({ map, toneMapped:false }), 0, 2.7, .05, { cast:false, recv:false });
    const wb = group(p, x0 + 8.6, 0, z0 + .3);
    box(wb, 2.8, 1.6, .06, '#ffffff', 0, 2.6, 0, { cast:false });
    for (let i = 0; i < 10; i++) box(wb, .3, .3, .03, ['#fde047','#f9a8d4','#86efac','#93c5fd'][i % 4], -1.05 + (i % 5) * .52, 2.95 - Math.floor(i / 5) * .55, .05, { cast:false });
  } else {
    bookshelf(p, isLeft ? x0 + 1.6 : x1 - 1.6, 0, z0 + .4, 0, 2.2);
  }
  if (touchesLeft) bookshelf(p, x0 + .3, 0, cz + 2.5, Math.PI / 2, 2.2);
  plant(p, isLeft ? x1 - .7 : x1 - .7, z1 - .7, .9);
  plant(p, x0 + .7, z1 - .7, .8);
  return { zemin, cx, cz, H, z1 };
}
function oda(p, r, theme, i, masaSayisi, idxBase) {
  const { x0, x1, z0, z1 } = r, w = x1 - x0, d = z1 - z0, cx = (x0 + x1) / 2;
  const k = odaKabuk(p, r, theme, r.left);
  k.zemin.userData = { tur: 'oda', oda: i }; clickable.push(k.zemin);
  const touchesBack = z0 <= -13.4;
  const n = masaSayisi, unit = 3.1;
  const usableW = w - 2.4, usableD = d - (touchesBack ? 3.2 : 2.4);
  const fit = Math.max(1, Math.floor(usableW / unit));
  const cols = Math.max(1, Math.min(fit, n >= 4 ? Math.max(2, Math.ceil(n / 2)) : n));
  const rows = Math.ceil(n / cols);
  const rowGap = Math.max(2.9, Math.min(3.9, usableD / Math.max(1, rows)));
  const startZ = z0 + (touchesBack ? 2.6 : 1.8) + .1;
  const masalar = [];
  for (let j = 0; j < n; j++) {
    const row = Math.floor(j / cols), inRow = Math.min(cols, n - row * cols), col = j % cols;
    const xx = cx - (inRow - 1) * unit / 2 + col * unit;
    masalar.push(masa(p, theme, idxBase + j, xx, 0, startZ + row * rowGap, unit, false, { tur: 'masa', oda: i, no: j }));
  }
  const el = document.createElement('div'); el.className = 'room';
  el.addEventListener('pointerdown', e => e.stopPropagation());
  el.addEventListener('click', e => { e.stopPropagation(); cb.secim({ tur: 'oda', oda: i }); });
  const lab = new CSS2DObject(el); lab.position.set(k.cx, k.H + .55, k.z1); p.add(lab);
  return { masalar, sign: el, zemin: k.zemin, cx: k.cx, cz: k.cz, i };
}

/* ================= Toplantı odası ================= */
const TOP = { x0: 10.2, x1: 19.4, z0: -3.9, z1: 2.9 };
function toplantiOdasi(p) {
  const { x0, x1, z0, z1 } = TOP, cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, H = 3.1;
  const zemin = box(p, x1 - x0, .04, z1 - z0, null, cx, .02, cz, { cast:false, material: new THREE.MeshStandardMaterial({ color: '#d9cbb8', roughness: .9 }) });
  const duvar = (x, z, w, d) => { box(p, w, H, d, null, x, H/2, z, { material: glassMat, cast:false }); box(p, w || .1, .08, d || .1, '#1f2937', x, H + .02, z); };
  duvar(cx, z0, x1 - x0, .06); duvar(x0, cz - 1.6, .06, z1 - z0 - 3.2); duvar(cx + 1, z1, x1 - x0 - 2, .06);
  for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) box(p, .08, H, .08, '#1f2937', x, H/2, z);
  const masaG = group(p, cx, 0, cz);
  box(masaG, 5.6, .1, 2, '#6b4f3a', 0, 1.02, 0);
  for (const sx of [-2.3, 2.3]) box(masaG, .12, 1, 1.2, '#3b2f28', sx, .5, 0);
  const tv = group(p, x1 - .2, 0, cz); box(tv, .08, 1.6, 2.8, '#111827', 0, 2, 0);
  mesh(tv, new THREE.PlaneGeometry(2.6, 1.4), new THREE.MeshBasicMaterial({ map: codeTex[2], toneMapped:false }), -.05, 2, 0, { cast:false, recv:false }).rotation.y = -Math.PI / 2;
  plant(p, x0 + .6, z0 + .6, .8);
  const koltuklar = [];
  [-1.9, -.65, .65, 1.9].forEach(dx => { koltuklar.push([cx + dx, cz - 1.45, Math.PI]); koltuklar.push([cx + dx, cz + 1.45, 0]); });
  for (const [x, z, r] of koltuklar) officeChair(p, x, 0, z, r);
  const ud = { tur: 'toplanti' };
  zemin.userData = ud; clickable.push(zemin); isaretle(masaG, ud);
  const el = document.createElement('div'); el.className = 'room meet';
  el.addEventListener('pointerdown', e => e.stopPropagation());
  el.addEventListener('click', e => { e.stopPropagation(); cb.secim({ tur: 'toplanti' }); });
  const lab = new CSS2DObject(el); lab.position.set(cx, H + .55, z1); p.add(lab);
  return { koltuklar, sign: el, zemin, cx, cz, kisiler: [], anahtar: '' };
}

/* ================= Bina ================= */
const MEZZ = { x0: 2.5, x1: 19.6, z0: -13.6, z1: -4.5, h: 3.6 };
let world = null, odalar = [], yonetici = null, toplanti = null, yerlesimImza = '', ZC = 0;
// Ofisin çevresi: çimen ve orman. Ağaçlar tek seferde çizilir (az sayıda çizim çağrısı), gölge düşürmez: ekran kartına yük bindirmez.
function orman(p, zMin, zMax, kar = false) {
  const zemin = new THREE.Mesh(new THREE.CircleGeometry(170, 48), new THREE.MeshStandardMaterial({ color: kar ? '#93b97a' : '#8dbb6c', roughness: 1 }));
  zemin.rotation.x = -Math.PI / 2; zemin.position.set(0, -.87, (zMin + zMax) / 2); zemin.receiveShadow = true; p.add(zemin);
  // yerleşim: binanın arkası, solu ve sağ arka köşe (kameranın önünü kapatmasın)
  const yerler = [];
  const uygun = (x, z) => !(x > -24 && x < 24 && z > zMin - 4 && z < zMax + 4) && (z < zMin - 3 || x < -25 || (x > 25 && z < zMin + 12));
  for (let i = 0; yerler.length < 240 && i < 4000; i++) {
    const x = -95 + rnd() * 170, z = zMin - 80 + rnd() * (zMax - zMin + 100);
    if (uygun(x, z)) yerler.push([x, z, .7 + rnd() * .9, rnd()]);
  }
  const cam = yerler.filter(y => y[3] < .55), yuvarlak = yerler.filter(y => y[3] >= .55);
  const ins = (geo, renk, liste, f) => {
    const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: renk, roughness: .95, flatShading: true }), liste.length);
    const o = new THREE.Object3D();
    liste.forEach((y, i) => { f(o, y); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
    m.castShadow = false; m.receiveShadow = false; p.add(m); return m;
  };
  const govde = new THREE.CylinderGeometry(.25, .35, 1, 6);
  ins(govde, '#6b4a2e', yerler, (o, [x, z, s]) => { o.position.set(x, -.87 + 1.1 * s, z); o.scale.set(s, 2.2 * s, s); o.rotation.set(0, 0, 0); });
  ins(new THREE.ConeGeometry(1.7, 5, 7), '#2f6b3f', cam, (o, [x, z, s, r]) => { o.position.set(x, -.87 + (2 + 2.5) * s, z); o.scale.setScalar(s); o.rotation.set(0, r * 6, 0); });
  ins(new THREE.ConeGeometry(1.3, 3.4, 7), '#3b7d4a', cam, (o, [x, z, s, r]) => { o.position.set(x, -.87 + (2 + 4.6) * s, z); o.scale.setScalar(s); o.rotation.set(0, r * 4, 0); });
  if (kar) { // yer yer ince kar öbekleri (çimen görünmeye devam eder) ve çamların tepesinde kar
    const obek = [];
    for (let i = 0; obek.length < 170 && i < 3000; i++) { const x = -95 + rnd() * 170, z = zMin - 80 + rnd() * (zMax - zMin + 130); if (!(x > -21 && x < 21 && z > zMin - 1 && z < zMax + 1)) obek.push([x, z, 1.5 + rnd() * 4.5, rnd()]); }
    ins(new THREE.CircleGeometry(1, 9), '#f4f8fb', obek, (o, [x, z, r, a]) => { o.position.set(x, -.84, z); o.rotation.set(-Math.PI / 2, 0, a * 6); o.scale.set(r, r * (.5 + a * .6), 1); });
    ins(new THREE.ConeGeometry(.8, 1.4, 7), '#f8fbff', cam, (o, [x, z, s, r]) => { o.position.set(x, -.87 + (2 + 6.3) * s, z); o.scale.setScalar(s); o.rotation.set(0, r * 4, 0); });
    ins(new THREE.IcosahedronGeometry(1.9, 0), '#f3f7fb', yuvarlak, (o, [x, z, s, r]) => { o.position.set(x, -.87 + 4.5 * s, z); o.scale.set(s * .95, s * .5, s * .95); o.rotation.set(0, r * 5, 0); });
  }
  ins(new THREE.IcosahedronGeometry(2.2, 0), kar ? '#4f8a43' : '#5a9a45', yuvarlak, (o, [x, z, s, r]) => { o.position.set(x, -.87 + 3.6 * s, z); o.scale.set(s, s * 1.1, s); o.rotation.set(r, r * 5, 0); });
  // birkaç bulut
  for (let i = 0; i < 6; i++) {
    const c = group(p, -30 + i * 14, 24 + rnd() * 6, -45 - rnd() * 10);
    for (let k = 0; k < 4; k++) { const s = sph(c, 2 + rnd() * 1.5, '#ffffff', k * 2.2 - 3, rnd(), 0, { cast:false, recv:false, m:{ emissive:'#ffffff', emissiveIntensity:.6 } }); s.scale.y = .55; }
  }
}

// Yılbaşı teması: 25 Kasım – 10 Ocak arası kendiliğinden açık (Menü → Ayarlar'dan açıp kapatılabilir)
function yilbasiAcik() {
  let k = 'oto'; try { k = localStorage.getItem('yilbasi') || 'oto'; } catch {}
  if (k !== 'oto') return k === 'acik';
  const d = new Date(), a = d.getMonth(), g = d.getDate();
  return (a === 10 && g >= 25) || a === 11 || (a === 0 && g <= 10);
}
let isiklar = null;
function yilbasi(p, zMin, zMax, W) {
  // büyük çam ağacı (koridorun ortasında), süsler, tepede yıldız, altında hediyeler
  const g = group(p, 1.4, 0, 2.4);
  cyl(g, .22, .28, .8, '#6b4a2e', 0, .4, 0);
  [[1.5, 1.7, 1.4], [1.2, 1.5, 2.4], [.9, 1.3, 3.3], [.55, 1, 4.1]].forEach(([r, h, y]) => mesh(g, new THREE.ConeGeometry(r, h, 10), mat('#2e6b3c'), 0, y, 0));
  const yildiz = new THREE.Mesh(new THREE.OctahedronGeometry(.32, 0), new THREE.MeshStandardMaterial({ color: '#ffd54a', emissive: '#ffb300', emissiveIntensity: 1.2 }));
  yildiz.position.set(0, 4.85, 0); yildiz.scale.y = 1.3; g.add(yildiz);
  const renk = ['#e53935', '#fdd835', '#1e88e5', '#ffffff', '#8e24aa'];
  for (let i = 0; i < 26; i++) {
    const y = .9 + rnd() * 3.2, r = (4.6 - y) / 3.4 * 1.35 + .08, a = rnd() * Math.PI * 2;
    sph(g, .11, renk[i % renk.length], Math.cos(a) * r, y, Math.sin(a) * r, { cast:false, m: { emissive: renk[i % renk.length], emissiveIntensity: .35 } });
  }
  [[.9, .2, '#e53935', '#fdd835'], [-.8, .5, '#1e88e5', '#ffffff'], [.2, -1, '#43a047', '#e53935'], [-.4, 1, '#fdd835', '#1e88e5']].forEach(([x, z, c1, c2], i) => {
    const s = .38 + (i % 2) * .12;
    box(g, s, s, s, c1, x, s / 2, z);
    box(g, s + .02, s + .02, .07, c2, x, s / 2, z, { cast:false }); box(g, .07, s + .02, s + .02, c2, x, s / 2, z, { cast:false });
  });
  // duvarların üstünde renkli ışık dizisi (tek seferde çizilir)
  const nok = [];
  for (let x = -W / 2; x <= W / 2; x += .9) nok.push([x, zMin + .3]);
  for (let z = zMin; z <= zMax; z += .9) nok.push([-W / 2 + .3, z]);
  const geoI = new THREE.SphereGeometry(.1, 8, 6);
  isiklar = new THREE.InstancedMesh(geoI, new THREE.MeshBasicMaterial({ color: '#ffffff' }), nok.length);
  const o = new THREE.Object3D(), c = new THREE.Color();
  nok.forEach(([x, z], i) => { o.position.set(x, 7.75 - Math.abs(Math.sin(i * .9)) * .25, z); o.updateMatrix(); isiklar.setMatrixAt(i, o.matrix); isiklar.setColorAt(i, c.set(renk[i % 4])); });
  isiklar.userData.renk = renk; p.add(isiklar);
  // giriş kenarında küçük kardan adam (dışarıda, karların üstünde)
  const k = group(p, 23.5, -.87, zMin + 3);
  sph(k, .7, '#ffffff', 0, .65, 0); sph(k, .5, '#ffffff', 0, 1.6, 0); sph(k, .36, '#ffffff', 0, 2.3, 0);
  mesh(k, new THREE.ConeGeometry(.07, .4, 8), mat('#f57c00'), .38, 2.3, 0).rotation.z = -Math.PI / 2;
  cyl(k, .3, .3, .35, '#263238', 0, 2.75, 0); cyl(k, .45, .45, .04, '#263238', 0, 2.58, 0);
}

function build(y) {
  tohum = 7;
  if (world) { world.traverse(o => { if (o.isCSS2DObject && o.element.parentNode) o.element.remove(); }); scene.remove(world); }
  world = new THREE.Group(); scene.add(world);
  clickable.length = 0; odalar = [];
  const SLOTS = [
    { x0:-19.6, x1:-2.4, z0:-13.6, z1:-1.6, left:true },
    { x0:2.4, x1:19.6, z0:3.6, z1:13.6, left:false },
    { x0:-19.6, x1:-2.4, z0:1.4, z1:13.6, left:true },
  ];
  const extraRows = Math.max(0, Math.ceil((y.odaSayisi - 3) / 2));
  for (let k = 0; k < extraRows * 2; k++) {
    const left = k % 2 === 0, row = Math.floor(k / 2), z0 = 14.6 + row * 12.4;
    SLOTS.push({ x0: left ? -19.6 : 2.4, x1: left ? -2.4 : 19.6, z0, z1: z0 + 11.4, left });
  }
  const zMin = -14, zMax = 14 + extraRows * 12.4, D = zMax - zMin, W = 40, zc = (zMin + zMax) / 2;
  ZC = zc;
  // zemin ve duvarlar
  box(world, W + .8, .7, D + .8, '#343a44', 0, -.5, zc, { cast:false });
  box(world, W, .3, D, null, 0, -.15, zc, { cast:false, material: MARKA.zemin });
  const tiles = new THREE.GridHelper(W, 20, '#d9d3ca', '#d9d3ca'); tiles.scale.z = D / W; tiles.position.set(0, .011, zc); world.add(tiles);
  const WH = 8;
  box(world, W, WH, .4, null, 0, WH/2, zMin, { material: MARKA.duvar });
  box(world, .4, WH, D, null, -W/2, WH/2, zc, { material: MARKA.duvar });
  box(world, W + .2, .16, .5, null, 0, WH + .08, zMin, { cast:false, material: MARKA.serit });
  box(world, .5, .16, D + .2, null, -W/2, WH + .08, zc, { cast:false, material: MARKA.serit });
  tabela = tabelaKur(zMin); markaImza = '';
  // koridorda proje renginde ince halı
  box(world, 2.6, .02, zMax - zMin - 3, null, 0, .012, zc + 1, { cast:false, material: MARKA.hali });
  const winM = { emissive:'#8cc8f0', emissiveIntensity:.3, roughness:.1 };
  for (const lvl of [2.6, 6.2]) {
    for (let x = -16; x <= 16.1; x += 8) {
      box(world, 5.6, 2.4, .06, '#aad8f5', x, lvl, zMin + .23, { cast:false, m: winM });
      box(world, 5.6, .08, .14, '#2d3640', x, lvl + 1.2, zMin + .26, { cast:false });
      box(world, 5.6, .08, .14, '#2d3640', x, lvl - 1.2, zMin + .26, { cast:false });
      for (const dx of [-2.8, 0, 2.8]) box(world, .08, 2.4, .14, '#2d3640', x + dx, lvl, zMin + .26, { cast:false });
    }
    for (let z = zMin + 6; z <= zMax - 3; z += 8) {
      box(world, .06, 2.4, 5, '#aad8f5', -W/2 + .23, lvl, z, { cast:false, m: winM });
      for (const dz of [-2.5, 0, 2.5]) box(world, .14, 2.4, .08, '#2d3640', -W/2 + .26, lvl, z + dz, { cast:false });
    }
  }

  // asma kat (yönetici)
  const M = MEZZ, mw = M.x1 - M.x0, md = M.z1 - M.z0, mcx = (M.x0 + M.x1) / 2, mcz = (M.z0 + M.z1) / 2;
  box(world, mw, .3, md, '#d6cfc4', mcx, M.h - .15, mcz);
  box(world, mw, .02, md, '#cbb79b', mcx, M.h + .01, mcz, { cast:false });
  for (const [x, z] of [[M.x0, M.z1], [mcx, M.z1], [M.x1 - .2, M.z1]]) box(world, .3, M.h, .3, '#e5e7eb', x, M.h/2, z);
  const rail = (x, z, len, alongX) => {
    box(world, alongX ? len : .04, 1.05, alongX ? .04 : len, null, x, M.h + .55, z, { material: glassMat, cast:false });
    box(world, alongX ? len : .08, .06, alongX ? .08 : len, '#1f2937', x, M.h + 1.1, z);
  };
  const SX0 = 6, SX1 = 8.2;
  rail((M.x0 + SX0) / 2, M.z1, SX0 - M.x0, true); rail((SX1 + M.x1) / 2, M.z1, M.x1 - SX1, true);
  rail(M.x0, mcz, md, false);
  // merdiven
  const steps = 12, sz0 = 3.2, depth = sz0 - M.z1, sd = depth / steps, sh = M.h / steps;
  for (let i = 0; i < steps; i++) box(world, SX1 - SX0, .08, sd + .04, '#c9a77c', (SX0 + SX1) / 2, (i + 1) * sh - .04, sz0 - (i + .5) * sd);
  const len = Math.hypot(depth, M.h), ang = Math.atan2(M.h, depth);
  for (const sx of [SX0 - .05, SX1 + .05]) {
    const st = box(world, .1, .25, len, '#1f2937', sx, M.h/2 - .05, (sz0 + M.z1) / 2); st.rotation.x = ang;
    const gl = box(world, .03, .9, len, null, sx, M.h/2 + .5, (sz0 + M.z1) / 2, { material: glassMat, cast:false }); gl.rotation.x = ang;
    const hr = box(world, .07, .06, len, '#1f2937', sx, M.h/2 + .97, (sz0 + M.z1) / 2); hr.rotation.x = ang;
  }
  // yönetici odası süsleri
  box(world, 5, .02, 3.4, '#8b6b4f', 12.6, M.h + .03, -9.3, { cast:false });
  sofa(world, 4.6, M.h, -10.4, Math.PI / 2, 3, '#3a2f2a');
  box(world, 1, .35, 1.6, '#6b4f3a', 6.2, M.h + .18, -10.4);
  bookshelf(world, 17.4, M.h, -13.3, 0, 2.6);
  plant(world, 18.9, -5.3, .9, M.h); plant(world, 3.3, -13, .9, M.h);
  // asma kat altı: mutfak
  const k = group(world, 14, 0, -13.2);
  box(k, 9, 1.1, .8, '#2f3640', 0, .55, 0); box(k, 9.1, .08, .9, '#e5e7eb', 0, 1.14, 0);
  box(k, 1.1, 2.6, .8, '#d1d5db', 4.1, 1.3, 0);
  box(k, .5, .55, .4, '#111827', -2.5, 1.45, 0); cyl(k, .06, .06, .12, '#fff', -2.5, 1.24, .15);
  for (let i = 0; i < 3; i++) cyl(k, .1, .08, .2, ['#ef6c3a','#fff','#1f2937'][i], -1 + i * .3, 1.28, .1);
  const ht = group(world, 13.5, 0, -8.4);
  cyl(ht, .9, .9, .06, '#f5f5f4', 0, 1.1, 0); cyl(ht, .06, .06, 1.08, '#1f2937', 0, .55, 0); cyl(ht, .4, .4, .04, '#1f2937', 0, .02, 0);
  for (let i = 0; i < 3; i++) { const a = i * 2.1; const st = group(ht, Math.sin(a) * 1.2, 0, Math.cos(a) * 1.2); cyl(st, .26, .26, .08, '#374151', 0, .78, 0); cyl(st, .04, .04, .76, '#9ca3af', 0, .38, 0); }

  plant(world, 0, -13, 1); plant(world, -1.4, zMax - 1, 1.1); plant(world, 19, zMax - 1, 1.1); if (!yilbasiAcik()) plant(world, 1.6, 1.2, .8);
  let idxBase = 0;
  for (let i = 0; i < y.odaSayisi; i++) {
    odalar.push(oda(world, SLOTS[i], THEMES[i % THEMES.length], i, y.masalar[i] || 6, idxBase));
    idxBase += y.masalar[i] || 6;
  }
  toplanti = toplantiOdasi(world);
  yonetici = masa(world, THEMES[0], 4, 12.6, M.h, -9.8, 3.4, true, { tur: 'ajan', id: 'main' });
  const kis = yilbasiAcik(); isiklar = null;
  orman(world, zMin, zMax, kis);
  if (kis) yilbasi(world, zMin, zMax, W);
  sun.position.set(18, 34, zc + 14); sun.target.position.set(0, 0, zc);
  Object.assign(sun.shadow.camera, { left:-30, right:30, top:30 + extraRows * 6, bottom:-30 - extraRows * 6, near:1, far:120 });
  sun.shadow.camera.updateProjectionMatrix();
  homeTarget = isMobile() ? new THREE.Vector3(0, 1, zc - 1.5) : new THREE.Vector3(innerWidth >= 1100 ? 3 : 0, 1.5, zc);
  homeZoom = isMobile() ? 1.45 : 1;
  // seçim/üzerine gelme halkaları
  halka = halkaYap('#ef6c3a', .9); uzerinde = halkaYap('#94a3b8', .5);
}
let halka = null, uzerinde = null;
function halkaYap(renk, op) {
  const m = new THREE.Mesh(new THREE.RingGeometry(1.25, 1.5, 40), new THREE.MeshBasicMaterial({ color: renk, transparent: true, opacity: op, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.visible = false; m.renderOrder = 5; world.add(m); return m;
}

/* ================= Proje markası: arka duvarda logo + isim tabelası, hafif proje rengi ================= */
const TABAN = { zemin: '#e9e5df', duvar: '#f3f1ed', serit: '#f2b13a' };
const MARKA = {
  zemin: new THREE.MeshStandardMaterial({ color: TABAN.zemin, roughness: .55 }),
  duvar: new THREE.MeshStandardMaterial({ color: TABAN.duvar, roughness: .72 }),
  serit: new THREE.MeshStandardMaterial({ color: TABAN.serit, roughness: .72 }),
  hali: new THREE.MeshStandardMaterial({ color: TABAN.zemin, roughness: .95 }),
};
let tabela = null, markaImza = '', markaSira = 0;
function tabelaKur(zMin) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 256;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 2.4), new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: .55 }));
  m.position.set(-.6, 4.5, zMin + .37); world.add(m);
  return { c, tex, m };
}
const karistir = (a, b, t) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString();
// Logodaki en baskın canlı renk (gri/siyah/beyaz pikseller sayılmaz)
function logoRengi(img) {
  try {
    const c = document.createElement('canvas'); c.width = c.height = 48; const g = c.getContext('2d');
    g.drawImage(img, 0, 0, 48, 48);
    const d = g.getImageData(0, 0, 48, 48).data, kutu = {};
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 128) continue;
      const col = new THREE.Color(d[i] / 255, d[i + 1] / 255, d[i + 2] / 255), hsl = {}; col.getHSL(hsl);
      if (hsl.s < .35 || hsl.l < .2 || hsl.l > .85) continue;
      const k = Math.floor(hsl.h * 18); (kutu[k] = kutu[k] || { n: 0, r: 0, g: 0, b: 0 });
      kutu[k].n++; kutu[k].r += d[i]; kutu[k].g += d[i + 1]; kutu[k].b += d[i + 2];
    }
    const en = Object.values(kutu).sort((a, b) => b.n - a.n)[0];
    if (!en || en.n < 20) return '';
    const col = new THREE.Color(en.r / en.n / 255, en.g / en.n / 255, en.b / en.n / 255), hsl = {}; col.getHSL(hsl);
    col.setHSL(hsl.h, Math.min(.85, Math.max(.55, hsl.s)), Math.min(.52, Math.max(.4, hsl.l)));
    return '#' + col.getHexString();
  } catch { return ''; }
}
function tabelaCiz(ad, alt, renk, img) {
  if (!tabela) return;
  const { c, tex } = tabela, g = c.getContext('2d'), W = c.width, H = c.height, r = 36;
  g.clearRect(0, 0, W, H);
  g.beginPath(); g.roundRect(6, 6, W - 12, H - 12, r);
  g.fillStyle = karistir('#111827', renk || '#111827', .12); g.fill();
  g.lineWidth = 6; g.strokeStyle = renk || '#475569'; g.stroke();
  let x = 56;
  if (img) {
    const s = H - 72;
    g.save(); g.beginPath(); g.roundRect(x, 36, s, s, 28); g.clip(); g.drawImage(img, x, 36, s, s); g.restore();
    x += s + 44;
  }
  const font = '-apple-system,BlinkMacSystemFont,"Segoe UI",Inter,Roboto,sans-serif';
  let boy = 104; g.font = `700 ${boy}px ${font}`;
  while (g.measureText(ad).width > W - x - 50 && boy > 44) { boy -= 4; g.font = `700 ${boy}px ${font}`; }
  g.fillStyle = '#f8fafc'; g.textBaseline = 'middle';
  g.fillText(ad, x, alt ? H / 2 - 22 : H / 2 + 4);
  if (alt) { g.font = `500 40px ${font}`; g.fillStyle = renk ? karistir(renk, '#ffffff', .35) : '#cbd5e1'; g.fillText(alt.length > 40 ? alt.slice(0, 39) + '…' : alt, x + 2, H / 2 + 52); }
  tex.needsUpdate = true;
}
function renkUygula(renk) {
  MARKA.zemin.color.set(renk ? karistir(TABAN.zemin, renk, .12) : TABAN.zemin);
  MARKA.duvar.color.set(renk ? karistir(TABAN.duvar, renk, .1) : TABAN.duvar);
  MARKA.serit.color.set(renk || TABAN.serit);
  MARKA.hali.color.set(renk ? karistir(TABAN.zemin, renk, .32) : TABAN.zemin);
}
function markaUygula(p) {
  const m = p.marka || {};
  const imza = [p.id, p.ad, p.kategori, m.renk, m.logo, m.surum].join('|');
  if (imza === markaImza) return;
  markaImza = imza;
  const sira = ++markaSira;
  const bitir = img => {
    if (sira !== markaSira) return;
    const renk = m.renk || (img && logoRengi(img)) || '';
    renkUygula(renk);
    document.dispatchEvent(new CustomEvent('markaRengi', { detail: renk }));
    tabelaCiz(p.ad, p.kategori || '', renk, img);
  };
  if (!m.logo) return bitir(null);
  const img = new Image();
  img.onload = () => bitir(img); img.onerror = () => bitir(null);
  img.src = `/api/proje/${encodeURIComponent(p.id)}/logo?v=${m.surum || 0}`;
}

/* ================= Veriyi sahneye yansıt ================= */
let veri = null, secili = null, etiketModu = 'hepsi';
const tumMasalar = () => [...odalar.flatMap(o => o.masalar), yonetici].filter(Boolean);
function guncelle(v, sec) {
  veri = v; secili = sec || null;
  const imza = JSON.stringify(v.yerlesim);
  if (imza !== yerlesimImza) { const ilk = !yerlesimImza; yerlesimImza = imza; build(v.yerlesim); if (ilk) kameraYukle(); }
  markaUygula(v.proje);
  const deps = new Map((v.proje.departmanlar || []).map(d => [d.oda, d]));
  const ajanlar = new Map(v.ajanlar.map(a => [a.id, a]));
  const toplantidakiler = new Set(v.toplanti ? v.toplanti.katilimcilar : []);
  // masalara oturt
  const yer = new Map();
  for (const a of v.ajanlar) if (a.id !== 'main' && a.departman && a.masa != null) {
    const d = (v.proje.departmanlar || []).find(x => x.id === a.departman);
    if (d) yer.set(d.oda + ':' + a.masa, a);
  }
  let idx = 0;
  for (const o of odalar) for (const m of o.masalar) { const a = yer.get(o.i + ':' + m.ud.no); oturt(m, a && !toplantidakiler.has(a.id) ? a : null, idx++); }
  oturt(yonetici, ajanlar.get('main'), 4);
  // etiketler, ekranlar, rozetler
  for (const m of tumMasalar()) {
    const a = m.ajanId && ajanlar.get(m.ajanId);
    if (!a) { for (const s of m.ekranlar) if (s.material.map !== SCREEN.kapali) { s.material.map = SCREEN.kapali; s.material.needsUpdate = true; } m.bubble.visible = false; m.durum = 'bos'; continue; }
    const s = a.durum, st = DURUM[s] || DURUM.bos;
    const aktif = !['bos', 'cevrimdisi'].includes(s);
    // Çalışırken son 3 dakikadaki hareketi göster (ne yaptığı), yoksa işin adı
    const taze = a.sonHareket && a.guncelleme && Date.now() - a.guncelleme < 180e3;
    const hareket = taze ? String(a.sonHareket).replace(/^(\S+) (Okuyor|Yazıyor|Düzenliyor): /, '$1 $2 ') : '';
    const kisalt = t => (t && t.length > 34 ? t.slice(0, 33) + '…' : t);
    const sub = aktif ? kisalt(hareket || a.is || st.t) : (s === 'cevrimdisi' ? st.t : '');
    const gizle = etiketModu === 'calisanlar' && !aktif && !(secili && secili.id === a.id);
    const cls = 'tag ' + s + (m.boss ? ' boss' : '') + (secili && secili.tur === 'ajan' && secili.id === a.id ? ' sel' : '') + (sub ? '' : ' kisa') + (gizle ? ' gizli' : '');
    if (m.el.className !== cls) m.el.className = cls;
    const html = `<span class="dot" style="background:${st.c}"></span><span>${esc(a.ad)}${sub ? `<small>${esc(sub)}</small>` : ''}</span>`;
    if (m.html !== html) { m.html = html; m.el.innerHTML = html; }
    const map = s === 'calisiyor' ? m.tex : (SCREEN[s] || SCREEN.bos);
    for (const sc of m.ekranlar) if (sc.material.map !== map) { sc.material.map = map; sc.material.needsUpdate = true; }
    if (BADGE[s]) m.bubble.material.map = BADGE[s];
    m.durum = s;
  }
  // oda tabelaları
  for (const o of odalar) {
    const d = deps.get(o.i);
    const kisiler = o.masalar.filter(m => m.ajanId);
    const cal = kisiler.filter(m => ['calisiyor', 'dusunuyor'].includes(m.durum)).length;
    const sh = d ? `${esc(d.ad)}<span>${cal ? cal + ' çalışıyor' : kisiler.length + ' kişi'}</span>` : `Boş oda<span>+ departman</span>`;
    if (o.html !== sh) { o.html = sh; o.sign.innerHTML = sh; }
    o.sign.classList.toggle('bosoda', !d);
    o.sign.classList.toggle('sel', !!(secili && secili.tur === 'oda' && secili.oda === o.i));
    o.zemin.material.emissive.set(secili && secili.tur === 'oda' && secili.oda === o.i ? '#ef6c3a' : '#000000');
    o.zemin.material.emissiveIntensity = .12;
  }
  // toplantı odası
  const kat = v.toplanti ? v.toplanti.katilimcilar.map(id => ajanlar.get(id)).filter(Boolean) : [];
  const ta = kat.map(a => a.id + a.renk + a.durum).join(',');
  if (ta !== toplanti.anahtar) {
    toplanti.anahtar = ta;
    for (const k of toplanti.kisiler) { world.remove(k.g); if (k.lab) { k.lab.element.remove(); k.g.remove(k.lab); } }
    toplanti.kisiler = kat.slice(0, 8).map((a, i) => {
      const [x, z, r] = toplanti.koltuklar[i];
      const g = group(world, x, 0, z, r);
      const p = person(g, a.renk || PALETTE[i], i + 3, 0, .66, 0);
      p.g.traverse(o => { if (o.isMesh) { o.userData = { tur: 'ajan', id: a.id }; clickable.push(o); } });
      const el = document.createElement('div'); el.className = 'tag kisa ' + a.durum;
      el.innerHTML = `<span class="dot" style="background:${(DURUM[a.durum] || DURUM.bos).c}"></span><span>${esc(a.ad)}</span>`;
      el.addEventListener('pointerdown', e => e.stopPropagation());
      el.addEventListener('click', e => { e.stopPropagation(); cb.secim({ tur: 'ajan', id: a.id }); });
      const lab = new CSS2DObject(el); lab.position.set(0, 2.5, 0); g.add(lab);
      return { g, ...p, lab, durum: a.durum, phase: i };
    });
  }
  const tsh = v.toplanti ? `Toplantı odası<span>${kat.length} kişi toplantıda</span>` : 'Toplantı odası<span>boş</span>';
  if (toplanti.html !== tsh) { toplanti.html = tsh; toplanti.sign.innerHTML = tsh; }
  toplanti.sign.classList.toggle('sel', !!(secili && secili.tur === 'toplanti'));
  // seçim halkası
  const hm = secili && secMasa(secili);
  if (hm) { const p = hm.g.getWorldPosition(new THREE.Vector3()); halka.position.set(p.x, p.y + .06, p.z + .55); halka.visible = true; } else halka.visible = false;
}
function secMasa(s) {
  if (s.tur === 'ajan') return tumMasalar().find(m => m.ajanId === s.id);
  if (s.tur === 'masa') return (odalar[s.oda] || { masalar: [] }).masalar[s.no];
  return null;
}
function odakNoktasi(s) {
  if (!s) return null;
  if (s.tur === 'oda' && odalar[s.oda]) return new THREE.Vector3(odalar[s.oda].cx, 0, odalar[s.oda].cz);
  if (s.tur === 'toplanti') return new THREE.Vector3(toplanti.cx, 0, toplanti.cz);
  if (s.tur === 'ajan' && v_toplantida(s.id)) return new THREE.Vector3(toplanti.cx, 0, toplanti.cz);
  const m = secMasa(s); return m ? m.g.getWorldPosition(new THREE.Vector3()) : null;
}
const v_toplantida = id => veri && veri.toplanti && veri.toplanti.katilimcilar.includes(id);

/* ================= Dokunma ve fare ================= */
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
let downAt = null, focus = null, focusZoom = 1.6;
function vur(e) {
  const r = labelR.domElement.getBoundingClientRect();
  ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ptr, camera);
  const hit = ray.intersectObjects(clickable, false).find(h => h.object.userData && h.object.userData.tur);
  return hit ? hit.object.userData : null;
}
labelR.domElement.addEventListener('pointerdown', e => { downAt = [e.clientX, e.clientY]; cb.dokunuldu && cb.dokunuldu(); });
labelR.domElement.addEventListener('pointerup', e => {
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 6) return;
  const u = vur(e);
  if (!u) return cb.secim(null);
  if (u.tur === 'masa') { const m = secMasa(u); return cb.secim(m && m.ajanId ? { tur: 'ajan', id: m.ajanId } : { tur: 'masa', oda: u.oda, no: u.no }); }
  cb.secim(u.tur === 'oda' ? { tur: 'oda', oda: u.oda } : u.tur === 'toplanti' ? { tur: 'toplanti' } : { tur: 'ajan', id: u.id });
});
let sonHover = 0;
labelR.domElement.addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse' || !world || performance.now() - sonHover < 60) return;
  sonHover = performance.now();
  const u = vur(e);
  labelR.domElement.style.cursor = u ? 'pointer' : '';
  const m = u && (u.tur === 'masa' ? secMasa(u) : u.tur === 'ajan' ? tumMasalar().find(x => x.ajanId === u.id) : null);
  if (m && uzerinde) { const p = m.g.getWorldPosition(new THREE.Vector3()); uzerinde.position.set(p.x, p.y + .05, p.z + .55); uzerinde.visible = true; }
  else if (uzerinde) uzerinde.visible = false;
  for (const o of odalar) o.sign.classList.toggle('hover', !!(u && u.tur === 'oda' && u.oda === o.i));
});
controls.addEventListener('start', () => { focus = null; });
let kayitZaman = null;
controls.addEventListener('end', () => { clearTimeout(kayitZaman); kayitZaman = setTimeout(kameraKaydet, 600); });
function kameraKaydet() { try { localStorage.setItem('ofisKamera', JSON.stringify({ t: controls.target.toArray(), p: camera.position.toArray(), z: camera.zoom, m: isMobile() })); } catch {} }
function kameraYukle() {
  resetView();
  try { const k = JSON.parse(localStorage.getItem('ofisKamera') || 'null'); if (k && k.m === isMobile()) { controls.target.fromArray(k.t); camera.position.fromArray(k.p); camera.zoom = k.z; camera.updateProjectionMatrix(); } } catch {}
}

/* ================= Etiket düzenleyici: çakışanları yukarı iter ================= */
function declutter() {
  const items = [];
  const hepsi = [...tumMasalar(), ...(toplanti ? toplanti.kisiler.map(k => ({ el: k.lab.element })) : [])];
  for (const w of hepsi) {
    if (!w.el || !w.el.isConnected || w.el.classList.contains('gizli') || w.el.classList.contains('yok')) continue;
    const r = w.el.getBoundingClientRect(), sh = w.shift || 0;
    items.push({ w, l: r.left, rgt: r.right, top: r.top - sh, h: r.height });
  }
  items.sort((a, b) => b.top - a.top);
  const placed = [...odalar.map(o => o.sign), toplanti && toplanti.sign].filter(Boolean).map(s => { const b = s.getBoundingClientRect(); return { l: b.left, rgt: b.right, y: b.top, h: b.height }; });
  for (const it of items) {
    let y = it.top;
    for (let guard = 0; guard < 20; guard++) {
      const hit = placed.find(p => it.l < p.rgt + 2 && it.rgt > p.l - 2 && y < p.y + p.h + 3 && y + it.h > p.y - 3);
      if (!hit) break;
      y = hit.y - it.h - 4;
    }
    placed.push({ l: it.l, rgt: it.rgt, y, h: it.h });
    const sh = Math.round(y - it.top);
    if (sh !== (it.w.shift || 0)) { it.w.shift = sh; it.w.el.style.marginTop = sh + 'px'; }
  }
}

/* ================= Döngü ================= */
const clock = new THREE.Clock();
let frame = 0;
function poz(w, s, t, p) {
  const [a0, a1] = w.arms;
  switch (s) {
    case 'calisiyor':
      a0.rotation.x = Math.sin(t * 16 + p) * .08; a1.rotation.x = Math.cos(t * 15 + p) * .08;
      w.head.rotation.set(.12 + Math.sin(t * 2.2 + p) * .05, Math.sin(t * 1.1 + p) * .14, 0); w.body.rotation.x = .05; break;
    case 'dusunuyor': // eli çenede, başı hafif yana yatık
      a0.rotation.x = .3; a1.rotation.x = -1.05; w.head.rotation.set(-.15, Math.sin(t * .6 + p) * .2, .18); w.body.rotation.x = 0; break;
    case 'onay':
      a0.rotation.x = a1.rotation.x = .2; w.head.rotation.set(-.35, Math.sin(t * 3 + p) * .25, 0); w.body.rotation.x = 0; break;
    case 'bekliyor':
      a0.rotation.x = a1.rotation.x = .5; w.head.rotation.set(-.1, Math.sin(t * .35 + p) * .6, 0); w.body.rotation.x = -.15; break;
    case 'hata':
      a0.rotation.x = a1.rotation.x = .1; w.head.rotation.set(.35, 0, Math.sin(t * 1.5 + p) * .06); w.body.rotation.x = .12; break;
    case 'duraklatildi': case 'cevrimdisi':
      a0.rotation.x = a1.rotation.x = .6; w.head.rotation.set(.25, 0, 0); w.body.rotation.x = -.18; break;
    default:
      a0.rotation.x = a1.rotation.x = s === 'bos' ? .5 : .2;
      w.head.rotation.set(-.05, s === 'bos' ? Math.sin(t * .45 + p) * .55 : 0, 0); w.body.rotation.x = s === 'bos' ? -.12 : 0;
  }
}
// Kare sınırı: dokunurken akıcı (~60), biri çalışırken 30, ofis boşken 10 kare/sn. Ekran kartını boşuna yormaz.
let sonEtkilesim = performance.now(), sonKare = 0;
for (const ol of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'touchstart']) addEventListener(ol, () => { sonEtkilesim = performance.now(); }, { passive: true });
controls.addEventListener('change', () => { sonEtkilesim = performance.now(); });
const hareketliMi = () => tumMasalar().some(w => w.kisi && w.durum && w.durum !== 'bos' && w.durum !== 'cevrimdisi' && w.durum !== 'duraklatildi') || (toplanti && toplanti.kisiler.length);
function tick() {
  requestAnimationFrame(tick);
  const simdi = performance.now();
  const aralik = (simdi - sonEtkilesim < 2500 || focus) ? 0 : hareketliMi() ? 33 : 100;
  if (simdi - sonKare < aralik) return;
  sonKare = simdi;
  const dt = Math.min(clock.getDelta(), .1), t = clock.elapsedTime;
  for (const tx of codeTex) tx.offset.y = (tx.offset.y - dt * .06) % 1;
  for (const w of tumMasalar()) {
    if (w.kisi) poz(w.kisi, w.durum, t, w.phase);
    w.bubble.visible = !!(w.kisi && BADGE[w.durum]);
    w.bubble.position.y = 2.85 + Math.sin(t * (w.durum === 'onay' ? 6 : 3.5) + w.phase) * (w.durum === 'onay' ? .16 : .1);
  }
  if (toplanti) for (const k of toplanti.kisiler) poz(k, Math.sin(t * .7 + k.phase * 2) > .3 ? 'calisiyor' : 'dusunuyor', t, k.phase);
  if (halka && halka.visible) halka.material.opacity = .6 + Math.sin(t * 4) * .3;
  if (isiklar && frame % 5 === 0) { const r = isiklar.userData.renk, c = new THREE.Color(), k = Math.floor(t * 1.5); for (let i = 0; i < isiklar.count; i++) isiklar.setColorAt(i, c.set(r[(i + k) % 4])); isiklar.instanceColor.needsUpdate = true; }
  if (focus) {
    const delta = focus.clone().sub(controls.target).multiplyScalar(.08);
    controls.target.add(delta); camera.position.add(delta);
    if (camera.zoom < focusZoom - .01) { camera.zoom += (focusZoom - camera.zoom) * .08; camera.updateProjectionMatrix(); }
    if (delta.length() < .002) { focus = null; kameraKaydet(); }
  }
  klavyeAdim(dt);
  controls.update();
  sinirla();
  renderer.render(scene, camera); labelR.render(scene, camera);
  if (++frame % 6 === 0) declutter();
}
tick();

return {
  guncelle,
  yakinlas(kat) { focus = null; yakinlas(kat); kameraKaydet(); },
  dondur(aci) { focus = null; dondur(aci); kameraKaydet(); },
  odakla(s, zoom) {
    const p = odakNoktasi(s); if (!p) return;
    focusZoom = zoom || (isMobile() ? 1.9 : 1.4);
    p.setY(p.y > 2 ? p.y : 1);
    const w = wrap.clientWidth, h = wrap.clientHeight;
    const birim = (camera.right - camera.left) / focusZoom / w; // 1 pikselin dünyadaki karşılığı
    const sag = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
    const yukari = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    // panel açıkken nesne panelin altında kalmasın: bilgisayarda sola, telefonda yukarı kaydır
    if (w >= 820) p.addScaledVector(sag, 215 * birim);
    else p.addScaledVector(yukari, -h * .27 * birim * ((camera.top - camera.bottom) / (camera.right - camera.left)) * (w / h));
    focus = p;
  },
  sifirla() { focus = null; resetView(); kameraKaydet(); },
  etiketler(m) { etiketModu = m; if (veri) guncelle(veri, secili); },
  boyut: resize,
  temaYenile() { yerlesimImza = ''; if (veri) guncelle(veri, secili); },
};
}
