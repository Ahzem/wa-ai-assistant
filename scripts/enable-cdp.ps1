# Enables localhost-only Chrome DevTools Protocol (CDP) specifically for WhatsApp Desktop WebView2.
# Scoped strictly to WhatsApp.Root.exe and WhatsApp.exe so no other WebView2 apps are affected.
# Requires Administrator privileges once. Use scripts/disable-cdp.ps1 to revert cleanly.

param(
    [int]$Port = 9222,
    [switch]$RestartWhatsApp
)

$ErrorActionPreference = "Stop"

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
    Write-Host "Requesting Administrator permission to configure WebView2 policy for WhatsApp Desktop..."
    $argsList = "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`" -Port $Port"
    if ($RestartWhatsApp) { $argsList += " -RestartWhatsApp" }
    Start-Process powershell.exe -Verb RunAs -ArgumentList $argsList -Wait
    exit $LASTEXITCODE
}

$regPath = "HKLM:\SOFTWARE\Policies\Microsoft\Edge\WebView2\AdditionalBrowserArguments"
$flags = "--remote-debugging-port=$Port --remote-allow-origins=http://127.0.0.1:$Port"

if (-not (Test-Path $regPath)) {
    New-Item -Path $regPath -Force | Out-Null
}

New-ItemProperty -Path $regPath -Name "WhatsApp.Root.exe" -Value $flags -PropertyType String -Force | Out-Null
New-ItemProperty -Path $regPath -Name "WhatsApp.exe" -Value $flags -PropertyType String -Force | Out-Null

Write-Host "Configured WebView2 CDP bridge exclusively for WhatsApp Desktop on 127.0.0.1:$Port" -ForegroundColor Green
Write-Host "Registry path: $regPath"

if ($RestartWhatsApp) {
    Write-Host "Restarting WhatsApp Desktop..."
    Get-Process -Name "WhatsApp.Root", "WhatsApp" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
    Start-Sleep -Seconds 2
    Start-Process "explorer.exe" -ArgumentList "shell:AppsFolder\5319275A.WhatsAppDesktop_cv1g1gvanyjgm!App"
    Write-Host "WhatsApp Desktop restarted." -ForegroundColor Green
} else {
    Write-Host "Please fully quit WhatsApp Desktop (including system tray icon) and relaunch it." -ForegroundColor Yellow
}
