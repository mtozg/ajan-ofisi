#!/bin/bash
# Mac için: çift tıkla (ilk seferde sağ tık → Aç)
cd "$(dirname "$0")"
echo; echo "=== Ajan Ofisi kuruluyor ==="; echo
if ! command -v node >/dev/null; then
  echo "Node.js bulunamadı. İndirme sayfası açılıyor: LTS sürümünü kur, sonra bunu tekrar çalıştır."
  open https://nodejs.org/; read -p "Kapatmak için Enter"; exit 1
fi
pkill -f "$(pwd)/server.js" 2>/dev/null
node kurulum.js "$@" || { read -p "Kapatmak için Enter"; exit 1; }
if [ -f ~/Library/LaunchAgents/com.ajanofisi.plist ]; then
  launchctl load ~/Library/LaunchAgents/com.ajanofisi.plist
else
  nohup node "$(pwd)/server.js" > veri/sunucu.log 2>&1 &
fi
sleep 3; open http://localhost:3333
echo; echo "Tamam! Telefona bağlamak için ofiste Menü → Telefona bağla → QR kodu okut."; echo
read -p "Kapatmak için Enter"
