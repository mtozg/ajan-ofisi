#!/usr/bin/env node
'use strict';
// Ajan Ofisi kurulumu. Tekrar çalıştırmak güvenlidir (var olanı günceller).
//   node kurulum.js                 -> her şeyi kur (kancalar + telefondan erişim + bilgisayar açılınca başlat)
//   node kurulum.js --sadece-bu-pc  -> telefondan erişimi açma
//   node kurulum.js --otomatik-yok  -> bilgisayar açılınca ofisi başlatma
//   node kurulum.js --kaldir        -> kancaları ve otomatik başlatmayı kaldır (verilere dokunmaz)
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const { execSync } = require('child_process');

const args = process.argv.slice(2);
const KALDIR = args.includes('--kaldir');
const ROOT = __dirname;
const WIN = process.platform === 'win32', MAC = process.platform === 'darwin';

// 1) Node sürümü
const [ana, alt] = process.versions.node.split('.').map(Number);
if (ana < 22 || (ana === 22 && alt < 13)) {
  console.error(`\n❌ Node.js sürümün eski (${process.versions.node}). En az 22.13 gerekiyor.\n   https://nodejs.org adresinden "LTS" yazan sürümü indirip kur, sonra bunu tekrar çalıştır.\n`);
  process.exit(1);
}

// 2) Claude Code kancaları (~/.claude/settings.json)
const hedef = path.join(os.homedir(), '.claude', 'settings.json');
const komut = `node "${path.join(ROOT, 'hooks', 'send.js')}"`;
fs.mkdirSync(path.dirname(hedef), { recursive: true });
let s = {};
if (fs.existsSync(hedef)) {
  const ham = fs.readFileSync(hedef, 'utf8');
  fs.writeFileSync(hedef + '.yedek', ham);
  try { s = JSON.parse(ham); } catch { console.error('❌ Claude ayar dosyası okunamadı, dokunmadım: ' + hedef); process.exit(1); }
}
s.hooks = s.hooks || {};
const OLAYLAR = ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'Notification', 'SubagentStop', 'Stop'];
const bizim = g => (g.hooks || []).some(h => /hooks[\\/]+send\.js/.test(h.command || ''));
for (const ev of OLAYLAR) {
  const liste = (s.hooks[ev] || []).filter(g => !bizim(g)); // eski kayıtları temizle (klasör değişmiş olabilir)
  if (!KALDIR) {
    const giris = { hooks: [{ type: 'command', command: komut, timeout: ev === 'PreToolUse' ? 900 : 5 }] };
    if (ev === 'PreToolUse' || ev === 'PostToolUse') giris.matcher = '*';
    liste.push(giris);
  }
  if (liste.length) s.hooks[ev] = liste; else delete s.hooks[ev];
}
if (!Object.keys(s.hooks).length) delete s.hooks;
fs.writeFileSync(hedef, JSON.stringify(s, null, 2));
console.log((KALDIR ? '🧹 Claude Code bağlantısı kaldırıldı' : '✅ Claude Code ofise bağlandı') + ` (${hedef})`);

// 3) Ayarlar: telefondan erişim ve anahtar
const AYAR = path.join(ROOT, 'ayarlar.json');
let ayar = {};
try { ayar = JSON.parse(fs.readFileSync(AYAR, 'utf8')); } catch {}
if (!KALDIR) {
  ayar.port = ayar.port || 3333;
  ayar.kullaniciAdi = ayar.kullaniciAdi || os.userInfo().username;
  if (!args.includes('--sadece-bu-pc')) {
    ayar.telefondanErisim = true;
    if (String(ayar.erisimAnahtari || '').length < 12) ayar.erisimAnahtari = crypto.randomBytes(12).toString('base64url');
  }
  fs.writeFileSync(AYAR, JSON.stringify(ayar, null, 2));
  console.log(ayar.telefondanErisim ? '✅ Telefondan erişim açık (şifreli bağlantı anahtarıyla)' : 'ℹ️  Telefondan erişim kapalı');
}

// 4) Bilgisayar açılınca ofisi arka planda başlat
const node = process.execPath;
const log = path.join(ROOT, 'veri', 'sunucu.log');
if (WIN) {
  const baslangic = path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', 'AjanOfisi.vbs');
  if (KALDIR || args.includes('--otomatik-yok')) { if (fs.existsSync(baslangic)) { fs.unlinkSync(baslangic); console.log('🧹 Otomatik başlatma kaldırıldı'); } }
  else {
    fs.mkdirSync(path.dirname(log), { recursive: true });
    const vbs = `Set s = CreateObject("WScript.Shell")\r\ns.CurrentDirectory = "${ROOT}"\r\ns.Run "cmd /c """"${node}"" ""${path.join(ROOT, 'server.js')}"" >> ""${log}"" 2>&1""", 0, False\r\n`;
    fs.writeFileSync(baslangic, vbs);
    console.log('✅ Bilgisayar açılınca ofis arka planda kendiliğinden başlayacak');
  }
} else if (MAC) {
  const plist = path.join(os.homedir(), 'Library', 'LaunchAgents', 'com.ajanofisi.plist');
  try { execSync(`launchctl unload "${plist}" 2>/dev/null`); } catch {}
  if (KALDIR || args.includes('--otomatik-yok')) { if (fs.existsSync(plist)) { fs.unlinkSync(plist); console.log('🧹 Otomatik başlatma kaldırıldı'); } }
  else {
    fs.mkdirSync(path.dirname(plist), { recursive: true }); fs.mkdirSync(path.dirname(log), { recursive: true });
    const yol = [path.dirname(node), '/usr/local/bin', '/opt/homebrew/bin', '/usr/bin', '/bin', path.join(os.homedir(), '.local', 'bin'), path.join(os.homedir(), '.npm-global', 'bin')].join(':');
    fs.writeFileSync(plist, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>com.ajanofisi</string>
<key>ProgramArguments</key><array><string>${node}</string><string>${path.join(ROOT, 'server.js')}</string></array>
<key>WorkingDirectory</key><string>${ROOT}</string>
<key>EnvironmentVariables</key><dict><key>PATH</key><string>${yol}</string></dict>
<key>RunAtLoad</key><true/><key>KeepAlive</key><true/>
<key>StandardOutPath</key><string>${log}</string><key>StandardErrorPath</key><string>${log}</string>
</dict></plist>`);
    console.log('✅ Bilgisayar açılınca ofis arka planda kendiliğinden başlayacak');
  }
}

if (!KALDIR) {
  try { execSync(WIN ? 'where claude' : 'command -v claude', { stdio: 'ignore' }); }
  catch { console.log('\n⚠️  "claude" komutu bulunamadı. Ofis açılır ama çalışanlar iş yapamaz.\n   Claude Code’u kur: https://docs.claude.com/en/docs/claude-code/setup'); }
  console.log('\nℹ️  Açık olan Claude Code pencerelerini kapatıp yeniden aç ki ofise bağlansınlar.');
}
