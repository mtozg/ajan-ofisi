#!/bin/bash
# Ajan Ofisi — Oracle (Ubuntu) sunucuya tek komutla kurulum.
# Tekrar çalıştırmak güvenlidir: eksik olanı kurar, var olanı günceller.
set -e
DEPO="https://github.com/mtozg/ajan-ofisi"
KLASOR="$HOME/ajan-ofisi"
echo; echo "=== 1/6 Gerekli paketler ==="
sudo apt-get update -y -qq
sudo apt-get install -y -qq curl git ca-certificates iptables-persistent >/dev/null 2>&1 || sudo apt-get install -y -qq curl git ca-certificates

echo "=== 2/6 Node.js ==="
if ! node -v 2>/dev/null | grep -qE '^v(2[2-9]|[3-9][0-9])'; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash - >/dev/null
  sudo apt-get install -y -qq nodejs
fi
node -v

echo "=== 3/6 Claude Code ==="
export PATH="$HOME/.local/bin:$PATH"
grep -q '.local/bin' ~/.bashrc || echo 'export PATH="$HOME/.local/bin:$PATH"' >> ~/.bashrc
command -v claude >/dev/null || curl -fsSL https://claude.ai/install.sh | bash

echo "=== 4/6 Tailscale ==="
command -v tailscale >/dev/null || curl -fsSL https://tailscale.com/install.sh | sh
# Oracle'ın hazır güvenlik duvarı Tailscale trafiğini engeller; sadece Tailscale'e izin ver
sudo iptables -C INPUT -i tailscale0 -j ACCEPT 2>/dev/null || sudo iptables -I INPUT -i tailscale0 -j ACCEPT
sudo netfilter-persistent save >/dev/null 2>&1 || true

echo "=== 5/6 Ofis dosyaları ==="
if [ -d "$KLASOR/.git" ]; then git -C "$KLASOR" pull -q; else git clone -q "$DEPO" "$KLASOR"; fi
cd "$KLASOR"
mkdir -p "$HOME/projeler" veri
node kurulum.js --otomatik-yok
node -e '
const fs=require("fs"),f="ayarlar.json",a=JSON.parse(fs.readFileSync(f,"utf8"));
a.calismaKlasoru=process.env.HOME+"/projeler"; a.claudeKomutu=process.env.HOME+"/.local/bin/claude";
fs.writeFileSync(f,JSON.stringify(a,null,2));'

echo "=== 6/6 Ofisi sürekli açık tut ==="
sudo tee /etc/systemd/system/ajan-ofisi.service >/dev/null <<SERVIS
[Unit]
Description=Ajan Ofisi
After=network-online.target tailscaled.service
Wants=network-online.target

[Service]
User=$USER
WorkingDirectory=$KLASOR
Environment=HOME=$HOME
Environment=PATH=$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin
ExecStart=$(command -v node) $KLASOR/server.js
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
SERVIS
sudo systemctl daemon-reload
sudo systemctl enable -q ajan-ofisi
sudo systemctl restart ajan-ofisi
chmod +x "$KLASOR/adres.sh"

echo
echo "✅ Kurulum bitti."
tailscale status >/dev/null 2>&1 || echo "👉 Sıradaki: sudo tailscale up   (çıkan linki iPad'de aç, giriş yap)"
[ -f "$HOME/.claude/.credentials.json" ] || echo "👉 Sonra: claude   (giriş yap, bitince /exit yaz)"
echo "👉 En son: ~/ajan-ofisi/adres.sh   (iPad'de açacağın adresi verir)"
