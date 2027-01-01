# Installs WhatsApp AI Translator & Communication Assistant for the current user.
# Copies wa-ai-assistant.exe + scripts into %LOCALAPPDATA%\Programs\WaAiAssistant,
# creates a Start Menu shortcut, and optionally enables the WhatsApp WebView2 CDP bridge.

param(
    [switch]$EnableBridge,
    [switch]$StartWithWindows
)

$ErrorActionPreference = "Stop"

$scriptRoot = Split-Path -Parent $PSScriptRoot
$exeCandidates = @(
    (Join-Path $scriptRoot "wa-ai-assistant.exe"),
    (Join-Path $scriptRoot "target\release\wa-ai-assistant.exe")
)
$exeSource = $exeCandidates | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $exeSource) {
    throw "wa-ai-assistant.exe not found next to scripts\ or in target\release\. Use the portable ZIP or run 'cargo build --release' first."
}

$installDir = Join-Path $env:LOCALAPPDATA "Programs\WaAiAssistant"
$scriptsDir = Join-Path $installDir "scripts"
New-Item -ItemType Directory -Force -Path $scriptsDir | Out-Null

# Stop existing instance if running
Get-Process -Name "wa-ai-assistant" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 400

Copy-Item $exeSource (Join-Path $installDir "wa-ai-assistant.exe") -Force
Copy-Item (Join-Path $PSScriptRoot "enable-cdp.ps1") $scriptsDir -Force
Copy-Item (Join-Path $PSScriptRoot "disable-cdp.ps1") $scriptsDir -Force
Copy-Item (Join-Path $PSScriptRoot "uninstall.ps1") $scriptsDir -Force

# Create Start Menu shortcut
$startMenuDir = Join-Path $env:APPDATA "Microsoft\Windows\Start Menu\Programs"
$shortcutPath = Join-Path $startMenuDir "WhatsApp AI Assistant.lnk"
$ws = New-Object -ComObject WScript.Shell
$sc = $ws.CreateShortcut($shortcutPath)
$sc.TargetPath = Join-Path $installDir "wa-ai-assistant.exe"
$sc.WorkingDirectory = $installDir
$sc.Description = "WhatsApp AI Translator & Communication Assistant"
$sc.Save()

if ($StartWithWindows) {
    $runKey = "HKCU:\Software\Microsoft\Windows\CurrentVersion\Run"
    New-ItemProperty -Path $runKey -Name "WaAiAssistant" -Value "`"$(Join-Path $installDir 'wa-ai-assistant.exe')`"" -PropertyType String -Force | Out-Null
    Write-Host "Added startup entry for current user." -ForegroundColor Green
}

Write-Host "Installed to $installDir" -ForegroundColor Green
Write-Host "Start Menu shortcut created: $shortcutPath" -ForegroundColor Green

if ($EnableBridge) {
    & (Join-Path $scriptsDir "enable-cdp.ps1") -RestartWhatsApp
}
