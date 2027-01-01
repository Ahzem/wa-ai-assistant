# WhatsApp AI Translator & Communication Assistant

A local-first, personal-use AI communication assistant built in **Rust + React + TypeScript + Bun** that integrates **directly into the existing WhatsApp Desktop application on Windows 11**.

Built specifically for users who write naturally in **Tamil (தமிழ்)** and communicate with international contacts in **English**, **Sinhala**, **Arabic**, **Spanish**, **French**, **German**, **Hindi**, **Urdu**, **Chinese**, **Japanese**, and other languages supported by Google Gemini.

> **Not a separate chat app.** All translations, AI rewriting, contact preferences, settings, and updates appear inside the existing Microsoft Store WhatsApp Desktop window.

---

## Features

- **Live Incoming Message Translation (inline under each bubble)**
  - Automatically detects language and translates incoming messages into your target language (default: **Tamil**).
  - Never modifies or replaces the sender's original message.
  - Detects edited messages and updates the translation automatically.
  - Skips group chats by default (configurable globally or per contact).
  - Copy, Retranslate (`↻`), Hide/Show, error Retry, and manual Translate pill when auto-translate is off.
  - Preserves emojis, URLs, phone numbers, currencies, and proper names; skips bare timestamps, URLs, pure emojis, and deleted/system placeholders.
- **Outgoing Draft Translation (`Ctrl + Shift + T`)**
  - Type naturally in Tamil, click **Translate** (or press `Ctrl+Shift+T`), review the translated draft, and manually press Send.
  - **Never sends messages automatically.**
  - Preserves your original draft with 1-click **Undo**.
  - Supports multiline messages and prevents accidental double-translation.
- **AI Rewrite & Message Improvement (`Ctrl + Shift + R`)**
  - 9 actions: **Improve Grammar**, **Make Natural**, **Professional**, **Friendly**, **Polite**, **Shorten**, **Expand**, **Simplify**, and **Custom Instructions**.
  - Editable output preview before replacing your draft.
  - Strict anti-hallucination prompt rules: never invents prices, product specs, availability, delivery dates, or business promises.
- **Translate + Improve (`Ctrl + Shift + I`)**
  - Combined natural, intent-preserving translation + tone polish.
  - Choose Source (Auto/manual), Target language (including custom *"Other language…"*), Tone, Intensity (`Light` / `Balanced` / `Strong`), and optional Custom Instructions.
- **Per-Contact Local Preferences**
  - Configure incoming language, outgoing language, default tone, auto-translate override, and inline display override per contact or group.
  - Stored locally in SQLite (`%LOCALAPPDATA%\WaAiAssistant\assistant.db`). Contact lists are never uploaded.
- **Secure Gemini API Integration**
  - API key stored exclusively in **Windows Credential Manager** (`WaAiAssistant/GeminiApiKey`).
  - Never exposed to WhatsApp's DOM, injected JS, or logs.
  - Communicates from WhatsApp WebView2 to Rust via CDP `Runtime.addBinding` (zero exposed localhost HTTP ports, zero CSP weakening).
  - Configurable Gemini models, timeouts, rate-limit retries, SHA-256 local caching, and in-flight request coalescing.
- **Bilingual Settings UI & Auto-Theme**
  - Interface supports **English**, **தமிழ் (Tamil)**, and **Bilingual** modes.
  - Adapts automatically to WhatsApp's light and dark themes.
- **Built-In GitHub Auto-Updater**
  - Check and install new releases with **1 click** inside WhatsApp (**⚙ Settings → Updates** or the green **`↑ vX.Y.Z`** toolbar badge).
  - Supports both **public and private** GitHub repositories (optional read-only token stored in Windows Credential Manager).
  - Safely backs up the old binary, swaps in the new release, and restarts automatically while keeping your API key, settings, contacts, and WhatsApp bridge untouched.
