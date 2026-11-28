@echo off
chcp 65001 >nul
title Asset Factory - PC kurulumu
cd /d "%~dp0"
echo.
echo  === Asset Factory (3B tasarimci) bu PC'ye kuruluyor ===
echo  Python 3.13, Blender modulu ve kontrol araclari kurulacak.
echo  Ilk seferde 10-20 dakika surebilir. Pencereyi kapatma.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0araclar\asset-factory-kur.ps1" %*
if errorlevel 1 (
  echo.
  echo  Kurulum tamamlanmadi. Yukaridaki mesaja bak, ekran goruntusunu Claude'a at.
  pause
  exit /b 1
)
echo.
echo  Ofis yeni ayarlarla yeniden baslatiliyor...
set "PATH=%USERPROFILE%\.asset-factory\venv\Scripts;%PATH%"
set "TMPDIR=%TEMP%"
call "%~dp0OFISI-DURDUR.bat" sessiz
if exist "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\AjanOfisi.vbs" (
  wscript "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\AjanOfisi.vbs"
) else (
  start "Ajan Ofisi" node "%~dp0server.js"
)
timeout /t 3 >nul
start "" http://localhost:3333
echo.
echo  Tamam! Ofiste Stardrift - Asset Factory - "Devam ettir" de.
echo.
pause
