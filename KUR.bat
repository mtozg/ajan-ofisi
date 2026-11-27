@echo off
chcp 65001 >nul
title Ajan Ofisi - Kurulum
cd /d "%~dp0"
echo.
echo  === Ajan Ofisi kuruluyor ===
echo.
where node >nul 2>nul
if errorlevel 1 (
  echo  Node.js bulunamadi. Simdi indirme sayfasi acilacak.
  echo  "LTS" yazan surumu indir, kur, sonra bu dosyaya tekrar cift tikla.
  start "" https://nodejs.org/
  pause
  exit /b 1
)
call "%~dp0OFISI-DURDUR.bat" sessiz
node kurulum.js %*
if errorlevel 1 ( pause & exit /b 1 )
echo.
echo  Ofis arka planda baslatiliyor...
if exist "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\AjanOfisi.vbs" (
  wscript "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\AjanOfisi.vbs"
) else (
  start "Ajan Ofisi" node "%~dp0server.js"
)
timeout /t 3 >nul
start "" http://localhost:3333
echo.
echo  Tamam! Tarayicida ofis acildi.
echo  Telefona baglamak icin: ofiste Menu - Telefona bagla - QR kodu telefonla okut.
echo  Windows "erisime izin ver" diye sorarsa "Ozel aglar" isaretli olarak izin ver.
echo.
pause
