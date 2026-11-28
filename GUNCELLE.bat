@echo off
chcp 65001 >nul
rem Kendini gecici klasore kopyalayip oradan calisir; guncelleme bu dosyanin ustune yazinca sorun cikmasin diye.
if not "%~1"=="kopya" (
  copy /y "%~f0" "%TEMP%\ajan-ofisi-guncelle.bat" >nul
  "%TEMP%\ajan-ofisi-guncelle.bat" kopya "%~dp0"
  exit /b
)
title Ajan Ofisi - Guncelleme
set "OFIS=%~2"
cd /d "%OFIS%"
echo.
echo  === Ajan Ofisi guncelleniyor ===
echo.
where git >nul 2>nul
if errorlevel 1 (
  echo  Git bulunamadi. git-scm.com adresinden Git'i kur, sonra tekrar dene.
  pause
  exit /b 1
)
call "%OFIS%OFISI-DURDUR.bat" sessiz
if not exist ".git" (
  echo  Ilk guncelleme: klasor GitHub'a baglaniyor...
  git init -q
  git remote add origin https://github.com/mtozg/ajan-ofisi.git
)
git fetch -q origin main
if errorlevel 1 (
  echo  GitHub'a ulasilamadi. Internet baglantini kontrol et.
  echo  Ofis eski haliyle tekrar aciliyor.
  call "%OFIS%KUR.bat"
  exit /b 1
)
rem Sadece ofisin kendi dosyalari degisir. ayarlar.json ve veri klasoru GitHub'da olmadigi icin korunur.
git checkout -q -f -B main origin/main
echo  Guncellendi:
git log -1 --format="   %%s (%%cd)" --date=format:"%%d.%%m.%%Y %%H:%%M"
echo.
call "%OFIS%KUR.bat"
