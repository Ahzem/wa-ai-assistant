# Cleanly removes the WhatsApp Desktop WebView2 CDP registry policy created by enable-cdp.ps1.

$ErrorActionPreference = "Stop"

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin) {
    Write-Host "Requesting Administrator permission to remove WhatsApp WebView2 policy..."
    Start-Process powershell.exe -Verb RunAs -ArgumentList "-NoProfile -ExecutionPolicy Bypass -File `"$PSCommandPath`"" -Wait
    exit $LASTEXITCODE
}

$regPath = "HKLM:\SOFTWARE\Policies\Microsoft\Edge\WebView2\AdditionalBrowserArguments"
if (Test-Path $regPath) {
    foreach ($name in @("WhatsApp.Root.exe", "WhatsApp.exe")) {
        Remove-ItemProperty -Path $regPath -Name $name -ErrorAction SilentlyContinue
    }
    Write-Host "Removed WhatsApp Desktop CDP policy values." -ForegroundColor Green
} else {
    Write-Host "No WebView2 policy key found; nothing to remove."
}

Write-Host "Restart WhatsApp Desktop for the change to take full effect."
