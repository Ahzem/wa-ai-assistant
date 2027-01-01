# Cleanly uninstalls WhatsApp AI Translator & Communication Assistant.

param(
    [switch]$RemoveData
)

$ErrorActionPreference = "Stop"

# Stop running assistant
Get-Process -Name "wa-ai-assistant" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue

# Remove startup entry
Remove-ItemProperty -Path "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run" -Name "WaAiAssistant" -ErrorAction SilentlyContinue

# Remove Start Menu shortcut
$shortcutPath = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs\WhatsApp AI Assistant.lnk"
if (Test-Path $shortcutPath) { Remove-Item $shortcutPath -Force }

# Remove WhatsApp WebView2 CDP policy (requests UAC)
$disableScript = Join-Path $PSScriptRoot "disable-cdp.ps1"
if (Test-Path $disableScript) {
    & $disableScript
}

# Remove installed binaries
$installDir = Join-Path $env:LOCALAPPDATA "Programs\WaAiAssistant"
if (Test-Path $installDir) {
    Start-Sleep -Milliseconds 300
    Remove-Item $installDir -Recurse -Force -ErrorAction SilentlyContinue
}

if ($RemoveData) {
    $dataDir = Join-Path $env:LOCALAPPDATA "WaAiAssistant"
    if (Test-Path $dataDir) {
        Remove-Item $dataDir -Recurse -Force -ErrorAction SilentlyContinue
    }
    cmdkey /delete:WaAiAssistant/GeminiApiKey 2>$null | Out-Null
    Write-Host "Removed local database, logs, and stored Gemini API key." -ForegroundColor Yellow
}

Write-Host "WhatsApp AI Assistant uninstalled cleanly." -ForegroundColor Green
