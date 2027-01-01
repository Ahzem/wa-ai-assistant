# Simple Setup Guide (Office Laptop / Any Windows 11 PC)

This guide takes about **3 minutes**. You do **not** need to install Rust, Bun, Node.js, or Git on your office laptop when using the ready-made ZIP package.

---

## Step 1: Copy & Extract

1. Transfer **`wa-ai-assistant-windows-x64.zip`** to your office laptop (USB drive, OneDrive, Google Drive, or GitHub Release).
2. Right-click the ZIP → **Extract All…** → extract to a normal folder (for example `C:\Tools\wa-ai-assistant` or `Downloads\wa-ai-assistant`).

> Make sure **WhatsApp Desktop** is already installed from the **Microsoft Store** and signed in on the office laptop.

---

## Step 2: Double-Click `INSTALL.bat`

1. Open the extracted folder.
2. Double-click **`INSTALL.bat`**.
   - *(If Windows SmartScreen shows "Windows protected your PC", click **More info** → **Run anyway** — this happens only because this is a personal, unsigned binary.)*
3. When asked **"Start automatically when Windows signs in?"**, press **Enter** (Yes) or type **N**.
4. A Windows **Administrator (UAC)** prompt will appear once — click **Yes**.
   - This safely adds the WebView2 debugging flag *only* for `WhatsApp.Root.exe` and `WhatsApp.exe` so the AI toolbar can appear inside WhatsApp. No other apps or WhatsApp files are modified.
5. Wait for WhatsApp Desktop to restart and look for the small **WhatsApp AI Assistant** icon in your **Windows system tray** (bottom-right arrow `^` near the clock).

---

## Step 3: Add Your Google Gemini API Key (Once)

1. In **WhatsApp Desktop**, open **any chat**.
2. Right above the message typing box, you will see the compact AI bar with a button: **`Add API Key`**. Click it.
   - *(Alternatively, click the ⚙ gear icon on the right side of that bar → **API & Model** tab.)*
3. Paste your Google Gemini API key (starts with `AIza...`).
   - Need to copy it again? Open <https://aistudio.google.com/apikey>, sign in with your Google account, and copy or create a key.
4. Click **Save**.
   - The key is stored securely inside **Windows Credential Manager** (`WaAiAssistant/GeminiApiKey`).
   - It is immediately cleared from the input box and is **never** sent to WhatsApp's DOM or log files.
5. Click **Test Connection**. You should see:
   `✓ Connected to Google Gemini API successfully. (gemini-2.5-flash, ... ms)`

---

## Step 4: Configure Your Languages (Optional)

In Settings (⚙ gear icon) → **Languages** tab:
- **Interface Language:** `English`, `தமிழ் (Tamil)`, or `Bilingual (English · தமிழ்)`
- **Incoming translation target:** `Tamil` (default)
- **Primary language:** `Tamil`
- **Secondary language:** `English`
- **Additional language:** `Sinhala`
- **Translate group chats:** **Off** by default (saves API calls; turn on globally or per group)
- Click **Save**.

For an individual customer or supplier (e.g., an Arabic or Spanish buyer):
1. Open their chat in WhatsApp.
2. Click the **Contact Badge** on the right side of the AI bar (e.g. `👤 John · TA↔EN`).
3. Choose their Incoming language, Outgoing language, and preferred Tone → **Save**.

---

## Step 5: Everyday Usage & Shortcuts

- **Incoming messages:** Translated automatically underneath the original bubble (never alters the sender's message). Click `Copy`, `↻` (Retranslate), or `Hide` anytime.
- **Outgoing draft translation:** Type in Tamil → press **`Ctrl + Shift + T`** (or click **Translate**) → review the translated draft → click **Undo** if you want your original Tamil text back → manually press **Send**.
- **AI Rewrite:** Press **`Ctrl + Shift + R`** (or click **Rewrite**) → choose `Improve Grammar`, `Make Natural`, `Professional`, `Friendly`, `Polite`, `Shorten`, `Expand`, `Simplify`, or `Custom`.
- **Translate + Improve:** Press **`Ctrl + Shift + I`** (or click **Improve**) → pick Target Language, Tone, and Intensity → edit preview if desired → **Replace Draft**.
- **Quick 1-click buttons:** **Professional** and **Friendly** right on the toolbar.
- **Close any AI menu:** Press **`Esc`**.

---

## Troubleshooting

- **AI bar doesn't appear inside WhatsApp:**
  1. Double-click **`CHECK-STATUS.bat`**.
  2. If `CDP port 9222` says `NOT REACHABLE`: completely quit WhatsApp Desktop (right-click its tray icon → Quit, or end `WhatsApp.Root.exe` in Task Manager), then reopen WhatsApp Desktop.
  3. If `CDP policy flag` says `MISSING`: your office laptop IT policy may restrict `HKLM` registry changes — check with your IT admin or run `scripts\enable-cdp.ps1` as Administrator.
- **`404` model not found:** Settings → **API & Model** → select `gemini-2.5-flash`.
- **`429` rate limit:** Pause auto-translation temporarily from the system tray icon menu, or keep group translation off.
- **Need to uninstall completely?** Double-click **`UNINSTALL.bat`** (or run `powershell -File scripts\uninstall.ps1 -RemoveData` to also remove saved settings, cache, logs, and the stored Gemini API key).
