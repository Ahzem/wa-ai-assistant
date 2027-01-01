# WhatsApp AI Translator & Communication Assistant

A local-first, personal-use AI communication assistant built in **Rust + React + TypeScript + Bun** that integrates **directly into the existing WhatsApp Desktop application on Windows 11**.

Built specifically for users who write naturally in **Tamil (தமிழ்)** and communicate with international contacts in **English**, **Sinhala**, **Arabic**, **Spanish**, **French**, **German**, **Hindi**, **Urdu**, **Chinese**, **Japanese**, and other languages supported by Google Gemini.

> **Not a separate chat app.** All translations, AI rewriting, contact preferences, and settings appear inside the existing Microsoft Store WhatsApp Desktop window.

---

## Features

- **Live Incoming Message Translation (inline under each bubble)**
  - Automatically detects language and translates incoming messages into your target language (default: **Tamil**).
  - Never modifies or replaces the sender's original message.
  - Detects edited messages and updates the translation automatically.
  - Skip groups by default (configurable globally or per contact).
  - Copy, Retranslate, Hide/Show, and manual Translate button when auto-translate is off.
  - Preserves emojis, URLs, phone numbers, currencies, and proper names.
- **Outgoing Draft Translation (`Ctrl + Shift + T`)**
  - Type naturally in Tamil, click **Translate** (or press `Ctrl+Shift+T`), review the translated draft, and manually click Send.
  - **Never sends messages automatically.**
  - Preserves your original draft with 1-click **Undo**.
  - Supports multiline messages and prevents accidental double-translation.
- **AI Rewrite & Message Improvement (`Ctrl + Shift + R`)**
  - 9 actions: **Improve Grammar**, **Make Natural**, **Professional**, **Friendly**, **Polite**, **Shorten**, **Expand**, **Simplify**, and **Custom Instructions**.
  - Editable output preview before replacing your draft.
  - Strict anti-hallucination prompt rules: never invents prices, product specs, availability, delivery dates, or promises.
- **Translate + Improve (`Ctrl + Shift + I`)**
  - Combined natural, intent-preserving translation + tone polish.
  - Select Source (Auto/manual), Target language, Tone, Intensity (`Light` / `Balanced` / `Strong`), and optional Custom Instructions.
- **Per-Contact Local Preferences**
  - Configure incoming language, outgoing language, default tone, auto-translate override, and inline display override per contact or group.
  - Stored locally in SQLite (`%LOCALAPPDATA%\WaAiAssistant\assistant.db`). Contact lists are never uploaded.
- **Secure Gemini API Integration**
  - API key stored exclusively in **Windows Credential Manager** (`WaAiAssistant/GeminiApiKey`).
  - Never exposed to WhatsApp's DOM, injected JS, or logs.
  - Communicates from WhatsApp WebView2 to Rust via CDP `Runtime.addBinding` (zero exposed localhost HTTP ports, zero CSP weakening).
  - Supports configurable Gemini models, timeouts, rate-limit retries, SHA-256 local caching, and request coalescing.
- **Bilingual Settings UI (English / தமிழ் / Bilingual)**
  - Adapts automatically to WhatsApp's light and dark themes.
- **System Tray Companion**
  - Auto-detects when WhatsApp Desktop closes/restarts and reconnects automatically.
  - Quick tray menu: Status, Open WhatsApp, Pause/Resume Auto-Translation, Enable Bridge (Admin), Open Logs, Quit.

---

## Architecture & Research

See [ARCHITECTURE.md](ARCHITECTURE.md) for the full Phase 1 feasibility study, verified WhatsApp Desktop `2.2649.103.0` (`WhatsApp.Root.exe` + WebView2 `159.0.4402.78`) findings, comparison with `KuchiSofts/WPlus`, security design, and compatibility risks.

---

## Quick Start & Installation

### 1. Build from source (requires Rust GNU + MinGW-w64 + Bun)

```powershell
# Build the injected React + TypeScript UI bundle
cd ui
bun install
bun run typecheck
bun test
bun run build
cd ..

# Build the Rust companion executable (embeds ui/dist/injected.js)
cargo test
cargo build --release
```

### 2. Install & Enable WhatsApp Desktop Bridge

```powershell
# Installs to %LOCALAPPDATA%\Programs\WaAiAssistant, adds Start Menu shortcut,
# and configures the one-time WebView2 CDP policy exclusively for WhatsApp Desktop:
pwsh -File scripts/install.ps1 -EnableBridge -StartWithWindows
```

> **What does `-EnableBridge` change?**
> It writes **only** two registry string values under:
> `HKLM\SOFTWARE\Policies\Microsoft\Edge\WebView2\AdditionalBrowserArguments`
> - `WhatsApp.Root.exe` = `--remote-debugging-port=9222 --remote-allow-origins=http://127.0.0.1:9222`
> - `WhatsApp.exe` = `--remote-debugging-port=9222 --remote-allow-origins=http://127.0.0.1:9222`
>
> No other WebView2 apps and no WhatsApp MSIX package files are modified.

### 3. Launch & Configure Gemini API Key

1. Start **WhatsApp AI Assistant** from the Start Menu (runs silently in your system tray).
2. Open **WhatsApp Desktop** and open any chat.
3. Click the **Add API Key** button on the compact AI toolbar above the message composer (or click the ⚙ gear icon).
4. Paste your Google Gemini API key (from [Google AI Studio](https://aistudio.google.com/apikey)) and click **Save**.
   - The key is saved straight into **Windows Credential Manager** and cleared from the UI immediately.
5. Click **Test Connection** to verify!

---

## CLI Diagnostics

```powershell
# Check whether WhatsApp Desktop WebView2 CDP bridge is reachable
wa-ai-assistant.exe --check-cdp

# Run in foreground with console log output
wa-ai-assistant.exe --headless
```

---

## Troubleshooting

| Issue | Solution |
|---|---|
| Toolbar does not appear inside WhatsApp | Run `wa-ai-assistant.exe --check-cdp`. If `UNREACHABLE`, run `scripts/enable-cdp.ps1 -RestartWhatsApp` as Administrator. |
| WhatsApp was updated from Microsoft Store | Re-launch `wa-ai-assistant.exe`. If DOM selectors changed, open Settings → **Privacy** → check **DOM Selector Health** and inspect `%LOCALAPPDATA%\WaAiAssistant\logs\assistant.log`. |
| `404` model not found | Open Settings → **API & Model** and choose `gemini-2.5-flash` (or enter another active Gemini model ID). |
| `429` rate limit | Pause auto-translate temporarily from the system tray, disable group translation, or ensure Local Translation Cache is enabled. |
| Timestamp or media placeholder translated | Report pattern; pure emoji/URLs/phone numbers/deleted placeholders are automatically skipped. |

---

## Privacy & Security

- **Zero telemetry / zero analytics.**
- **API key never leaves Rust** — stored in Windows Credential Manager (`WaAiAssistant/GeminiApiKey`).
- **Diagnostics logs never contain message bodies, translations, API keys, or contact names.**
- To clear cached translations anytime: Settings → **Privacy** → **Clear Translation Cache**.

---

## Uninstallation

```powershell
# Removes app, Start Menu shortcut, startup entry, and WhatsApp CDP registry values
pwsh -File scripts/uninstall.ps1

# Add -RemoveData to also delete SQLite settings/cache, logs, and stored Gemini API key:
pwsh -File scripts/uninstall.ps1 -RemoveData
```
