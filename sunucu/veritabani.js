'use strict';
// Ofisin tek veritabanı: veri/ofis.db (SQLite, Node.js'in kendi içinde gelir, ek kurulum gerekmez).
// Not: Node 22'de "deneysel" uyarısı verir; bu uyarı sadece gizlenir, işleyişi etkilemez.
const _emit = process.emitWarning;
process.emitWarning = function (w, ...rest) {
  if (String(w && w.message || w).includes('SQLite')) return;
  return _emit.call(process, w, ...rest);
};
let sqlite;
try { sqlite = require('node:sqlite'); } catch {
  console.error('\n❌ Bu Node.js sürümü çok eski. nodejs.org adresinden "LTS" sürümünü kur (22.13 veya üstü), sonra tekrar dene.\n');
  process.exit(1);
}
const fs = require('fs');
const path = require('path');

const SEMA = `
CREATE TABLE IF NOT EXISTS ayarlar (anahtar TEXT PRIMARY KEY, deger TEXT);
CREATE TABLE IF NOT EXISTS projeler (
  id TEXT PRIMARY KEY, ad TEXT NOT NULL, aciklama TEXT DEFAULT '', kategori TEXT DEFAULT '',
  durum TEXT DEFAULT 'aktif', klasor TEXT DEFAULT '', talimatlar TEXT DEFAULT '', varsayilan_model TEXT DEFAULT '',
  izinler TEXT DEFAULT '{}', ek_klasorler TEXT DEFAULT '[]', baglantilar TEXT DEFAULT '', sira INTEGER DEFAULT 0, olusturma INTEGER);
CREATE TABLE IF NOT EXISTS departmanlar (
  id TEXT PRIMARY KEY, proje_id TEXT NOT NULL, ad TEXT NOT NULL, aciklama TEXT DEFAULT '', oda INTEGER DEFAULT 0, olusturma INTEGER);
CREATE TABLE IF NOT EXISTS ajanlar (
  id TEXT PRIMARY KEY, kod TEXT NOT NULL, ad TEXT, rol TEXT DEFAULT '', aciklama TEXT DEFAULT '', saglayici TEXT DEFAULT 'claude-code',
  model TEXT DEFAULT '', araclar TEXT DEFAULT '', yetenekler TEXT DEFAULT '', renk TEXT DEFAULT '', dosya TEXT DEFAULT '',
  kapsam TEXT DEFAULT 'genel', durum TEXT DEFAULT 'aktif', duraklatildi INTEGER DEFAULT 0, olusturma INTEGER, guncelleme INTEGER);
CREATE TABLE IF NOT EXISTS atamalar (
  ajan_id TEXT NOT NULL, proje_id TEXT NOT NULL, departman_id TEXT, masa INTEGER, izinler TEXT DEFAULT '{}',
  aktif INTEGER DEFAULT 1, olusturma INTEGER, PRIMARY KEY (ajan_id, proje_id));
CREATE TABLE IF NOT EXISTS gorevler (
  id TEXT PRIMARY KEY, proje_id TEXT NOT NULL, ajan_id TEXT DEFAULT '', departman_id TEXT DEFAULT '', baslik TEXT NOT NULL,
  aciklama TEXT DEFAULT '', beklenen_cikti TEXT DEFAULT '', durum TEXT DEFAULT 'havuz', oncelik TEXT DEFAULT 'normal',
  son_tarih TEXT DEFAULT '', bagimliliklar TEXT DEFAULT '[]', gerekli_araclar TEXT DEFAULT '', onay_gerekli INTEGER DEFAULT 0,
  akis_id TEXT DEFAULT '', adim INTEGER, tur TEXT DEFAULT 'gorev', sonuc TEXT DEFAULT '', kaynak TEXT DEFAULT 'elle', son_tarih_uyarisi INTEGER DEFAULT 0,
  olusturma INTEGER, guncelleme INTEGER);
CREATE TABLE IF NOT EXISTS calistirmalar (
  id TEXT PRIMARY KEY, proje_id TEXT NOT NULL, gorev_id TEXT DEFAULT '', ajan_id TEXT DEFAULT '', hedef TEXT DEFAULT '',
  tur TEXT DEFAULT 'gorev', ad TEXT DEFAULT '', talimat TEXT DEFAULT '', calistirici TEXT DEFAULT 'claude-code',
  durum TEXT DEFAULT 'sirada', oturum_id TEXT DEFAULT '', deneme INTEGER DEFAULT 1, devam INTEGER DEFAULT 0,
  olusturma INTEGER, baslangic INTEGER, bitis INTEGER, son_hareket INTEGER, sonuc TEXT DEFAULT '', hata TEXT DEFAULT '',
  maliyet REAL, girdi_token INTEGER, cikti_token INTEGER, tur_sayisi INTEGER, kaynak TEXT DEFAULT 'elle', ayar TEXT DEFAULT '{}');
CREATE TABLE IF NOT EXISTS calistirma_kayitlari (
  id INTEGER PRIMARY KEY AUTOINCREMENT, calistirma_id TEXT NOT NULL, zaman INTEGER, tur TEXT, ajan_id TEXT DEFAULT '', metin TEXT, ek TEXT DEFAULT '');
CREATE TABLE IF NOT EXISTS olaylar (
  id INTEGER PRIMARY KEY AUTOINCREMENT, proje_id TEXT, ajan_id TEXT, tur TEXT, metin TEXT, ek TEXT DEFAULT '', zaman INTEGER);
CREATE TABLE IF NOT EXISTS zamanlamalar (
  id TEXT PRIMARY KEY, proje_id TEXT NOT NULL, ad TEXT, tur TEXT, siklik TEXT, saat TEXT, dakika INTEGER, gun INTEGER,
  talimat TEXT DEFAULT '', hedef TEXT DEFAULT '', aktif INTEGER DEFAULT 1, son_calisma INTEGER, son_anahtar TEXT DEFAULT '', olusturma INTEGER);
CREATE TABLE IF NOT EXISTS onaylar (
  id TEXT PRIMARY KEY, proje_id TEXT, calistirma_id TEXT DEFAULT '', ajan_id TEXT DEFAULT '', arac TEXT, ozet TEXT, ayrinti TEXT DEFAULT '',
  durum TEXT DEFAULT 'bekliyor', notu TEXT DEFAULT '', olusturma INTEGER, karar_zamani INTEGER);
CREATE TABLE IF NOT EXISTS akislar (
  id TEXT PRIMARY KEY, proje_id TEXT NOT NULL, tur TEXT DEFAULT 'akis', ad TEXT, amac TEXT DEFAULT '', adimlar TEXT DEFAULT '[]',
  durum TEXT DEFAULT 'hazir', mevcut_adim INTEGER DEFAULT 0, gorev_id TEXT DEFAULT '', sonuc TEXT DEFAULT '', olusturma INTEGER, guncelleme INTEGER);
CREATE TABLE IF NOT EXISTS bildirimler (
  id INTEGER PRIMARY KEY AUTOINCREMENT, proje_id TEXT, tur TEXT, baslik TEXT, metin TEXT DEFAULT '', hedef TEXT DEFAULT '{}',
  okundu INTEGER DEFAULT 0, zaman INTEGER);
CREATE INDEX IF NOT EXISTS i_olay_proje ON olaylar(proje_id, zaman);
CREATE INDEX IF NOT EXISTS i_olay_ajan ON olaylar(ajan_id, zaman);
CREATE INDEX IF NOT EXISTS i_cal_proje ON calistirmalar(proje_id, olusturma);
CREATE INDEX IF NOT EXISTS i_kayit ON calistirma_kayitlari(calistirma_id, id);
CREATE INDEX IF NOT EXISTS i_gorev ON gorevler(proje_id, durum);
`;

