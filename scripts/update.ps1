# Fast zero-prompt updater for WhatsApp AI Assistant.
# Keeps your Gemini API key, settings, contact preferences, and CDP bridge untouched.
# Does NOT require Administrator permission or restarting WhatsApp Desktop.

$ErrorActionPreference = "Stop"

Write-Host "=== Updating WhatsApp AI Assistant ===" -ForegroundColor Cyan

$scriptDir = $PSScriptRoot
$rootDir = Split-Path -Parent $scriptDir
$exeSource = if (Test-Path (Join-Path $rootDir "wa-ai-assistant.exe")) {
    Join-Path $rootDir "wa-ai-assistant.exe"
} else {
    Join-Path $rootDir "target\release\wa-ai-assistant.exe"
}

if (-not (Test-Path $exeSource)) {
    Write-Host "ERROR: wa-ai-assistant.exe not found!" -ForegroundColor Red
    exit 1
}

$installDir = Join-Path $env:LOCALAPPDATA "Programs\WaAiAssistant"
$targetScripts = Join-Path $installDir "scripts"
New-Item -ItemType Directory -Force -Path $targetScripts | Out-Null

# 1. Stop running assistant cleanly
Write-Host "[1/3] Stopping current version..."
Get-Process -Name "wa-ai-assistant" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 500

# 2. Replace binary & scripts (never touches %LOCALAPPDATA%\WaAiAssistant DB or Credential Manager!)
Write-Host "[2/3] Copying updated files..."
Copy-Item $exeSource (Join-Path $installDir "wa-ai-assistant.exe") -Force
foreach ($f in @("enable-cdp.ps1", "disable-cdp.ps1", "install.ps1", "uninstall.ps1", "install-portable.ps1", "check-status.ps1", "update.ps1", "update-from-github.ps1")) {
    $src = Join-Path $scriptDir $f
    if (Test-Path $src) { Copy-Item $src $targetScripts -Force }
}
foreach ($bat in @("UPDATE-FROM-GITHUB.bat", "CHECK-STATUS.bat", "UNINSTALL.bat")) {
    $src = Join-Path $rootDir $bat
    if (Test-Path $src) { Copy-Item $src $installDir -Force }
}

# 3. Relaunch immediately (re-attaches to already-open WhatsApp Desktop!)
Write-Host "[3/3] Starting updated assistant..."
Start-Process (Join-Path $installDir "wa-ai-assistant.exe") -WorkingDirectory $installDir

Write-Host ""
Write-Host "Updated successfully! Your API key, settings, and contacts are preserved." -ForegroundColor Green
Write-Host "Tip: Press Ctrl+R (or restart WhatsApp) only if the old toolbar looks cached." -ForegroundColor Yellow
