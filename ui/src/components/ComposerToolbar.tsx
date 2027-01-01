import React from 'react';
import { t, type UiLang } from '../i18n';
import type { ActiveChatInfo, ContactPreference, UndoEntry } from '../types';

interface Props {
  rect: DOMRect;
  uiLang: UiLang;
  working: boolean;
  workingLabel: string | null;
  paused: boolean;
  apiKeyConfigured: boolean;
  activeChat: ActiveChatInfo | null;
  contactPref: ContactPreference | null;
  outgoingTargetLabel: string;
  incomingTargetLabel: string;
  undoEntry: UndoEntry | null;
  updateVersion: string | null;
  shortcuts: {
    translateDraft: string;
    rewriteDraft: string;
    translateAndImprove: string;
  };
  onTranslateDraft: () => void;
  onOpenRewrite: (tab: 'rewrite' | 'translate_improve', focusCustom?: boolean) => void;
  onQuickRewrite: (action: 'professional' | 'friendly') => void;
  onUndo: () => void;
  onOpenContactPrefs: () => void;
  onOpenSettings: (tab?: 'api' | 'languages' | 'contacts' | 'shortcuts' | 'privacy' | 'updates') => void;
}

export const ComposerToolbar: React.FC<Props> = ({
  rect,
  uiLang,
  working,
  workingLabel,
  paused,
  apiKeyConfigured,
  activeChat,
  contactPref,
  outgoingTargetLabel,
  incomingTargetLabel,
  undoEntry,
  updateVersion,
  shortcuts,
  onTranslateDraft,
  onOpenRewrite,
  onQuickRewrite,
  onUndo,
  onOpenContactPrefs,
  onOpenSettings,
}) => {
  const dotClass = !apiKeyConfigured
    ? 'status-dot warn'
    : working
      ? 'status-dot working'
      : paused
        ? 'status-dot paused'
        : 'status-dot';

  const statusTitle = !apiKeyConfigured
    ? t(uiLang, 'noApiKey')
    : working
      ? workingLabel || t(uiLang, 'working')
      : paused
        ? t(uiLang, 'paused')
        : t(uiLang, 'ready');

  const shortIn = incomingTargetLabel.slice(0, 2).toUpperCase();
  const shortOut = outgoingTargetLabel.slice(0, 2).toUpperCase();
  const compactLang: UiLang = uiLang === 'bi' ? 'en' : uiLang;
  const contactName = contactPref?.displayName || activeChat?.name || '';

  return (
    <div
      className="toolbar-dock"
      style={{
        left: `${Math.max(0, rect.left)}px`,
        width: `${Math.max(240, rect.width)}px`,
        bottom: `${Math.max(0, window.innerHeight - rect.top)}px`,
      }}
      role="toolbar"
      aria-label="WhatsApp AI Assistant"
    >
      <span className={dotClass} title={statusTitle} />

      <div className="toolbar-scroll">
        {!apiKeyConfigured ? (
          <button type="button" className="btn btn-primary" onClick={() => onOpenSettings('api')}>
            🔑 {t(compactLang, 'noApiKey')}
          </button>
        ) : (
          <>
            <button
              type="button"
              className="btn btn-primary"
              disabled={working}
              title={`${t(uiLang, 'translate')} (${shortcuts.translateDraft})`}
              onClick={onTranslateDraft}
            >
              {working ? <span className="spinner" /> : '文A'} {t(compactLang, 'translate')}
            </button>

            <button
              type="button"
              className="btn"
              disabled={working}
              title={`${t(uiLang, 'rewrite')} (${shortcuts.rewriteDraft})`}
              onClick={() => onOpenRewrite('rewrite')}
            >
              ✎ {t(compactLang, 'rewrite')}
            </button>

            <button
              type="button"
              className="btn"
              disabled={working}
              title={t(uiLang, 'professional')}
              onClick={() => onQuickRewrite('professional')}
            >
              {t(compactLang, 'professional')}
            </button>

            <button
              type="button"
              className="btn"
              disabled={working}
              title={t(uiLang, 'friendly')}
              onClick={() => onQuickRewrite('friendly')}
            >
              {t(compactLang, 'friendly')}
            </button>

            <button
              type="button"
              className="btn"
              disabled={working}
              title={`${t(uiLang, 'improve')} (${shortcuts.translateAndImprove})`}
              onClick={() => onOpenRewrite('translate_improve')}
            >
              ✦ {compactLang === 'ta' ? 'மேம்படுத்து' : 'Improve'}
            </button>

            <button
              type="button"
              className="btn"
              disabled={working}
              title={t(uiLang, 'custom')}
              onClick={() => onOpenRewrite('rewrite', true)}
            >
              {t(compactLang, 'custom')}
            </button>
          </>
        )}

        {undoEntry && (
          <button
            type="button"
            className="btn btn-undo"
            title={t(uiLang, 'restoreOriginal')}
            onClick={onUndo}
          >
            ↶ {t(compactLang, 'undo')}
          </button>
        )}
      </div>

      {activeChat && (
        <button
          type="button"
          className="contact-badge"
          title={`${contactName} — ${t(uiLang, 'contactPrefs')}`}
          onClick={onOpenContactPrefs}
        >
          <span>{activeChat.isGroup ? '👥' : '👤'}</span>
          <span className="contact-badge-name">{contactName}</span>
          <span className="contact-badge-pair">
            {shortIn}↔{shortOut}
          </span>
        </button>
      )}

      {updateVersion && (
        <button
          type="button"
          className="btn btn-undo"
          title={`Update available: v${updateVersion}`}
          onClick={() => onOpenSettings('updates')}
        >
          ↑ v{updateVersion}
        </button>
      )}

      <button
        type="button"
        className="btn btn-ghost"
        title={t(uiLang, 'settings')}
        onClick={() => onOpenSettings()}
      >
        ⚙
      </button>
    </div>
  );
};
