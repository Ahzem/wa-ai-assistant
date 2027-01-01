# Checks whether WhatsApp AI Assistant is installed, running, and connected to WhatsApp Desktop.
# Also inspects WhatsApp WebView2 DOM structure counts (NEVER reads message text or personal data).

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

# 5. Check localhost CDP port 9222 + live DOM structure probe (NO message text!)
try {
    $targets = Invoke-RestMethod -Uri "http://127.0.0.1:9222/json/list" -TimeoutSec 3
    $waTarget = $targets | Where-Object { $_.type -eq "page" -and ($_.url -match "web\.whatsapp\.com" -or $_.title -match "WhatsApp") } | Select-Object -First 1
    if ($waTarget) {
        Write-Host "CDP port 9222    : OK - Connected to $($waTarget.url)" -ForegroundColor Green

        # Probe DOM structure counts via .NET ClientWebSocket (safe: counts & tag names only!)
        try {
            $ws = New-Object System.Net.WebSockets.ClientWebSocket
            $cts = New-Object System.Threading.CancellationTokenSource(4000)
            $ws.ConnectAsync([Uri]$waTarget.webSocketDebuggerUrl, $cts.Token).Wait()

            $js = "(() => { const r = document.querySelector('#wa-ai-root'); const sr = r && r.shadowRoot; const tb = sr && sr.querySelector('.toolbar-dock, .corner-pill'); return JSON.stringify({ hasHost: Boolean(r), hasShadow: Boolean(sr), shadowChildren: sr ? sr.children.length : 0, hasVisibleUI: Boolean(tb), uiKind: tb ? tb.className : 'none', uiRect: tb ? tb.getBoundingClientRect().toJSON() : null, hasBridge: typeof window.__waAiBridge, main: Boolean(document.querySelector('#main')), footer: Boolean(document.querySelector('footer')), mainFooter: Boolean(document.querySelector('#main footer')), editables: document.querySelectorAll('[contenteditable=true]').length, lexical: document.querySelectorAll('[data-lexical-editor=true]').length, msgIn: document.querySelectorAll('div.message-in').length, msgOut: document.querySelectorAll('div.message-out').length, dataId: document.querySelectorAll('[data-id]').length, rows: document.querySelectorAll('[role=row]').length, viewport: [window.innerWidth, window.innerHeight] }); })()"
            $payload = @{ id = 1; method = "Runtime.evaluate"; params = @{ expression = $js; returnByValue = $true } } | ConvertTo-Json -Compress
            $bytes = [Text.Encoding]::UTF8.GetBytes($payload)
            $seg = New-Object ArraySegment[byte](,$bytes)
            $ws.SendAsync($seg, [Net.WebSockets.WebSocketMessageType]::Text, $true, $cts.Token).Wait()

            $buf = New-Object byte[] 16384
            $rseg = New-Object ArraySegment[byte](,$buf)
            $res = $ws.ReceiveAsync($rseg, $cts.Token).Result
            $reply = [Text.Encoding]::UTF8.GetString($buf, 0, $res.Count) | ConvertFrom-Json
            $valJson = $reply.result.result.value
            Write-Host ""
            Write-Host "=== Live DOM Diagnostics (structure only, zero message text) ===" -ForegroundColor Cyan
            Write-Host $valJson
            $ws.Dispose()
        } catch {
            Write-Host "DOM probe skipped: $($_.Exception.Message)" -ForegroundColor Yellow
        }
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
    Write-Host "=== Last 12 log lines (no message text is ever logged) ===" -ForegroundColor Cyan
    Get-Content $logFile -Tail 12
} else {
    Write-Host "Log file         : none yet"
}
