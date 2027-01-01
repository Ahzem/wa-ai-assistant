import React, { useState } from 'react';
import { rpc } from '../bridge';
import { t, type UiLang } from '../i18n';
import {
  MODEL_PRESETS,
  TONE_PRESETS,
  type ApiKeyStatus,
  type AppSettings,
  type CacheStats,
  type ConnectionTestResult,
  type ContactPreference,
  type LanguageInfo,
  type UpdateCheckResult,
} from '../types';
import { collectDomHealthSummary } from '../whatsapp-dom';

export type SettingsTab = 'api' | 'languages' | 'contacts' | 'shortcuts' | 'privacy' | 'updates';

interface Props {
  version: string;
  initialTab?: SettingsTab;
  settings: AppSettings;
  contacts: ContactPreference[];
  languages: LanguageInfo[];
  apiKey: ApiKeyStatus;
  githubToken: ApiKeyStatus;
  cache: CacheStats;
  logsDir: string;
  latestUpdate: UpdateCheckResult | null;
  onSaveSettings: (next: AppSettings) => Promise<void>;
  onApiKeyChanged: (next: ApiKeyStatus) => void;
  onGitHubTokenChanged: (next: ApiKeyStatus) => void;
  onContactsChanged: (next: ContactPreference[]) => void;
  onCacheChanged: (next: CacheStats) => void;
  onUpdateFound: (info: UpdateCheckResult | null) => void;
  onClose: () => void;
}

type Tab = SettingsTab;

