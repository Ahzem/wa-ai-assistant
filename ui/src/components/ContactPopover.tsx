import React, { useState } from 'react';
import { t, type UiLang } from '../i18n';
import {
  TONE_PRESETS,
  type ActiveChatInfo,
  type ContactPreference,
  type LanguageInfo,
} from '../types';

interface Props {
  anchorRect: DOMRect;
  uiLang: UiLang;
  chat: ActiveChatInfo;
  existing: ContactPreference | null;
  languages: LanguageInfo[];
  onSave: (pref: ContactPreference) => Promise<void>;
  onDelete: (contactKey: string) => Promise<void>;
  onClose: () => void;
}

export const ContactPopover: React.FC<Props> = ({
  anchorRect,
  uiLang,
  chat,
  existing,
  languages,
  onSave,
  onDelete,
  onClose,
}) => {
  const [incomingLang, setIncomingLang] = useState(existing?.incomingTargetLang ?? '');
  const [outgoingLang, setOutgoingLang] = useState(existing?.outgoingTargetLang ?? '');
  const [customIn, setCustomIn] = useState(
    Boolean(existing?.incomingTargetLang && !languages.some((l) => l.name === existing.incomingTargetLang)),
  );
  const [customOut, setCustomOut] = useState(
    Boolean(existing?.outgoingTargetLang && !languages.some((l) => l.name === existing.outgoingTargetLang)),
  );
  const [defaultTone, setDefaultTone] = useState(existing?.defaultTone ?? '');
  const [autoMode, setAutoMode] = useState<'inherit' | 'on' | 'off'>(
    existing?.autoTranslateIncoming === true
      ? 'on'
      : existing?.autoTranslateIncoming === false
        ? 'off'
        : 'inherit',
  );
  const [showMode, setShowMode] = useState<'inherit' | 'on' | 'off'>(
    existing?.showTranslations === true
      ? 'on'
      : existing?.showTranslations === false
        ? 'off'
        : 'inherit',
  );
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSave({
        contactKey: chat.contactKey,
        displayName: chat.name,
        isGroup: chat.isGroup,
        incomingTargetLang: incomingLang.trim() || null,
        outgoingTargetLang: outgoingLang.trim() || null,
        defaultTone: defaultTone.trim() || null,
        autoTranslateIncoming: autoMode === 'inherit' ? null : autoMode === 'on',
        showTranslations: showMode === 'inherit' ? null : showMode === 'on',
        updatedAt: Date.now(),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!existing) return;
    setSaving(true);
    try {
      await onDelete(existing.contactKey);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="popover popover-sm"
      style={{
        right: `${Math.max(12, window.innerWidth - anchorRect.right)}px`,
        bottom: `${Math.max(48, window.innerHeight - anchorRect.top + 42)}px`,
      }}
    >
      <div className="popover-header">
        <div className="popover-title">
          {chat.isGroup ? '👥' : '👤'} {chat.name}
        </div>
        <button type="button" className="btn btn-ghost" onClick={onClose}>
          ✕
        </button>
      </div>

      <div className="field">
        <label className="label">Incoming translation language</label>
        {!customIn ? (
          <select
            className="select"
            value={incomingLang}
            onChange={(e) => {
              if (e.target.value === '__other__') {
                setCustomIn(true);
                setIncomingLang('');
              } else {
                setIncomingLang(e.target.value);
              }
            }}
          >
            <option value="">{t(uiLang, 'globalDefault')}</option>
            {languages.map((l) => (
              <option key={l.code} value={l.name}>
                {l.name} ({l.nativeName})
              </option>
            ))}
            <option value="__other__">Other language…</option>
          </select>
        ) : (
          <div style={{ display: 'flex', gap: '6px' }}>
            <input
              type="text"
              className="input"
              placeholder="e.g. Malay, Korean, Italian…"
              value={incomingLang}
              onChange={(e) => setIncomingLang(e.target.value)}
            />
            <button type="button" className="btn" onClick={() => setCustomIn(false)}>
              List
            </button>
          </div>
        )}
      </div>

      <div className="field">
        <label className="label">Outgoing translation language</label>
        {!customOut ? (
          <select
            className="select"
            value={outgoingLang}
            onChange={(e) => {
              if (e.target.value === '__other__') {
                setCustomOut(true);
                setOutgoingLang('');
              } else {
                setOutgoingLang(e.target.value);
              }
            }}
          >
            <option value="">{t(uiLang, 'globalDefault')}</option>
            {languages.map((l) => (
              <option key={l.code} value={l.name}>
                {l.name} ({l.nativeName})
              </option>
            ))}
            <option value="__other__">Other language…</option>
          </select>
        ) : (
          <div style={{ display: 'flex', gap: '6px' }}>
            <input
              type="text"
              className="input"
              placeholder="e.g. Malay, Korean, Italian…"
              value={outgoingLang}
              onChange={(e) => setOutgoingLang(e.target.value)}
            />
            <button type="button" className="btn" onClick={() => setCustomOut(false)}>
              List
            </button>
          </div>
        )}
      </div>

      <div className="field">
        <label className="label">Default tone</label>
        <select
          className="select"
          value={defaultTone}
          onChange={(e) => setDefaultTone(e.target.value)}
        >
          <option value="">{t(uiLang, 'globalDefault')}</option>
          {TONE_PRESETS.map((tone) => (
            <option key={tone} value={tone}>
              {tone}
            </option>
          ))}
        </select>
      </div>

      <div className="field-row">
        <div>
          <label className="label">Auto-translate</label>
          <select
            className="select"
            value={autoMode}
            onChange={(e) => setAutoMode(e.target.value as 'inherit' | 'on' | 'off')}
          >
            <option value="inherit">Global</option>
            <option value="on">Enabled</option>
            <option value="off">Disabled</option>
          </select>
        </div>
        <div>
          <label className="label">Show inline</label>
          <select
            className="select"
            value={showMode}
            onChange={(e) => setShowMode(e.target.value as 'inherit' | 'on' | 'off')}
          >
            <option value="inherit">Global</option>
            <option value="on">Show</option>
            <option value="off">Hide</option>
          </select>
        </div>
      </div>

      <div className="note">Stored locally only. Contact names are never uploaded.</div>

      <div className="footer-actions" style={{ justifyContent: existing ? 'space-between' : 'flex-end' }}>
        {existing && (
          <button type="button" className="btn btn-danger" disabled={saving} onClick={handleDelete}>
            Reset
          </button>
        )}
        <div style={{ display: 'flex', gap: '6px' }}>
          <button type="button" className="btn" onClick={onClose}>
            {t(uiLang, 'cancel')}
          </button>
          <button type="button" className="btn btn-primary" disabled={saving} onClick={handleSave}>
            {t(uiLang, 'save')}
          </button>
        </div>
      </div>
    </div>
  );
};
