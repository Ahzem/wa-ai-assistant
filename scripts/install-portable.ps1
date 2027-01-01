# One-step installer for the portable WhatsApp AI Assistant package.
# Installs into %LOCALAPPDATA%\Programs\WaAiAssistant, creates Start Menu shortcut,
# optionally enables autostart, sets up the WhatsApp WebView2 bridge (one UAC prompt),
# restarts WhatsApp Desktop, and launches the assistant in the system tray.

$ErrorActionPreference = "Stop"

Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host "  WhatsApp AI Translator & Assistant - Easy Setup" -ForegroundColor Cyan
Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host ""

$scriptDir = $PSScriptRoot
$rootDir = Split-Path -Parent $scriptDir
$exeSource = if (Test-Path (Join-Path $rootDir "wa-ai-assistant.exe")) {
    Join-Path $rootDir "wa-ai-assistant.exe"
} else {
    Join-Path $rootDir "target\release\wa-ai-assistant.exe"
}

if (-not (Test-Path $exeSource)) {
    Write-Host "ERROR: wa-ai-assistant.exe not found!" -ForegroundColor Red
    Write-Host "If you cloned from Git, either extract the portable ZIP or build first." -ForegroundColor Yellow
    exit 1
}

# 1. Copy files to user-local Programs folder
$installDir = Join-Path $env:LOCALAPPDATA "Programs\WaAiAssistant"
$targetScripts = Join-Path $installDir "scripts"
New-Item -ItemType Directory -Force -Path $targetScripts | Out-Null

Write-Host "[1/4] Installing files to $installDir ..."
Get-Process -Name "wa-ai-assistant" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 400

Copy-Item $exeSource (Join-Path $installDir "wa-ai-assistant.exe") -Force
foreach ($f in @("enable-cdp.ps1", "disable-cdp.ps1", "install.ps1", "uninstall.ps1", "install-portable.ps1", "check-status.ps1", "update.ps1", "update-from-github.ps1")) {
    $src = Join-Path $scriptDir $f
    if (Test-Path $src) { Copy-Item $src $targetScripts -Force }
}
foreach ($bat in @("UPDATE-FROM-GITHUB.bat", "CHECK-STATUS.bat", "UNINSTALL.bat")) {
    $src = Join-Path $rootDir $bat
    if (Test-Path $src) { Copy-Item $src $installDir -Force }
}

# 2. Create Start Menu shortcut
Write-Host "[2/4] Creating Start Menu shortcut..."
$startMenuDir = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs"
$shortcutPath = Join-Path $startMenuDir "WhatsApp AI Assistant.lnk"
$ws = New-Object -ComObject WScript.Shell
$sc = $ws.CreateShortcut($shortcutPath)
$sc.TargetPath = Join-Path $installDir "wa-ai-assistant.exe"
$sc.WorkingDirectory = $installDir
$sc.Description = "WhatsApp AI Translator & Communication Assistant"
$sc.Save()

# 3. Ask about Windows startup
Write-Host ""
$ans = Read-Host "Start automatically when Windows signs in? (Y/N) [default: Y]"
if ($ans -eq "" -or $ans -match "^[Yy]") {
    $runKey = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run"
    New-ItemProperty -Path $runKey -Name "WaAiAssistant" -Value "`"$(Join-Path $installDir 'wa-ai-assistant.exe')`"" -PropertyType String -Force | Out-Null
    Write-Host "  -> Auto-start enabled." -ForegroundColor Green
}

# 4. Configure WhatsApp Desktop WebView2 CDP bridge (one-time Admin UAC prompt)
Write-Host ""
Write-Host "[3/4] Enabling WhatsApp Desktop bridge (a Windows Admin prompt will pop up)..." -ForegroundColor Yellow
& (Join-Path $targetScripts "enable-cdp.ps1") -RestartWhatsApp

# 5. Launch assistant in the system tray
Write-Host ""
Write-Host "[4/4] Starting WhatsApp AI Assistant in your system tray..."
Start-Process (Join-Path $installDir "wa-ai-assistant.exe") -WorkingDirectory $installDir

Write-Host ""
Write-Host "=====================================================" -ForegroundColor Green
Write-Host "  DONE! Next step (takes 1 minute):" -ForegroundColor Green
Write-Host "  1. Open any chat in WhatsApp Desktop." -ForegroundColor White
Write-Host "  2. Click 'Add API Key' on the bar above the text box." -ForegroundColor White
Write-Host "  3. Paste your Google Gemini API key and click Save." -ForegroundColor White
Write-Host "  4. Click 'Test Connection' to verify." -ForegroundColor White
Write-Host "=====================================================" -ForegroundColor Green
Write-Host ""
