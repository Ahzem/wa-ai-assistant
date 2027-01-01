# Downloads and installs the latest release of WhatsApp AI Assistant directly from GitHub Releases.
# Keeps your Gemini API key, SQLite settings, contact preferences, and CDP bridge untouched.
# Supports BOTH public and private GitHub repositories (stores repo name locally; optional read-only token via Windows Credential Manager or prompt).

param(
    [string]$Repo = "",
    [switch]$ResetConfig
)

$ErrorActionPreference = "Stop"

Write-Host "=====================================================" -ForegroundColor Cyan
Write-Host "  WhatsApp AI Assistant - GitHub Auto-Updater" -ForegroundColor Cyan
Write-Host "=====================================================" -ForegroundColor Cyan

$dataDir = Join-Path $env:LOCALAPPDATA "WaAiAssistant"
New-Item -ItemType Directory -Force -Path $dataDir | Out-Null
$cfgPath = Join-Path $dataDir "updater.json"

if ($ResetConfig -and (Test-Path $cfgPath)) {
    Remove-Item $cfgPath -Force
}

$cfg = $null
if (Test-Path $cfgPath) {
    try { $cfg = Get-Content $cfgPath -Raw | ConvertFrom-Json } catch { $cfg = $null }
}

if (-not $Repo) {
    if ($cfg -and $cfg.repo) {
        $Repo = $cfg.repo
    } else {
        Write-Host ""
        $Repo = (Read-Host "Enter your GitHub repo (format: username/repo-name)").Trim()
    }
}

if ($Repo -notmatch "^[^/\s]+/[^/\s]+$") {
    Write-Host "ERROR: Invalid repo format '$Repo'. Expected: username/repo-name" -ForegroundColor Red
    exit 1
}

# Save repo name locally so next update is 1-click!
@{ repo = $Repo } | ConvertTo-Json | Set-Content -Path $cfgPath -Encoding UTF8

# Build request headers (optional token for private repos — never hardcoded!)
$headers = @{
    "User-Agent" = "WaAiAssistant-Updater"
    "Accept"     = "application/vnd.github+json"
}

$token = $env:GITHUB_TOKEN
if (-not $token -and $cfg -and $cfg.isPrivate) {
    $sec = Read-Host "Private repo detected — paste a read-only GitHub token (Contents: Read)" -AsSecureString
    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
    try { $token = [Runtime.InteropServices.Marshal]::PtrToStringAuto($ptr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
}
if ($token) {
    $headers["Authorization"] = "Bearer $token"
}

$apiUrl = "https://api.github.com/repos/$Repo/releases/latest"
Write-Host "Checking $apiUrl ..."

try {
    $release = Invoke-RestMethod -Uri $apiUrl -Headers $headers -TimeoutSec 15
} catch {
    $status = $_.Exception.Response.StatusCode.value__
    if ($status -eq 404 -and -not $token) {
        Write-Host ""
        Write-Host "Repo looks private (or has no Release yet)." -ForegroundColor Yellow
        $isPriv = Read-Host "Is this a PRIVATE GitHub repo? (Y/N)"
        if ($isPriv -match "^[Yy]") {
            @{ repo = $Repo; isPrivate = $true } | ConvertTo-Json | Set-Content -Path $cfgPath -Encoding UTF8
            $sec = Read-Host "Paste a fine-grained GitHub token (permission: Contents -> Read-only)" -AsSecureString
            $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
            try { $token = [Runtime.InteropServices.Marshal]::PtrToStringAuto($ptr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
            $headers["Authorization"] = "Bearer $token"
            $release = Invoke-RestMethod -Uri $apiUrl -Headers $headers -TimeoutSec 15
        } else {
            throw "No GitHub Release found yet. Push a tag like 'v0.2.0' to trigger .github/workflows/release.yml."
        }
    } else {
        throw $_
    }
}

$asset = $release.assets | Where-Object { $_.name -eq "wa-ai-assistant-windows-x64.zip" } | Select-Object -First 1
if (-not $asset) {
    Write-Host "ERROR: Release '$($release.tag_name)' does not contain wa-ai-assistant-windows-x64.zip" -ForegroundColor Red
    exit 1
}

Write-Host "Latest release found: $($release.tag_name) ($([math]::Round($asset.size / 1MB, 2)) MB)" -ForegroundColor Green

$tmpZip = Join-Path $env:TEMP "wa-ai-assistant-update.zip"
$tmpDir = Join-Path $env:TEMP "wa-ai-assistant-update"
if (Test-Path $tmpZip) { Remove-Item $tmpZip -Force }
if (Test-Path $tmpDir) { Remove-Item $tmpDir -Recurse -Force }

Write-Host "Downloading update..."
$dlHeaders = @{ "User-Agent" = "WaAiAssistant-Updater" }
if ($token) {
    $dlHeaders["Authorization"] = "Bearer $token"
    $dlHeaders["Accept"] = "application/octet-stream"
    Invoke-WebRequest -Uri $asset.url -Headers $dlHeaders -OutFile $tmpZip -UseBasicParsing
} else {
    Invoke-WebRequest -Uri $asset.browser_download_url -Headers $dlHeaders -OutFile $tmpZip -UseBasicParsing
}

Expand-Archive -Path $tmpZip -DestinationPath $tmpDir -Force
$newExe = Join-Path $tmpDir "wa-ai-assistant.exe"
if (-not (Test-Path $newExe)) {
    throw "Downloaded ZIP did not contain wa-ai-assistant.exe"
}

$installDir = Join-Path $env:LOCALAPPDATA "Programs\WaAiAssistant"
$targetScripts = Join-Path $installDir "scripts"
New-Item -ItemType Directory -Force -Path $targetScripts | Out-Null

Write-Host "Stopping running assistant..."
Get-Process -Name "wa-ai-assistant" -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 500

Write-Host "Installing $($release.tag_name)..."
Copy-Item $newExe (Join-Path $installDir "wa-ai-assistant.exe") -Force
if (Test-Path (Join-Path $tmpDir "scripts")) {
    Copy-Item (Join-Path $tmpDir "scripts\*.ps1") $targetScripts -Force
}
foreach ($bat in @("INSTALL.bat", "UPDATE.bat", "UPDATE-FROM-GITHUB.bat", "CHECK-STATUS.bat", "UNINSTALL.bat")) {
    $src = Join-Path $tmpDir $bat
    if (Test-Path $src) { Copy-Item $src $installDir -Force }
}

# Clean up temp files
Remove-Item $tmpZip -Force -ErrorAction SilentlyContinue
Remove-Item $tmpDir -Recurse -Force -ErrorAction SilentlyContinue

Write-Host "Starting updated assistant..."
Start-Process (Join-Path $installDir "wa-ai-assistant.exe") -WorkingDirectory $installDir

Write-Host ""
Write-Host "Updated to $($release.tag_name)! API key, settings, and contacts are preserved." -ForegroundColor Green
Write-Host "Tip: Press Ctrl+R inside WhatsApp if the old toolbar looks cached." -ForegroundColor Yellow
