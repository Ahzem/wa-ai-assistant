import React, { useCallback, useEffect, useRef, useState } from 'react';
import { rpc } from './bridge';
import { ComposerToolbar } from './components/ComposerToolbar';
import { ContactPopover } from './components/ContactPopover';
import { RewritePopover } from './components/RewritePopover';
import { SettingsModal, type SettingsTab } from './components/SettingsModal';
import { t } from './i18n';
import { InlineTranslationManager } from './inline-manager';
import type {
  ActiveChatInfo,
  ApiKeyStatus,
  AppSettings,
  BootstrapData,
  CacheStats,
  ContactPreference,
  UndoEntry,
  UpdateCheckResult,
} from './types';
import {
  collectDomHealthSummary,
  detectDarkMode,
  getActiveChatInfo,
  getComposerFooter,
  readComposerText,
  replaceComposerText,
  scanIncomingMessages,
} from './whatsapp-dom';

function matchesShortcut(e: KeyboardEvent, combo: string): boolean {
  const parts = combo
    .toLowerCase()
    .split('+')
    .map((p) => p.trim());
  const needCtrl = parts.includes('ctrl') || parts.includes('control');
  const needShift = parts.includes('shift');
  const needAlt = parts.includes('alt');
  const key = parts.find((p) => !['ctrl', 'control', 'shift', 'alt'].includes(p));
  if (!key) return false;
  return (
    e.ctrlKey === needCtrl &&
    e.shiftKey === needShift &&
    e.altKey === needAlt &&
    e.key.toLowerCase() === key
  );
}

