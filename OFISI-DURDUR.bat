@echo off
chcp 65001 >nul
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -like '*%~dp0server.js*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }" >nul 2>nul
if not "%1"=="sessiz" ( echo Ofis durduruldu. Tekrar baslatmak icin KUR.bat veya bilgisayari yeniden baslat. & pause )