- **Resilient System Tray Companion**
  - Single-instance lock prevents duplicate tray processes.
  - Detects when WhatsApp Desktop closes/restarts and reconnects automatically.
  - Always shows a compact **`✦ AI`** fallback pill if a chat composer isn't open yet.
  - Tray menu: Status, Open WhatsApp, Pause/Resume Auto-Translation, Enable Bridge (Admin), Open Logs, Quit.

---

## Installation (Windows 11)

### Option 1: Standard Installer (Recommended)

1. Make sure **WhatsApp Desktop** (from the Microsoft Store) is installed and signed in.
2. Open this repository's **Releases** page on GitHub and download **`WaAiAssistant-Setup.exe`**.
3. Double-click **`WaAiAssistant-Setup.exe`** and follow the wizard:
   - *(If SmartScreen shows "Windows protected your PC", click **More info** → **Run anyway** — this is an unsigned personal app.)*
   - Check **Start automatically when Windows signs in** (recommended) and **Enable WhatsApp Desktop bridge** (first-time setup; prompts Administrator once).
   - It restarts WhatsApp Desktop and launches **WhatsApp AI Assistant** in your system tray automatically.

> **What does enabling the WhatsApp bridge change?**
> It adds **only** two per-executable policy values under `HKLM\SOFTWARE\Policies\Microsoft\Edge\WebView2\AdditionalBrowserArguments`:
> - `WhatsApp.Root.exe` = `--remote-debugging-port=9222 --remote-allow-origins=http://127.0.0.1:9222`
> - `WhatsApp.exe` = `--remote-debugging-port=9222 --remote-allow-origins=http://127.0.0.1:9222`
>
> No other WebView2 apps and no WhatsApp MSIX package files are modified.

### Option 2: Portable ZIP

Download **`wa-ai-assistant-windows-x64.zip`** from Releases, extract it, and double-click **`INSTALL.bat`**.

---

## Initial Setup (Gemini API Key & Languages)