function ac(dosya) {
  fs.mkdirSync(path.dirname(dosya), { recursive: true });
  const db = new sqlite.DatabaseSync(dosya);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 3000;');
  db.exec(SEMA);
  const onbellek = new Map();
  const hazirla = sql => { let s = onbellek.get(sql); if (!s) { s = db.prepare(sql); onbellek.set(sql, s); } return s; };
  const temiz = p => p.map(v => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v));
  const api = {
    ham: db,
    hepsi: (sql, ...p) => hazirla(sql).all(...temiz(p)),
    bir: (sql, ...p) => hazirla(sql).get(...temiz(p)),
    yap: (sql, ...p) => hazirla(sql).run(...temiz(p)),
    islem(fn) { db.exec('BEGIN'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } },
    // Basit ekle/güncelle: nesnedeki alanları kolonlara yazar
    ekle(tablo, o) {
      const k = Object.keys(o);
      return api.yap(`INSERT INTO ${tablo} (${k.join(',')}) VALUES (${k.map(() => '?').join(',')})`, ...k.map(x => o[x]));
    },
    guncelle(tablo, id, o, idKolon = 'id') {
      const k = Object.keys(o); if (!k.length) return;
      return api.yap(`UPDATE ${tablo} SET ${k.map(x => x + '=?').join(',')} WHERE ${idKolon}=?`, ...k.map(x => o[x]), id);
    },
    ayar(anahtar, deger) {
      if (deger === undefined) { const r = api.bir('SELECT deger FROM ayarlar WHERE anahtar=?', anahtar); return r ? JSON.parse(r.deger) : undefined; }
      api.yap('INSERT INTO ayarlar (anahtar, deger) VALUES (?, ?) ON CONFLICT(anahtar) DO UPDATE SET deger=excluded.deger', anahtar, JSON.stringify(deger));
    },
  };
  return api;
}

const json = (s, v) => { try { return s ? JSON.parse(s) : v; } catch { return v; } };
module.exports = { ac, json };
