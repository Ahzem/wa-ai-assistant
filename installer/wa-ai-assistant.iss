; Inno Setup script for WhatsApp AI Translator & Communication Assistant
; Produces a standard single-file Windows installer: WaAiAssistant-Setup.exe
; Compiled automatically in GitHub Actions (.github/workflows/release.yml)

#ifndef MyAppVersion
  #define MyAppVersion "0.1.0"
#endif

#define MyAppName "WhatsApp AI Assistant"
#define MyAppPublisher "WaAiAssistant"
#define MyAppExeName "wa-ai-assistant.exe"

[Setup]
AppId={{9B7C4E12-6A38-4D91-8F2E-31D4E5F6A7B8}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
DefaultDirName={localappdata}\Programs\WaAiAssistant
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
DisableDirPage=no
PrivilegesRequired=lowest
OutputDir=..\installer-out
OutputBaseFilename=WaAiAssistant-Setup
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
RestartApplications=no
UninstallDisplayIcon={app}\{#MyAppExeName}
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "autostart"; Description: "Start automatically when Windows signs in"; GroupDescription: "Startup options:"
Name: "desktopicon"; Description: "Create a &Desktop shortcut"; GroupDescription: "Additional shortcuts:"; Flags: unchecked
Name: "enablebridge"; Description: "Enable WhatsApp Desktop bridge (first-time setup, prompts Admin once)"; GroupDescription: "WhatsApp integration:"; Check: not IsCdpPolicyPresent

[Files]
Source: "..\target\release\{#MyAppExeName}"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\scripts\*.ps1"; DestDir: "{app}\scripts"; Flags: ignoreversion
Source: "..\UPDATE-FROM-GITHUB.bat"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\CHECK-STATUS.bat"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\UNINSTALL.bat"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\SETUP-GUIDE.md"; DestDir: "{app}"; Flags: ignoreversion
Source: "..\README.md"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{group}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"
Name: "{group}\Check Status"; Filename: "{app}\CHECK-STATUS.bat"
Name: "{group}\Update from GitHub"; Filename: "{app}\UPDATE-FROM-GITHUB.bat"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExeName}"; Tasks: desktopicon

[Registry]
Root: HKCU; Subkey: "Software\Microsoft\Windows\CurrentVersion\Run"; ValueType: string; ValueName: "WaAiAssistant"; ValueData: """{app}\{#MyAppExeName}"""; Flags: uninsdeletevalue; Tasks: autostart

[Run]
; Configure WhatsApp WebView2 CDP policy once (requests UAC only when checked / missing)
Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\scripts\enable-cdp.ps1"" -RestartWhatsApp"; StatusMsg: "Enabling WhatsApp Desktop bridge..."; Flags: runhidden waituntilterminated; Tasks: enablebridge
; Launch assistant cleanly in the system tray right after install/update
Filename: "{app}\{#MyAppExeName}"; Description: "Launch {#MyAppName}"; Flags: nowait postinstall skipifsilent

[UninstallRun]
Filename: "powershell.exe"; Parameters: "-NoProfile -ExecutionPolicy Bypass -File ""{app}\scripts\disable-cdp.ps1"""; Flags: runhidden waituntilterminated; RunOnceId: "RemoveWaAiCdp"

[Code]
function IsCdpPolicyPresent(): Boolean;
var
  Val: String;
begin
  Result := RegQueryStringValue(
    HKLM,
    'SOFTWARE\Policies\Microsoft\Edge\WebView2\AdditionalBrowserArguments',
    'WhatsApp.Root.exe',
    Val
  ) and (Pos('remote-debugging-port', Val) > 0);
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  ResultCode: Integer;
begin
  if CurStep = ssInstall then
  begin
    // Safely stop any running instance before replacing wa-ai-assistant.exe
    Exec('taskkill.exe', '/F /IM wa-ai-assistant.exe', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
    Sleep(400);
  end;
end;

procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  ResultCode: Integer;
begin
  if CurUninstallStep = usUninstall then
  begin
    Exec('taskkill.exe', '/F /IM wa-ai-assistant.exe', '', SW_HIDE, ewWaitUntilTerminated, ResultCode);
  end;
end;