1. Open **WhatsApp Desktop** and open **any chat**.
2. On the compact AI bar above the message box (or the **`✦ AI · Setup`** pill in the bottom-right corner), click **`Add API Key`** (or ⚙ gear icon → **API & Model**).
3. Get a key from [Google AI Studio](https://aistudio.google.com/apikey), paste it, and click **Save**.
   - Stored securely in **Windows Credential Manager** (`WaAiAssistant/GeminiApiKey`) and cleared from the UI immediately.
4. Click **Test Connection** to confirm `✓ Connected to Google Gemini API successfully.`
5. *(Optional)* Open **⚙ Settings → Languages** to switch UI language (`English`, `தமிழ்`, or `Bilingual`), default languages, tone, or group translation.
6. *(Optional)* Open any contact's chat and click their badge on the AI bar (e.g. `👤 John · TA↔EN`) to set contact-specific languages and tone.

---

## Updating to New Versions

### In-App Update (Easiest — Inside WhatsApp)
1. Open **⚙ Settings → Updates**.
2. Enter your GitHub repository (`owner/repo`).
3. *(If your repo is private)* paste a fine-grained GitHub token with **Contents: Read-only** permission and click **Save** (stored in Windows Credential Manager).
4. Click **Check for Updates** — whenever a newer release exists, a **`↑ vX.Y.Z`** badge also appears on the toolbar. Click **Update to vX.Y.Z** to download, swap, and restart automatically.

### Command-Line / Script Update
- Double-click **`UPDATE-FROM-GITHUB.bat`** inside `%LOCALAPPDATA%\Programs\WaAiAssistant\` (downloads the latest GitHub Release directly).
- Or double-click **`WaAiAssistant-Setup.exe`** from the latest Release page (skips the Admin prompt automatically when the bridge is already enabled).

Your **Gemini API key**, **GitHub token**, **settings**, **contact preferences**, and **cache** are always preserved across updates.

---

## Publishing a New Release (GitHub Actions)

The included workflow ([.github/workflows/release.yml](.github/workflows/release.yml)) builds both **`WaAiAssistant-Setup.exe`** and **`wa-ai-assistant-windows-x64.zip`** automatically on Windows:

```powershell
git add .
git commit -m "Describe your change"
git tag v0.2.0
git push origin main --tags
```

The workflow automatically syncs `Cargo.toml`'s version from the `v*` tag, runs frontend and Rust unit tests, compiles the Inno Setup installer and portable ZIP, and publishes them to **GitHub Releases**.

---

## Keyboard Shortcuts

| Default Shortcut | Action |
|---|---|
| `Ctrl + Shift + T` | Translate current draft |
| `Ctrl + Shift + R` | Open AI Rewrite popover |
| `Ctrl + Shift + I` | Open Translate + Improve popover |
| `Escape` | Close any open AI popover or modal |

All shortcuts are customizable under **⚙ Settings → Shortcuts**.

---

## Build From Source

Requires **Rust** (`x86_64-pc-windows-gnu`), **MinGW-w64 (UCRT)**, **Bun**, and optionally **Inno Setup 6** (for the installer).

```powershell
# 1. Build & test the injected React + TypeScript UI bundle
cd ui
bun install
bun run typecheck
bun test
bun run build
cd ..

# 2. Test & build the Rust companion executable (embeds ui/dist/injected.js)
cargo test
cargo build --release

# 3. Optional: build WaAiAssistant-Setup.exe installer
"C:\Program Files (x86)\Inno Setup 6\ISCC.exe" /DMyAppVersion=0.2.0 installer\wa-ai-assistant.iss
```

---

## Troubleshooting

| Issue | Solution |
|---|---|
| AI bar doesn't appear inside WhatsApp | Double-click **`CHECK-STATUS.bat`** (inside `%LOCALAPPDATA%\Programs\WaAiAssistant\`). It checks the process, CDP policy, port `9222`, and live DOM structure counts (zero message text). |
| `CDP port 9222 : NOT REACHABLE` | Fully quit WhatsApp Desktop (including system tray icon / Task Manager `WhatsApp.Root.exe`) and reopen it. |
| `CDP policy flag : MISSING` | Run `scripts\enable-cdp.ps1 -RestartWhatsApp` as Administrator (or re-run `WaAiAssistant-Setup.exe` with the bridge option checked). |
| `404` model not found | Settings → **API & Model** → select `gemini-2.5-flash` (or enter another active Gemini model ID). |
| `429` rate limit | Pause auto-translate from the system tray icon, keep group translation off, or ensure Local Translation Cache is enabled. |
| Old toolbar cached after update | Press **`Ctrl + R`** inside WhatsApp Desktop (or restart WhatsApp). |

---

## Privacy & Security

- **Local-first, zero telemetry, zero analytics.**
- **Secrets stay in Rust:** Both your Gemini API key and optional GitHub token are stored in **Windows Credential Manager** and never enter WhatsApp's DOM, JS bundle, SQLite, or logs.
- **Minimal API payloads:** Only the individual message text or draft you request is sent to Google Gemini.
- **Privacy-safe diagnostics:** `%LOCALAPPDATA%\WaAiAssistant\logs\assistant.log` records only lifecycle events, HTTP status codes, latencies, and DOM element counts — **never** message text, translations, API keys, or contact names.
- Clear cached translations anytime via **⚙ Settings → Privacy → Clear Translation Cache**.

---

## Uninstallation

- Open **Windows Settings → Apps → Installed apps → WhatsApp AI Assistant → Uninstall** (or double-click **`UNINSTALL.bat`**).
- To also delete local settings, translation cache, logs, and stored credentials:
  ```powershell
  pwsh -File scripts\uninstall.ps1 -RemoveData
  ```

---

## Architecture

See [ARCHITECTURE.md](ARCHITECTURE.md) for the Phase 1 WhatsApp Desktop `2.2649.103.0` (`WhatsApp.Root.exe` + WebView2 `159.0.4402.78`) feasibility findings, `KuchiSofts/WPlus` reference analysis, CDP `Runtime.addBinding` security model, and compatibility notes.
