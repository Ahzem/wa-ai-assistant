# WhatsApp AI Translator & Communication Assistant — Architecture

## 1. Phase 1 Research Findings (Verified on This Machine)

Inspection performed directly on the target Windows 11 system:

| Property | Verified Value |
|---|---|
| Installed Package | `5319275A.WhatsAppDesktop_2.2649.103.0_x64__cv1g1gvanyjgm` |
| Package Type | MSIX (`Windows.FullTrustApplication`, WinUI 3 + .NET 8.0.15) |
| Entry Executable | `WhatsApp.Root.exe` |
| Embedded Engine | Microsoft Edge WebView2 (`Microsoft.Web.WebView2.Core.dll`, `WebView2Loader.dll`) |
| WebView2 Runtime | `159.0.4402.78` (Chromium `159.0.8154.113`) |
| Localization Assets | `WhatsApp.WebView2.LocalizationResources.dll` |
| Official Extension API | **None.** WhatsApp Desktop exposes no supported plugin/extension API. |
| Existing WebView2 Policies | None under `HKLM` or `HKCU` `...\Edge\WebView2\AdditionalBrowserArguments` |
| Policy Key ACL | `HKCU\Software\Policies\Microsoft\Edge\WebView2` requires elevation to create on this machine |

### Why Previous Native-UWP Findings Are Obsolete
Meta migrated Windows WhatsApp Desktop from a native UWP/XAML messaging UI to a WinUI 3 shell (`WhatsApp.Root.exe`) hosting WhatsApp Web inside **Microsoft Edge WebView2**. The presence of `Microsoft.Web.WebView2.Core.dll`, `WebView2Loader.dll`, and `WhatsApp.WebView2.LocalizationResources.dll` confirms this architecture on version `2.2649.103.0`.

### Open-Source Reference Analysis (`KuchiSofts/WPlus`)
Investigation of `KuchiSofts/WPlus` (active open-source toolkit for modern WhatsApp Desktop on Windows) confirms the exact viable integration pattern:
1. Run a lightweight companion system-tray process on Windows.
2. Enable a localhost-only Chrome DevTools Protocol (CDP) port exclusively for `WhatsApp.Root.exe` (and `WhatsApp.exe` alias) using the official Microsoft WebView2 enterprise policy key:
   - `HKLM\SOFTWARE\Policies\Microsoft\Edge\WebView2\AdditionalBrowserArguments`
   - Value name: `WhatsApp.Root.exe`
   - Value data: `--remote-debugging-port=9222 --remote-allow-origins=http://127.0.0.1:9222`
3. Wait for `WhatsApp.Root.exe` and its WebView2 target (`https://web.whatsapp.com/...`) to appear on `http://127.0.0.1:9222/json/list`.
4. Attach via CDP WebSocket and inject UI/DOM scripts cleanly without modifying any signed MSIX files, WhatsApp authentication, encryption, or network traffic.

---

## 2. Evaluation of Integration Approaches

| Approach | In-WhatsApp Inline UI | Composer Draft Control | Theme Sync | Safety / Integrity | Verdict |
|---|---|---|---|---|---|
| **WebView2 CDP + `Runtime.addBinding` Bridge** | Yes (exact bubble + toolbar placement) | Yes (Lexical-safe text replacement + undo) | Yes (live CSS/dark mode) | High (no MSIX modification, no exposed HTTP port, API key stays in Rust) | **Selected** |
| Windows UI Automation (UIA) only | **No** (cannot inject DOM nodes into WebView2 bubbles) | Fragile | No | High | Rejected as primary (fails inline UI requirement) |
| Unpacked Chromium Extension (`--load-extension`) | Partial | Yes | Yes | Lower (WebView2 159 restricts extension loading, needs native messaging host) | Rejected |
| Patching `WindowsApps` package | N/A | N/A | N/A | **Forbidden** (breaks MSIX signature, updates, security) | Rejected |
| Separate Tauri 2 / Electron Window | **No** (violates core requirement) | Manual copy/paste | Separate | High | Rejected |