export const SettingsModal: React.FC<Props> = ({
  version,
  initialTab,
  settings,
  contacts,
  languages,
  apiKey,
  githubToken,
  cache,
  logsDir,
  latestUpdate,
  onSaveSettings,
  onApiKeyChanged,
  onGitHubTokenChanged,
  onContactsChanged,
  onCacheChanged,
  onUpdateFound,
  onClose,
}) => {
  const [tab, setTab] = useState<Tab>(initialTab ?? (apiKey.configured ? 'languages' : 'api'));
  const [draft, setDraft] = useState<AppSettings>({
    ...settings,
    shortcuts: { ...settings.shortcuts },
  });
  const [newKey, setNewKey] = useState('');
  const [savingKey, setSavingKey] = useState(false);
  const [keyMessage, setKeyMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const [customModel, setCustomModel] = useState(
    !MODEL_PRESETS.includes(settings.geminiModel as (typeof MODEL_PRESETS)[number]),
  );
  const [newGhToken, setNewGhToken] = useState('');
  const [ghMsg, setGhMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [applyingUpdate, setApplyingUpdate] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(latestUpdate);
  const [updateMsg, setUpdateMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const uiLang: UiLang = draft.uiLanguage;

  const handleSaveKey = async () => {
    if (!newKey.trim()) return;
    setSavingKey(true);
    setKeyMessage(null);
    try {
      const status = await rpc.setApiKey(newKey.trim());
      setNewKey(''); // Immediately clear secret from memory/DOM!
      onApiKeyChanged(status);
      setKeyMessage({ ok: true, text: 'API key saved securely in Windows Credential Manager.' });
    } catch (err) {
      setKeyMessage({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setSavingKey(false);
    }
  };

  const handleDeleteKey = async () => {
    setSavingKey(true);
    setKeyMessage(null);
    try {
      const status = await rpc.deleteApiKey();
      onApiKeyChanged(status);
      setKeyMessage({ ok: true, text: 'Stored API key removed from Windows Credential Manager.' });
    } catch (err) {
      setKeyMessage({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setSavingKey(false);
    }
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await rpc.testConnection(draft.geminiModel);
      setTestResult(res);
    } catch (err) {
      setTestResult({
        ok: false,
        model: draft.geminiModel,
        latencyMs: 0,
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSaveAll = async () => {
    setSaving(true);
    try {
      await onSaveSettings(draft);
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 1500);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteContact = async (key: string) => {
    await rpc.deleteContact(key);
    const refreshed = await rpc.listContacts();
    onContactsChanged(refreshed);
  };

  const handleClearCache = async () => {
    const res = await rpc.clearCache();
    onCacheChanged(res.cache);
  };

  const handleSaveGhToken = async () => {
    if (!newGhToken.trim()) return;
    setGhMsg(null);
    try {
      const st = await rpc.setGitHubToken(newGhToken.trim());
      setNewGhToken('');
      onGitHubTokenChanged(st);
      setGhMsg({ ok: true, text: 'GitHub token saved in Windows Credential Manager.' });
    } catch (err) {
      setGhMsg({ ok: false, text: err instanceof Error ? err.message : String(err) });
    }
  };

  const handleDeleteGhToken = async () => {
    setGhMsg(null);
    try {
      const st = await rpc.deleteGitHubToken();
      onGitHubTokenChanged(st);
      setGhMsg({ ok: true, text: 'GitHub token removed.' });
    } catch (err) {
      setGhMsg({ ok: false, text: err instanceof Error ? err.message : String(err) });
    }
  };

  const handleCheckUpdate = async () => {
    if (!draft.githubRepo.trim()) {
      setUpdateMsg({ ok: false, text: 'Enter your GitHub repo first (e.g. username/wa-ai-assistant).' });
      return;
    }
    setCheckingUpdate(true);
    setUpdateMsg(null);
    try {
      // Save repo setting so background checks remember it
      await onSaveSettings(draft);
      const res = await rpc.checkUpdate(draft.githubRepo.trim());
      setUpdateInfo(res);
      onUpdateFound(res.updateAvailable ? res : null);
      if (res.updateAvailable) {
        setUpdateMsg({ ok: true, text: `New version v${res.latestVersion} is ready to install!` });
      } else {
        setUpdateMsg({ ok: true, text: `You are up to date (v${res.currentVersion}).` });
      }
    } catch (err) {
      setUpdateMsg({ ok: false, text: err instanceof Error ? err.message : String(err) });
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleApplyUpdate = async () => {
    setApplyingUpdate(true);
    setUpdateMsg({ ok: true, text: 'Downloading & installing update… Assistant will restart in ~3 seconds.' });
    try {
      const res = await rpc.applyUpdate(draft.githubRepo.trim());
      setUpdateMsg({
        ok: true,
        text: `Updating to ${res.updatingTo}… restarting assistant automatically.`,
      });
    } catch (err) {
      setApplyingUpdate(false);
      setUpdateMsg({ ok: false, text: err instanceof Error ? err.message : String(err) });
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="modal-header">
          <div>
            <div className="popover-title" style={{ fontSize: '15px' }}>
              ✦ WhatsApp AI Assistant — {t(uiLang, 'settings')}
            </div>
            <div className="toggle-desc">v{version} · Local-first · Tamil / English / Sinhala</div>
          </div>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            ✕
          </button>
        </div>

        <div style={{ padding: '10px 18px 0' }}>
          <div className="tabs">
            <button
              type="button"
              className={`tab ${tab === 'api' ? 'active' : ''}`}
              onClick={() => setTab('api')}
            >
              {t(uiLang, 'apiTab')}
            </button>
            <button
              type="button"
              className={`tab ${tab === 'languages' ? 'active' : ''}`}
              onClick={() => setTab('languages')}
            >
              {t(uiLang, 'languagesTab')}
            </button>
            <button
              type="button"
              className={`tab ${tab === 'contacts' ? 'active' : ''}`}
              onClick={() => setTab('contacts')}
            >
              {t(uiLang, 'contactsTab')} ({contacts.length})
            </button>
            <button
              type="button"
              className={`tab ${tab === 'shortcuts' ? 'active' : ''}`}
              onClick={() => setTab('shortcuts')}
            >
              {t(uiLang, 'shortcutsTab')}
            </button>
            <button
              type="button"
              className={`tab ${tab === 'privacy' ? 'active' : ''}`}
              onClick={() => setTab('privacy')}
            >
              {t(uiLang, 'privacyTab')}
            </button>
            <button
              type="button"
              className={`tab ${tab === 'updates' ? 'active' : ''}`}
              onClick={() => setTab('updates')}
            >
              Updates{updateInfo?.updateAvailable ? ' ●' : ''}
            </button>
          </div>
        </div>

        <div className="modal-body">
          {tab === 'api' && (
            <>
              <div className="field">
                <label className="label">{t(uiLang, 'apiKeyLabel')}</label>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <input
                    type="password"
                    className="input"
                    value={newKey}
                    autoComplete="off"
                    placeholder={
                      apiKey.configured
                        ? `Configured via ${apiKey.source} (paste new key to replace)`
                        : 'Paste your Google Gemini API key (AIza...)'
                    }
                    onChange={(e) => setNewKey(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={savingKey || !newKey.trim()}
                    onClick={() => void handleSaveKey()}
                  >
                    {t(uiLang, 'save')}
                  </button>
                  {apiKey.source === 'credential_manager' && (
                    <button
                      type="button"
                      className="btn btn-danger"
                      disabled={savingKey}
                      onClick={() => void handleDeleteKey()}
                    >
                      {t(uiLang, 'delete')}
                    </button>
                  )}
                </div>
                <div className="note">{t(uiLang, 'apiKeySavedInCred')}</div>
                {keyMessage && (
                  <div className={keyMessage.ok ? 'success-banner' : 'error-banner'}>
                    {keyMessage.text}
                  </div>
                )}
              </div>

              <div className="field">
                <label className="label">Gemini Model</label>
                {!customModel ? (
                  <select
                    className="select"
                    value={draft.geminiModel}
                    onChange={(e) => {
                      if (e.target.value === '__custom__') {
                        setCustomModel(true);
                      } else {
                        setDraft({ ...draft, geminiModel: e.target.value });
                      }
                    }}
                  >
                    {MODEL_PRESETS.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                    <option value="__custom__">Custom model ID…</option>
                  </select>
                ) : (
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <input
                      type="text"
                      className="input"
                      value={draft.geminiModel}
                      onChange={(e) => setDraft({ ...draft, geminiModel: e.target.value })}
                      placeholder="e.g. gemini-2.5-flash"
                    />
                    <button
                      type="button"
                      className="btn"
                      onClick={() => {
                        setCustomModel(false);
                        setDraft({ ...draft, geminiModel: 'gemini-2.5-flash' });
                      }}
                    >
                      Presets
                    </button>
                  </div>
                )}
              </div>

              <div className="field-row">
                <div>
                  <label className="label">Timeout (seconds)</label>
                  <input
                    type="number"
                    className="input"
                    min={5}
                    max={120}
                    value={draft.requestTimeoutSecs}
                    onChange={(e) =>
                      setDraft({ ...draft, requestTimeoutSecs: Math.max(5, Number(e.target.value) || 25) })
                    }
                  />
                </div>
                <div>
                  <label className="label">WebView2 CDP Port</label>
                  <input
                    type="number"
                    className="input"
                    min={1024}
                    max={65535}
                    value={draft.cdpPort}
                    onChange={(e) =>
                      setDraft({ ...draft, cdpPort: Number(e.target.value) || 9222 })
                    }
                  />
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '8px' }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={testing || !apiKey.configured}
                  onClick={() => void handleTest()}
                >
                  {testing ? <span className="spinner" /> : '⚡'} {t(uiLang, 'testConnection')}
                </button>
                <span className="note" style={{ marginTop: 0 }}>
                  Status: {apiKey.configured ? `Ready (${apiKey.source})` : 'API key missing'}
                </span>
              </div>

              {testResult && (
                <div className={testResult.ok ? 'success-banner' : 'error-banner'}>
                  {testResult.ok
                    ? `✓ ${testResult.message} (${testResult.model}, ${testResult.latencyMs} ms)`
                    : `✕ ${testResult.message}`}
                </div>
              )}
            </>
          )}

          {tab === 'languages' && (
            <>
              <div className="field-row">
                <div>
                  <label className="label">Interface Language / இடைமுக மொழி</label>
                  <select
                    className="select"
                    value={draft.uiLanguage}
                    onChange={(e) =>
                      setDraft({ ...draft, uiLanguage: e.target.value as 'en' | 'ta' | 'bi' })
                    }
                  >
                    <option value="en">English</option>
                    <option value="ta">தமிழ் (Tamil)</option>
                    <option value="bi">Bilingual (English · தமிழ்)</option>
                  </select>
                </div>
                <div>
                  <label className="label">Incoming translation target</label>
                  <select
                    className="select"
                    value={draft.incomingTargetLanguage}
                    onChange={(e) =>
                      setDraft({ ...draft, incomingTargetLanguage: e.target.value })
                    }
                  >
                    {languages.map((l) => (
                      <option key={l.code} value={l.name}>
                        {l.name} ({l.nativeName})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="field-row">
                <div>
                  <label className="label">Primary language</label>
                  <select
                    className="select"
                    value={draft.primaryLanguage}
                    onChange={(e) => setDraft({ ...draft, primaryLanguage: e.target.value })}
                  >
                    {languages.map((l) => (
                      <option key={l.code} value={l.name}>
                        {l.name} ({l.nativeName})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label">Default outgoing target</label>
                  <select
                    className="select"
                    value={draft.outgoingTargetLanguage}
                    onChange={(e) =>
                      setDraft({ ...draft, outgoingTargetLanguage: e.target.value })
                    }
                  >
                    <option value="Auto">Auto (contact pref, fallback Secondary)</option>
                    {languages.map((l) => (
                      <option key={l.code} value={l.name}>
                        {l.name} ({l.nativeName})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="field-row">
                <div>
                  <label className="label">Secondary language</label>
                  <select
                    className="select"
                    value={draft.secondaryLanguage}
                    onChange={(e) => setDraft({ ...draft, secondaryLanguage: e.target.value })}
                  >
                    {languages.map((l) => (
                      <option key={l.code} value={l.name}>
                        {l.name} ({l.nativeName})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label">Additional language</label>
                  <select
                    className="select"
                    value={draft.additionalLanguage}
                    onChange={(e) => setDraft({ ...draft, additionalLanguage: e.target.value })}
                  >
                    {languages.map((l) => (
                      <option key={l.code} value={l.name}>
                        {l.name} ({l.nativeName})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="field-row">
                <div>
                  <label className="label">Default rewrite tone</label>
                  <select
                    className="select"
                    value={draft.defaultRewriteTone}
                    onChange={(e) => setDraft({ ...draft, defaultRewriteTone: e.target.value })}
                  >
                    {TONE_PRESETS.map((tone) => (
                      <option key={tone} value={tone}>
                        {tone}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label">Default rewrite intensity</label>
                  <select
                    className="select"
                    value={draft.defaultIntensity}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        defaultIntensity: e.target.value as 'light' | 'balanced' | 'strong',
                      })
                    }
                  >
                    <option value="light">{t(uiLang, 'light')}</option>
                    <option value="balanced">{t(uiLang, 'balanced')}</option>
                    <option value="strong">{t(uiLang, 'strong')}</option>
                  </select>
                </div>
              </div>

              <div className="toggle-row">
                <div>
                  <div style={{ fontWeight: 600 }}>Auto-translate incoming messages</div>
                  <div className="toggle-desc">Automatically translate new messages in 1:1 chats</div>
                </div>
                <input
                  type="checkbox"
                  checked={draft.autoTranslateIncoming}
                  onChange={(e) =>
                    setDraft({ ...draft, autoTranslateIncoming: e.target.checked })
                  }
                />
              </div>

              <div className="toggle-row">
                <div>
                  <div style={{ fontWeight: 600 }}>Translate group chats</div>
                  <div className="toggle-desc">Off by default to save API usage and noise</div>
                </div>
                <input
                  type="checkbox"
                  checked={draft.translateGroups}
                  onChange={(e) => setDraft({ ...draft, translateGroups: e.target.checked })}
                />
              </div>

              <div className="toggle-row">
                <div>
                  <div style={{ fontWeight: 600 }}>Show translations expanded by default</div>
                  <div className="toggle-desc">You can still hide/show any single message</div>
                </div>
                <input
                  type="checkbox"
                  checked={draft.showTranslations}
                  onChange={(e) => setDraft({ ...draft, showTranslations: e.target.checked })}
                />
              </div>
            </>
          )}

          {tab === 'contacts' && (
            <div>
              {contacts.length === 0 ? (
                <div className="note">{t(uiLang, 'noContacts')}</div>
              ) : (
                contacts.map((c) => (
                  <div key={c.contactKey} className="contact-list-item">
                    <div>
                      <div style={{ fontWeight: 600 }}>
                        {c.isGroup ? '👥' : '👤'} {c.displayName}
                      </div>
                      <div className="toggle-desc">
                        In: {c.incomingTargetLang || 'Global'} · Out: {c.outgoingTargetLang || 'Global'} · Tone:{' '}
                        {c.defaultTone || 'Global'}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-danger"
                      onClick={() => void handleDeleteContact(c.contactKey)}
                    >
                      {t(uiLang, 'delete')}
                    </button>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === 'shortcuts' && (
            <>
              <div className="field">
                <label className="label">Translate current draft</label>
                <input
                  type="text"
                  className="input"
                  value={draft.shortcuts.translateDraft}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      shortcuts: { ...draft.shortcuts, translateDraft: e.target.value },
                    })
                  }
                />
              </div>
              <div className="field">
                <label className="label">Rewrite current draft</label>
                <input
                  type="text"
                  className="input"
                  value={draft.shortcuts.rewriteDraft}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      shortcuts: { ...draft.shortcuts, rewriteDraft: e.target.value },
                    })
                  }
                />
              </div>
              <div className="field">
                <label className="label">Translate + Improve</label>
                <input
                  type="text"
                  className="input"
                  value={draft.shortcuts.translateAndImprove}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      shortcuts: { ...draft.shortcuts, translateAndImprove: e.target.value },
                    })
                  }
                />
              </div>
              <div className="note">
                Press <span className="kbd">Escape</span> to close any open AI menu. Use combos like{' '}
                <span className="kbd">Ctrl+Shift+T</span> to avoid WhatsApp shortcut conflicts.
              </div>
            </>
          )}

          {tab === 'privacy' && (
            <>
              <div className="toggle-row">
                <div>
                  <div style={{ fontWeight: 600 }}>Local translation cache</div>
                  <div className="toggle-desc">
                    SHA-256 keyed cache prevents duplicate Gemini API calls ({cache.entryCount} entries, ~
                    {Math.round(cache.approxBytes / 1024)} KB)
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={draft.cacheEnabled}
                  onChange={(e) => setDraft({ ...draft, cacheEnabled: e.target.checked })}
                />
              </div>

              <div style={{ margin: '10px 0' }}>
                <button type="button" className="btn btn-danger" onClick={() => void handleClearCache()}>
                  🗑 {t(uiLang, 'clearCache')}
                </button>
              </div>

              <div className="field">
                <label className="label">Privacy Guarantees</label>
                <div className="toggle-desc" style={{ lineHeight: 1.6 }}>
                  • Zero analytics, telemetry, or third-party tracking.
                  <br />• API key stored in Windows Credential Manager and never sent to WhatsApp DOM.
                  <br />• Only the specific message text requested is sent to Google Gemini.
                  <br />• Contact preferences remain strictly local in SQLite.
                  <br />• Diagnostics logs never record message text, translations, or contact names.
                </div>
              </div>

              <div className="field">
                <label className="label">DOM Selector Health (live)</label>
                <div className="input" style={{ fontFamily: 'ui-monospace, Consolas, monospace', fontSize: '11.5px' }}>
                  {collectDomHealthSummary()}
                </div>
              </div>

              <div className="field">
                <label className="label">Diagnostics Log Directory</label>
                <div className="input" style={{ fontFamily: 'ui-monospace, Consolas, monospace', fontSize: '11.5px' }}>
                  {logsDir}
                </div>
              </div>
            </>
          )}

          {tab === 'updates' && (
            <>
              <div className="field">
                <label className="label">Current Version</label>
                <div style={{ fontWeight: 600 }}>v{version}</div>
              </div>

              <div className="field">
                <label className="label">GitHub Repository (owner/repo)</label>
                <input
                  type="text"
                  className="input"
                  value={draft.githubRepo}
                  placeholder="e.g. ahzem/wa-ai-assistant"
                  onChange={(e) => setDraft({ ...draft, githubRepo: e.target.value })}
                />
                <div className="note">
                  Checks GitHub Releases only when configured. Updates preserve your Gemini API key, settings, contacts, and WhatsApp bridge.
                </div>
              </div>

              <div className="field">
                <label className="label">Private Repo Token (optional — Contents: Read-only)</label>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <input
                    type="password"
                    className="input"
                    value={newGhToken}
                    autoComplete="off"
                    placeholder={
                      githubToken.configured
                        ? `Saved via ${githubToken.source} (paste new token to replace)`
                        : 'Only needed if your GitHub repo is private'
                    }
                    onChange={(e) => setNewGhToken(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn"
                    disabled={!newGhToken.trim()}
                    onClick={() => void handleSaveGhToken()}
                  >
                    {t(uiLang, 'save')}
                  </button>
                  {githubToken.source === 'credential_manager' && (
                    <button
                      type="button"
                      className="btn btn-danger"
                      onClick={() => void handleDeleteGhToken()}
                    >
                      {t(uiLang, 'delete')}
                    </button>
                  )}
                </div>
                <div className="note">Stored securely in Windows Credential Manager (never exposed to WhatsApp DOM).</div>
                {ghMsg && <div className={ghMsg.ok ? 'success-banner' : 'error-banner'}>{ghMsg.text}</div>}
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '10px' }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={checkingUpdate || applyingUpdate}
                  onClick={() => void handleCheckUpdate()}
                >
                  {checkingUpdate ? <span className="spinner" /> : '↻'} Check for Updates
                </button>

                {updateInfo?.updateAvailable && updateInfo.assetFound && (
                  <button
                    type="button"
                    className="btn btn-undo"
                    disabled={applyingUpdate}
                    onClick={() => void handleApplyUpdate()}
                  >
                    {applyingUpdate ? <span className="spinner" /> : '↑'} Update to v{updateInfo.latestVersion} (
                    {(updateInfo.assetSizeBytes / (1024 * 1024)).toFixed(1)} MB)
                  </button>
                )}
              </div>

              {updateMsg && (
                <div className={updateMsg.ok ? 'success-banner' : 'error-banner'}>{updateMsg.text}</div>
              )}

              {updateInfo?.updateAvailable && updateInfo.releaseNotes && (
                <div className="preview-box">
                  <div className="preview-meta">
                    <span>Release notes (v{updateInfo.latestVersion})</span>
                    <span>
                      {updateInfo.assetFound ? 'Ready to install' : 'Missing ZIP asset'}
                    </span>
                  </div>
                  <div style={{ whiteSpace: 'pre-wrap', fontSize: '12px' }}>
                    {updateInfo.releaseNotes}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="modal-footer">
          <span className="note" style={{ marginTop: 0 }}>
            {savedNotice ? `✓ ${t(uiLang, 'saved')}` : 'Changes apply immediately inside WhatsApp.'}
          </span>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button type="button" className="btn" onClick={onClose}>
              {t(uiLang, 'close')}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={saving}
              onClick={() => void handleSaveAll()}
            >
              {t(uiLang, 'save')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
