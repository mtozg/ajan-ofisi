#!/bin/bash
# Ofisin iPad/telefondan açılacak adresini yazar.
cd "$(dirname "$0")"
sudo systemctl restart ajan-ofisi 2>/dev/null; sleep 2
IP=$(tailscale ip -4 2>/dev/null | head -1)
ANAHTAR=$(node -e 'console.log(require("./ayarlar.json").erisimAnahtari||"")')
PORT=$(node -e 'console.log(require("./ayarlar.json").port||3333)')
if [ -z "$IP" ]; then echo "❌ Tailscale bağlı değil. Önce: sudo tailscale up"; exit 1; fi
if ! command -v claude >/dev/null && [ ! -x "$HOME/.local/bin/claude" ]; then echo "⚠️  Claude Code bulunamadı."; fi
echo; echo "📱 iPad'de bu adresi aç (iPad'de Tailscale açık olmalı):"; echo
echo "   http://$IP:$PORT/?anahtar=$ANAHTAR"; echo
echo "Açılınca Safari'de Paylaş → Ana Ekrana Ekle."
