# Checks whether WhatsApp AI Assistant is installed, running, and connected to WhatsApp Desktop.

Write-Host "=== WhatsApp AI Assistant Status Check ===" -ForegroundColor Cyan

# 1. Check installed executable
$installExe = Join-Path $env:LOCALAPPDATA "Programs\WaAiAssistant\wa-ai-assistant.exe"
Write-Host "Installed binary : $(if (Test-Path $installExe) { 'OK (' + $installExe + ')' } else { 'NOT INSTALLED' })"

# 2. Check running assistant process
$proc = Get-Process -Name "wa-ai-assistant" -ErrorAction SilentlyContinue
Write-Host "Assistant process: $(if ($proc) { 'RUNNING (PID ' + ($proc.Id -join ', ') + ')' } else { 'NOT RUNNING' })"

# 3. Check WhatsApp Desktop package & process
$waPkg = Get-AppxPackage *WhatsApp* -ErrorAction SilentlyContinue | Select-Object -First 1
Write-Host "WhatsApp package : $(if ($waPkg) { $waPkg.Version } else { 'NOT FOUND (install from Microsoft Store)' })"
$waProc = Get-Process -Name "WhatsApp.Root", "WhatsApp" -ErrorAction SilentlyContinue
Write-Host "WhatsApp running : $(if ($waProc) { 'YES (' + ($waProc.ProcessName -join ', ') + ')' } else { 'NO' })"

# 4. Check WebView2 CDP registry policy
$regPath = "HKLM:\SOFTWARE\Policies\Microsoft\Edge\WebView2\AdditionalBrowserArguments"
$val = (Get-ItemProperty -Path $regPath -Name "WhatsApp.Root.exe" -ErrorAction SilentlyContinue)."WhatsApp.Root.exe"
Write-Host "CDP policy flag  : $(if ($val) { $val } else { 'MISSING (run INSTALL.bat or enable-cdp.ps1)' })"

# 5. Check localhost CDP port 9222
try {
    $targets = Invoke-RestMethod -Uri "http://127.0.0.1:9222/json/list" -TimeoutSec 3
    $waTarget = $targets | Where-Object { $_.type -eq "page" -and ($_.url -match "web\.whatsapp\.com" -or $_.title -match "WhatsApp") } | Select-Object -First 1
    if ($waTarget) {
        Write-Host "CDP port 9222    : OK - Connected to $($waTarget.url)" -ForegroundColor Green
    } else {
        Write-Host "CDP port 9222    : REACHABLE, waiting for WhatsApp page target..." -ForegroundColor Yellow
    }
} catch {
    Write-Host "CDP port 9222    : NOT REACHABLE (fully quit WhatsApp from system tray & reopen it)" -ForegroundColor Red
}

# 6. Check log tail
$logFile = Join-Path $env:LOCALAPPDATA "WaAiAssistant\logs\assistant.log"
if (Test-Path $logFile) {
    Write-Host ""
    Write-Host "=== Last 10 log lines (no message text is ever logged) ===" -ForegroundColor Cyan
    Get-Content $logFile -Tail 10
} else {
    Write-Host "Log file         : none yet"
}
