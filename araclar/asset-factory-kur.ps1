# Asset Factory (Stardrift 3B tasarimci) PC kurulumu
# ASSET-FACTORY-KUR.bat tarafindan calistirilir. Mesajlar bilerek ASCII.
$ErrorActionPreference = 'Continue'
$ProgressPreference = 'SilentlyContinue'

function Adim($m) { Write-Host ''; Write-Host "  >> $m" -ForegroundColor Cyan }
function Tamam($m) { Write-Host "     $m" -ForegroundColor Green }
function Hata($m) { Write-Host ''; Write-Host "  HATA: $m" -ForegroundColor Red; exit 1 }

$PY_SURUM = '3.13'
$KOK = Join-Path $env:USERPROFILE '.asset-factory'
$VENV = Join-Path $KOK 'venv'
$VPY = Join-Path $VENV 'Scripts\python.exe'

# 1) Stardrift klasorunu bul
Adim 'Stardrift klasoru araniyor'
$aday = @()
if ($args.Count -gt 0 -and $args[0]) { $aday += $args[0] }
$kokler = @($env:USERPROFILE, "$env:USERPROFILE\projeler", "$env:USERPROFILE\Projeler", "$env:USERPROFILE\Documents",
            "$env:USERPROFILE\Desktop", "$env:USERPROFILE\source\repos", "$env:USERPROFILE\OneDrive\Documents", 'C:\projeler', 'C:\Projeler')
foreach ($k in $kokler) {
  if (Test-Path $k) { Get-ChildItem -Path $k -Directory -ErrorAction SilentlyContinue | ForEach-Object { $aday += $_.FullName } }
}
$SD = $null
foreach ($a in $aday) { if (Test-Path (Join-Path $a 'tools\asset_factory\factory.py')) { $SD = (Resolve-Path $a).Path; break } }
while (-not $SD) {
  Write-Host '     Bulamadim. Stardrift klasorunu bu pencereye surukleyip birak, sonra Enter:' -ForegroundColor Yellow
  $g = (Read-Host '     Klasor').Trim('"', ' ')
  if ($g -and (Test-Path (Join-Path $g 'tools\asset_factory\factory.py'))) { $SD = (Resolve-Path $g).Path }
}
$AF = Join-Path $SD 'tools\asset_factory'
Tamam "Bulundu: $SD"

# 2) Python 3.13
Adim "Python $PY_SURUM kontrol ediliyor"
$PY = $null
$olasi = @("$env:LOCALAPPDATA\Programs\Python\Python313\python.exe", "$env:ProgramFiles\Python313\python.exe")
foreach ($o in $olasi) { if (Test-Path $o) { $PY = $o; break } }
if (-not $PY) {
  try { $p = (& py "-$PY_SURUM" -c 'import sys;print(sys.executable)' 2>$null); if ($LASTEXITCODE -eq 0 -and $p) { $PY = $p.Trim() } } catch {}
}
if (-not $PY) {
  if (-not (Get-Command winget -ErrorAction SilentlyContinue)) {
    Start-Process 'https://www.python.org/downloads/release/python-3139/'
    Hata "Python $PY_SURUM yok ve otomatik kuramadim. Acilan sayfadan 'Windows installer (64-bit)' indir, kur, sonra bu dosyayi tekrar calistir."
  }
  Write-Host "     Python $PY_SURUM kuruluyor (birkac dakika surebilir)..."
  & winget install -e --id Python.Python.3.13 --scope user --silent --accept-package-agreements --accept-source-agreements | Out-Host
  foreach ($o in $olasi) { if (Test-Path $o) { $PY = $o; break } }
  if (-not $PY) { Hata 'Python kuruldu ama bulunamadi. Bilgisayari yeniden baslatip bu dosyayi tekrar calistir.' }
}
Tamam "Python: $PY"