### Decision on Tauri 2
The prompt specifies *"Tauri 2 where appropriate."* Because the user explicitly forbade creating a separate messaging app, dashboard, or floating translator window, spawning a second WebView2 instance via Tauri 2 solely for settings would add ~80–150 MB RAM and duplicate UI surfaces. Instead:
- A single native **Rust system-tray companion (`wa-ai-assistant.exe`)** manages the CDP connection, Gemini API client, Windows Credential Manager secret storage, SQLite preferences/cache, and tray controls.
- All interactive UI — incoming translations, composer toolbar, Rewrite/Translate+Rewrite popovers, Undo bar, Contact Preferences popover, and the bilingual **Tamil / English Settings Modal** — is rendered **inside WhatsApp Desktop** using **React + TypeScript** (built with **Bun**).

---

## 3. High-Level Architecture

```
+-------------------------------------------------------------------+
|  WhatsApp Desktop (WhatsApp.Root.exe -> WebView2 159)             |
|  https://web.whatsapp.com (unmodified auth, E2EE, session)        |
|                                                                   |
|  +-------------------------------------------------------------+  |
|  | Injected React + TypeScript UI (dist/injected.js via Bun)   |  |
|  | - Shadow DOM host (#wa-ai-root) for toolbar, popovers,      |  |
|  |   settings modal, status chip, undo bar                     |  |
|  | - Lightweight inline translation cards directly under       |  |
|  |   each incoming message bubble                              |  |
|  | - MutationObserver (new messages + edited messages)         |  |
|  | - Lexical-safe composer reader / draft replacer             |  |
|  | - Zero API keys, zero direct internet calls                 |  |
|  +------------------------------+------------------------------+  |
+---------------------------------|---------------------------------+
                                  | CDP WebSocket (127.0.0.1:9222)
                                  | Runtime.addBinding("__waAiBridge")
                                  | Runtime.evaluate("__waAiDispatch(...)")
                                  v
+-------------------------------------------------------------------+
|  Rust Companion Daemon (wa-ai-assistant.exe, System Tray)         |
|  - cdp.rs         : target discovery, reconnect loop, injection   |
|  - rpc.rs         : typed JSON-RPC router + in-flight dedup       |
|  - gemini.rs      : translate / rewrite / translate+rewrite /     |
|                     detect_language (structured JSON, retries,    |
|                     timeouts, x-goog-api-key header)              |
|  - store.rs       : SQLite (settings, contact_prefs, cache)       |
|  - credentials.rs : Windows Credential Manager (CredReadW/WriteW) |
|  - tray.rs        : Win32 Shell_NotifyIconW tray menu             |
|  - logging.rs     : privacy-safe diagnostics (no message text)    |
+---------------------------------|---------------------------------+
                                  | HTTPS (TLS via rustls)
                                  v
+-------------------------------------------------------------------+
|  Google Gemini API                                                |
|  POST /v1beta/models/{model}:generateContent                      |
+-------------------------------------------------------------------+
```

### Why `Runtime.addBinding` Is Ideal Here
- **Bypasses WhatsApp Web CSP cleanly:** No `fetch('http://127.0.0.1:...')` or `WebSocket` calls from the page context, so WhatsApp's Content Security Policy is never modified or weakened.
- **No extra local HTTP attack surface:** Other browser tabs or websites cannot talk to the assistant backend.
- **Strict secret isolation:** The Gemini API key is read in Rust from **Windows Credential Manager** and only sent over HTTPS to `generativelanguage.googleapis.com`. It never enters JavaScript, DOM, DevTools console, or logs.

---

## 4. Security, Privacy & Data Minimization