export const App: React.FC<{ manager: InlineTranslationManager }> = ({ manager }) => {
  const [boot, setBoot] = useState<BootstrapData | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [contacts, setContacts] = useState<ContactPreference[]>([]);
  const [apiKey, setApiKey] = useState<ApiKeyStatus>({ configured: false, source: 'none' });
  const [githubToken, setGithubToken] = useState<ApiKeyStatus>({ configured: false, source: 'none' });
  const [latestUpdate, setLatestUpdate] = useState<UpdateCheckResult | null>(null);
  const [cache, setCache] = useState<CacheStats>({ entryCount: 0, approxBytes: 0 });
  const [dark, setDark] = useState<boolean>(detectDarkMode());
  const [paused, setPaused] = useState(false);

  const [footerRect, setFooterRect] = useState<DOMRect | null>(null);
  const [activeChat, setActiveChat] = useState<ActiveChatInfo | null>(null);
  const [working, setWorking] = useState(false);
  const [workingLabel, setWorkingLabel] = useState<string | null>(null);
  const [undoEntry, setUndoEntry] = useState<UndoEntry | null>(null);
  const [lastTranslatedOutput, setLastTranslatedOutput] = useState<string | null>(null);

  const [rewriteOpen, setRewriteOpen] = useState<{
    tab: 'rewrite' | 'translate_improve';
    focusCustom?: boolean;
  } | null>(null);
  const [contactOpen, setContactOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState<SettingsTab | true | false>(false);
  const [toast, setToast] = useState<{ text: string; isError: boolean } | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const lastHealthLogRef = useRef<string>('');

  const showToast = useCallback((text: string, isError = false) => {
    setToast({ text, isError });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), isError ? 5200 : 2800);
  }, []);

  // Expose tray pause state hook
  useEffect(() => {
    window.__waAiSetPaused = (next: boolean) => {
      setPaused(next);
      showToast(next ? 'Auto-translation paused' : 'Auto-translation resumed');
    };
    return () => {
      delete window.__waAiSetPaused;
    };
  }, [showToast]);

  // Initial bootstrap from Rust backend over CDP binding
  useEffect(() => {
    let mounted = true;
    rpc
      .bootstrap()
      .then((data) => {
        if (!mounted) return;
        setBoot(data);
        setSettings(data.settings);
        setContacts(data.contacts);
        setApiKey(data.apiKey);
        setGithubToken(data.githubToken);
        setCache(data.cache);
        void rpc.reportHealth(collectDomHealthSummary());
        // Silent background update check (only if user configured a GitHub repo!)
        if (data.settings.githubRepo?.trim()) {
          window.setTimeout(() => {
            rpc
              .checkUpdate(data.settings.githubRepo)
              .then((res) => {
                if (mounted && res.updateAvailable && res.assetFound) {
                  setLatestUpdate(res);
                }
              })
              .catch(() => {});
          }, 4000);
        }
      })
      .catch((err) => {
        if (!mounted) return;
        showToast(err instanceof Error ? err.message : String(err), true);
      });
    return () => {
      mounted = false;
    };
  }, [showToast]);

  // Resolve effective preferences for the currently open chat
  const activeContactPref = activeChat
    ? contacts.find((c) => c.contactKey === activeChat.contactKey) ?? null
    : null;

  const incomingTargetLang =
    activeContactPref?.incomingTargetLang || settings?.incomingTargetLanguage || 'Tamil';

  const outgoingTargetLang =
    activeContactPref?.outgoingTargetLang ||
    (settings?.outgoingTargetLanguage && settings.outgoingTargetLanguage !== 'Auto'
      ? settings.outgoingTargetLanguage
      : settings?.secondaryLanguage || 'English');

  const defaultTone =
    activeContactPref?.defaultTone || settings?.defaultRewriteTone || 'Professional & Friendly';

  const shouldAutoTranslate = (() => {
    if (!settings || !apiKey.configured || paused) return false;
    if (activeContactPref?.autoTranslateIncoming !== null && activeContactPref?.autoTranslateIncoming !== undefined) {
      return activeContactPref.autoTranslateIncoming;
    }
    if (activeChat?.isGroup) return settings.translateGroups;
    return settings.autoTranslateIncoming;
  })();

  const shouldShowTranslations = (() => {
    if (activeContactPref?.showTranslations !== null && activeContactPref?.showTranslations !== undefined) {
      return activeContactPref.showTranslations;
    }
    return settings?.showTranslations ?? true;
  })();

  // Keep InlineTranslationManager config synchronized
  useEffect(() => {
    if (!settings) return;
    manager.setConfig(settings.uiLanguage, shouldShowTranslations, dark, (msg) => {
      if (msg.toLowerCase().includes('api key')) {
        showToast(msg, true);
      }
    });
  }, [manager, settings, shouldShowTranslations, dark, showToast]);

  // Layout tracking, dark mode tracking, and MutationObserver for incoming/edited messages
  useEffect(() => {
    if (!settings) return;
    let rafId = 0;
    let scanTimer: number | null = null;

    const updateLayoutAndTheme = () => {
      const nextDark = detectDarkMode();
      setDark((prev) => (prev === nextDark ? prev : nextDark));

      const footer = getComposerFooter();
      if (footer) {
        const r = footer.getBoundingClientRect();
        if (r.width > 120 && r.height > 20) {
          setFooterRect(r);
          if (lastHealthLogRef.current !== 'docked') {
            lastHealthLogRef.current = 'docked';
            void rpc.reportHealth(`DOCKED ${collectDomHealthSummary()}`);
          }
        } else {
          setFooterRect(null);
        }
      } else {
        setFooterRect(null);
      }

      const info = getActiveChatInfo();
      setActiveChat((prev) => {
        if (!prev && !info) return prev;
        if (prev && info && prev.contactKey === info.contactKey && prev.isGroup === info.isGroup) {
          return prev;
        }
        return info;
      });
    };

    const scheduleScan = () => {
      if (scanTimer !== null) return;
      scanTimer = window.setTimeout(() => {
        scanTimer = null;
        updateLayoutAndTheme();
        const messages = scanIncomingMessages();
        if (messages.length > 0 && apiKey.configured) {
          manager.syncMessages(messages, incomingTargetLang, shouldAutoTranslate);
        }
      }, 280);
    };

    updateLayoutAndTheme();
    scheduleScan();

    const observer = new MutationObserver((mutations) => {
      // Ignore mutations caused purely by our own inline translation elements
      const onlyOurs = mutations.every((m) => {
        const target = m.target as HTMLElement | null;
        return Boolean(target?.closest?.('[data-wa-ai-translation="true"]'));
      });
      if (onlyOurs) return;
      scheduleScan();
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['class', 'data-theme'],
    });

    const onResize = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(updateLayoutAndTheme);
    };
    window.addEventListener('resize', onResize);

    // Light heartbeat keeps toolbar position accurate when sidebar toggles or window snaps
    const interval = window.setInterval(updateLayoutAndTheme, 1200);

    return () => {
      observer.disconnect();
      window.removeEventListener('resize', onResize);
      window.clearInterval(interval);
      if (scanTimer !== null) window.clearTimeout(scanTimer);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [manager, settings, apiKey.configured, incomingTargetLang, shouldAutoTranslate]);

  const applyDraftSafely = useCallback(
    (originalText: string, nextText: string, label: string) => {
      const ok = replaceComposerText(nextText);
      if (!ok) {
        showToast('Could not update WhatsApp draft automatically. Copied to clipboard.', true);
        void navigator.clipboard.writeText(nextText).catch(() => {});
        return;
      }
      setUndoEntry({
        originalText,
        translatedText: nextText,
        label,
        timestamp: Date.now(),
      });
      setLastTranslatedOutput(nextText.trim());
      showToast(`${label} ready — review and press Send manually.`);
    },
    [showToast],
  );

  const handleTranslateDraft = useCallback(async () => {
    if (!settings) return;
    if (!apiKey.configured) {
      setSettingsOpen(true);
      return;
    }
    const draft = readComposerText();
    if (!draft) {
      showToast(t(settings.uiLanguage, 'emptyDraft'), true);
      return;
    }
    if (lastTranslatedOutput && draft === lastTranslatedOutput) {
      showToast('This draft was already translated. Edit it or click Undo to restore original.');
      return;
    }

    setWorking(true);
    setWorkingLabel(`Translating to ${outgoingTargetLang}…`);
    try {
      const res = await rpc.translateMessage(draft, 'auto', outgoingTargetLang, false);
      if (res.skippedSameLanguage) {
        showToast(`Draft is already in ${outgoingTargetLang}.`);
      } else {
        applyDraftSafely(draft, res.translatedText, `Translated (${res.detectedCode.toUpperCase()} → ${outgoingTargetLang})`);
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : String(err), true);
    } finally {
      setWorking(false);
      setWorkingLabel(null);
    }
  }, [settings, apiKey.configured, outgoingTargetLang, lastTranslatedOutput, applyDraftSafely, showToast]);

  const handleQuickRewrite = useCallback(
    async (action: 'professional' | 'friendly') => {
      if (!settings) return;
      if (!apiKey.configured) {
        setSettingsOpen(true);
        return;
      }
      const draft = readComposerText();
      if (!draft) {
        showToast(t(settings.uiLanguage, 'emptyDraft'), true);
        return;
      }
      setWorking(true);
      setWorkingLabel(`Rewriting (${action})…`);
      try {
        const res = await rpc.rewriteMessage(draft, action, undefined, settings.defaultIntensity);
        applyDraftSafely(draft, res.rewrittenText, res.appliedTone);
      } catch (err) {
        showToast(err instanceof Error ? err.message : String(err), true);
      } finally {
        setWorking(false);
        setWorkingLabel(null);
      }
    },
    [settings, apiKey.configured, applyDraftSafely, showToast],
  );

  const handleUndo = useCallback(() => {
    if (!undoEntry) return;
    replaceComposerText(undoEntry.originalText);
    setUndoEntry(null);
    setLastTranslatedOutput(null);
    showToast('Original draft restored.');
  }, [undoEntry, showToast]);

  // Configurable keyboard shortcuts (never conflict with WhatsApp defaults)
  useEffect(() => {
    if (!settings) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (rewriteOpen || contactOpen || settingsOpen) {
          setRewriteOpen(null);
          setContactOpen(false);
          setSettingsOpen(false);
          e.stopPropagation();
        }
        return;
      }
      if (matchesShortcut(e, settings.shortcuts.translateDraft)) {
        e.preventDefault();
        e.stopPropagation();
        void handleTranslateDraft();
      } else if (matchesShortcut(e, settings.shortcuts.rewriteDraft)) {
        e.preventDefault();
        e.stopPropagation();
        setContactOpen(false);
        setRewriteOpen({ tab: 'rewrite' });
      } else if (matchesShortcut(e, settings.shortcuts.translateAndImprove)) {
        e.preventDefault();
        e.stopPropagation();
        setContactOpen(false);
        setRewriteOpen({ tab: 'translate_improve' });
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [settings, rewriteOpen, contactOpen, settingsOpen, handleTranslateDraft]);

  const handleSaveSettings = async (next: AppSettings) => {
    const saved = await rpc.saveSettings(next);
    setSettings(saved);
    showToast(t(saved.uiLanguage, 'saved'));
  };

  const handleSaveContact = async (pref: ContactPreference) => {
    await rpc.upsertContact(pref);
    const list = await rpc.listContacts();
    setContacts(list);
    showToast(`Saved language prefs for ${pref.displayName}`);
  };

  const handleDeleteContact = async (contactKey: string) => {
    await rpc.deleteContact(contactKey);
    const list = await rpc.listContacts();
    setContacts(list);
    showToast('Contact preference reset to global default.');
  };

  if (!boot || !settings) {
    return null;
  }

  return (
    <div className={`wa-ai-theme ${dark ? 'dark' : ''}`}>
      {footerRect ? (
        <ComposerToolbar
          rect={footerRect}
          uiLang={settings.uiLanguage}
          working={working}
          workingLabel={workingLabel}
          paused={paused}
          apiKeyConfigured={apiKey.configured}
          activeChat={activeChat}
          contactPref={activeContactPref}
          incomingTargetLabel={incomingTargetLang}
          outgoingTargetLabel={outgoingTargetLang}
          undoEntry={undoEntry}
          updateVersion={latestUpdate?.updateAvailable ? latestUpdate.latestVersion : null}
          shortcuts={settings.shortcuts}
          onTranslateDraft={() => void handleTranslateDraft()}
          onOpenRewrite={(tab, focusCustom) => {
            setContactOpen(false);
            setRewriteOpen((prev) => (prev && prev.tab === tab && !focusCustom ? null : { tab, focusCustom }));
          }}
          onQuickRewrite={(action) => void handleQuickRewrite(action)}
          onUndo={handleUndo}
          onOpenContactPrefs={() => {
            setRewriteOpen(null);
            setContactOpen((prev) => !prev);
          }}
          onOpenSettings={(tab) => {
            setRewriteOpen(null);
            setContactOpen(false);
            setSettingsOpen(tab ?? true);
          }}
        />
      ) : (
        <button
          type="button"
          className="corner-pill"
          title="WhatsApp AI Assistant — Open Settings / Setup"
          onClick={() => setSettingsOpen(latestUpdate?.updateAvailable ? 'updates' : true)}
        >
          <span className={`status-dot ${apiKey.configured ? (paused ? 'paused' : '') : 'warn'}`} />
          <span>
            ✦ AI {latestUpdate?.updateAvailable ? `· ↑ v${latestUpdate.latestVersion}` : apiKey.configured ? '' : '· Setup'}
          </span>
        </button>
      )}

      {rewriteOpen && footerRect && (
        <RewritePopover
          anchorRect={footerRect}
          uiLang={settings.uiLanguage}
          initialTab={rewriteOpen.tab}
          focusCustom={rewriteOpen.focusCustom}
          initialDraft={readComposerText()}
          languages={boot.languages}
          defaultTargetLang={outgoingTargetLang}
          defaultTone={defaultTone}
          defaultIntensity={settings.defaultIntensity}
          onApplyToDraft={applyDraftSafely}
          onClose={() => setRewriteOpen(null)}
        />
      )}

      {contactOpen && footerRect && activeChat && (
        <ContactPopover
          anchorRect={footerRect}
          uiLang={settings.uiLanguage}
          chat={activeChat}
          existing={activeContactPref}
          languages={boot.languages}
          onSave={handleSaveContact}
          onDelete={handleDeleteContact}
          onClose={() => setContactOpen(false)}
        />
      )}

      {settingsOpen && (
        <SettingsModal
          version={boot.version}
          initialTab={typeof settingsOpen === 'string' ? settingsOpen : undefined}
          settings={settings}
          contacts={contacts}
          languages={boot.languages}
          apiKey={apiKey}
          githubToken={githubToken}
          cache={cache}
          logsDir={boot.logsDir}
          latestUpdate={latestUpdate}
          onSaveSettings={handleSaveSettings}
          onApiKeyChanged={setApiKey}
          onGitHubTokenChanged={setGithubToken}
          onContactsChanged={setContacts}
          onCacheChanged={setCache}
          onUpdateFound={setLatestUpdate}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {toast && (
        <div
          className={`toast ${toast.isError ? 'error' : ''}`}
          style={{
            left: footerRect ? `${Math.max(12, footerRect.left + 12)}px` : undefined,
            right: footerRect ? undefined : '18px',
            bottom: footerRect ? `${Math.max(48, window.innerHeight - footerRect.top + 46)}px` : '58px',
          }}
          role="status"
        >
          <span>{toast.isError ? '⚠' : '✓'}</span>
          <span>{toast.text}</span>
        </div>
      )}
    </div>
  );
};