# 3) Ayri ortam (venv) ve Blender modulu
Adim 'Asset Factory icin ayri Python ortami hazirlaniyor'
if (-not (Test-Path $VPY)) {
  New-Item -ItemType Directory -Force -Path $KOK | Out-Null
  & $PY -m venv $VENV
  if ($LASTEXITCODE -ne 0) { Hata 'Python ortami olusturulamadi.' }
}
# Ajanlar bazen python3 yazar; Windows'ta o ad yok, kopyasini koy
$VPY3 = Join-Path $VENV 'Scripts\python3.exe'
if (-not (Test-Path $VPY3)) { Copy-Item $VPY $VPY3 }
Tamam $VENV

Adim 'Blender modulu ve araclar indiriliyor (yaklasik 400 MB, sabir)'
& $VPY -m pip install --upgrade pip -q
& $VPY -m pip install 'bpy==5.3.0' numpy pillow scipy pygltflib
if ($LASTEXITCODE -ne 0) { Hata 'Paketler kurulamadi. Internet baglantisini kontrol edip tekrar dene.' }
$bv = (& $VPY -c 'import bpy;print(bpy.app.version_string)' 2>$null)
if ($LASTEXITCODE -ne 0 -or -not $bv) { Hata "Blender modulu acilmadi. 'Microsoft Visual C++ Redistributable' kurulu olmayabilir: https://aka.ms/vs/17/release/vc_redist.x64.exe" }
Tamam "Blender $bv hazir"

# 4) Ortam degiskenleri (kalici, sadece bu kullanici)
Adim 'Ortam ayarlari yapiliyor'
$scripts = Join-Path $VENV 'Scripts'
$uPath = [Environment]::GetEnvironmentVariable('Path', 'User'); if (-not $uPath) { $uPath = '' }
$parca = $uPath.Split(';') | Where-Object { $_ -and ($_ -ne $scripts) }
[Environment]::SetEnvironmentVariable('Path', (@($scripts) + $parca) -join ';', 'User')
[Environment]::SetEnvironmentVariable('TMPDIR', $env:TEMP, 'User')
Tamam 'python komutu artik Asset Factory ortamini kullanir'

# 5) Kontrol araclari (Node)
Adim 'Kontrol araclari kuruluyor (Node paketleri ve test tarayicisi)'
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) { Hata 'npm bulunamadi. Node.js kurulu olmali (ofis icin zaten kurmustun; bilgisayari yeniden baslat).' }
Push-Location $AF
try {
  & npm ci --no-audit --no-fund | Out-Host
  if ($LASTEXITCODE -ne 0) { & npm install --no-audit --no-fund --no-package-lock | Out-Host }
  & npm install --no-save --no-package-lock --no-audit --no-fund playwright | Out-Host
  & npx --yes playwright install chromium | Out-Host
  if ($LASTEXITCODE -ne 0) { Write-Host '     Uyari: test tarayicisi kurulamadi; oyun ici ekran testi calismayabilir.' -ForegroundColor Yellow }
  # Repoda degisiklik birakma (otomatik guncellemeyi bozmasin)
  & git -C $SD checkout -- tools/asset_factory/package.json tools/asset_factory/package-lock.json 2>$null
} finally { Pop-Location }
Tamam 'Node araclari hazir'

# 6) Deneme
Adim 'Deneme: fabrika durumu okunuyor'
Push-Location $AF
try {
  $env:TMPDIR = $env:TEMP
  & $VPY factory.py status | Select-Object -First 15 | Out-Host
  if ($LASTEXITCODE -ne 0) { Hata 'factory.py status calismadi.' }
} finally { Pop-Location }

Write-Host ''
Write-Host '  ==========================================' -ForegroundColor Green
Write-Host '   Asset Factory bu PC''de calismaya hazir.' -ForegroundColor Green
Write-Host '  ==========================================' -ForegroundColor Green
Write-Host "   Python ortami : $VENV"
Write-Host "   Stardrift     : $SD"
Write-Host ''
Write-Host '   Son adim: ofiste Stardrift projesinde Asset Factory''ye tikla,'
Write-Host '   "Devam ettir" de (duraklatmayi kaldir).'
exit 0