- **API Key Storage:** Stored via Win32 Credential Manager (`ADVAPI32` `CredWriteW`/`CredReadW`/`CredDeleteW`) under target `WaAiAssistant/GeminiApiKey`. Optional read-only fallback to `GEMINI_API_KEY` environment variable if Credential Manager is empty.
- **Never Sent to Gemini:** Passwords, auth tokens, cookies, WhatsApp session data, full contact lists, unnecessary chat history.
- **Minimal Payload:** Only the individual message text (or draft text) requested for translation/rewriting plus target language/tone metadata.
- **Anti-Hallucination Guardrail:** All rewrite and translate+rewrite system prompts explicitly forbid inventing prices, product specs, availability, delivery dates, business promises, or customer details.
- **Local SQLite (`%LOCALAPPDATA%\WaAiAssistant\assistant.db`):**
  - `settings`: global user config (languages, tone, shortcuts, model, group toggle, cache toggle, UI language).
  - `contact_preferences`: per-contact local preferences (never synced externally).
  - `translation_cache`: SHA-256 keyed cache (`hash(text + source + target + model + op)`), toggleable and clearable with one click.
- **Privacy-Safe Logs (`%LOCALAPPDATA%\WaAiAssistant\logs\assistant.log`):** Logs lifecycle events, CDP reconnects, selector health counts, Gemini HTTP status codes, and latency in ms — **never** message bodies, translations, API keys, or contact names.

---

## 5. Required Windows Permissions & Setup

- **Normal Runtime:** Standard user (no admin rights required).
- **One-Time CDP Enablement (Admin via UAC prompt):** Writing the per-executable WebView2 policy key:
  `HKLM\SOFTWARE\Policies\Microsoft\Edge\WebView2\AdditionalBrowserArguments`
  with value `WhatsApp.Root.exe = --remote-debugging-port=9222 --remote-allow-origins=http://127.0.0.1:9222`.
  - Provided scripts: `scripts/enable-cdp.ps1` (requests elevation, creates backup info) and `scripts/disable-cdp.ps1` (cleanly removes only our values).
  - Alternative: If an enterprise policy blocks `HKLM`, `scripts/launch-whatsapp-cdp.ps1` attempts user-scoped `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS` launch as a fallback.

---

## 6. Compatibility Risks & Mitigations

| Risk | Likelihood | Mitigation |
|---|---|---|
| WhatsApp Web updates DOM class names / `data-testid` | Medium–High | Multi-selector resilient adapter (`whatsapp-dom.ts`) prioritizing semantic ARIA/role/`data-pre-plain-text` attributes over obfuscated CSS classes; graceful degradation + selector diagnostic report in Settings. |
| WhatsApp Desktop WebView2 ignores env var or changes policy | Low–Medium | Uses documented Microsoft WebView2 `AdditionalBrowserArguments` policy scoped strictly to `WhatsApp.Root.exe`. |
| Localhost CDP port conflict (`9222`) | Low | Port is configurable in settings; `enable-cdp.ps1` accepts `-Port`. |
| Lexical composer ignores `.textContent = ...` | High if naive | Uses Selection + `document.execCommand('insertText')` with `InputEvent` fallback and read-back verification before marking draft replaced; preserves original draft for 1-click Undo. |
| Gemini rate limits (429) or network errors | Medium | Bounded concurrency (max 3 concurrent incoming translations), SHA-256 caching, in-flight coalescing, exponential backoff with jitter, clear inline error + retry button. |
| Unintended auto-send | Critical | Code path **never** dispatches `Enter` or clicks the Send button. User always reviews and sends manually. |

---

## 7. Build Toolchain

- **Rust (`x86_64-pc-windows-gnu` + WinLibs MinGW-w64 UCRT):** Zero admin rights required; compiles native Windows executable with bundled SQLite (`rusqlite`) and pure-Rust TLS (`rustls`).
- **Bun:** Installs frontend dependencies, typechecks/lints TypeScript, runs frontend unit tests, and bundles React + TypeScript UI into a single self-contained ES IIFE script (`ui/dist/injected.js`) embedded into the Rust binary via `include_str!`!
  - Embedding `injected.js` directly into `wa-ai-assistant.exe` makes distribution a **single self-contained executable** (plus setup/uninstall scripts and installer).
