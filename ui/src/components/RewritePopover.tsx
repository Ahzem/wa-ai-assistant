import React, { useState } from 'react';
import { rpc } from '../bridge';
import { t, type UiLang } from '../i18n';
import {
  TONE_PRESETS,
  type LanguageInfo,
  type RewriteAction,
  type RewriteResult,
} from '../types';

interface Props {
  anchorRect: DOMRect;
  uiLang: UiLang;
  initialTab: 'rewrite' | 'translate_improve';
  focusCustom?: boolean;
  initialDraft: string;
  languages: LanguageInfo[];
  defaultTargetLang: string;
  defaultTone: string;
  defaultIntensity: 'light' | 'balanced' | 'strong';
  onApplyToDraft: (original: string, nextText: string, label: string) => void;
  onClose: () => void;
}

const REWRITE_ACTIONS: Array<{ id: RewriteAction; labelKey: Parameters<typeof t>[1] }> = [
  { id: 'improve_grammar', labelKey: 'actionImproveGrammar' },
  { id: 'make_natural', labelKey: 'actionMakeNatural' },
  { id: 'professional', labelKey: 'professional' },
  { id: 'friendly', labelKey: 'friendly' },
  { id: 'polite', labelKey: 'polite' },
  { id: 'shorten', labelKey: 'actionShorten' },
  { id: 'expand', labelKey: 'actionExpand' },
  { id: 'simplify', labelKey: 'actionSimplify' },
  { id: 'custom', labelKey: 'custom' },
];

export const RewritePopover: React.FC<Props> = ({
  anchorRect,
  uiLang,
  initialTab,
  focusCustom,
  initialDraft,
  languages,
  defaultTargetLang,
  defaultTone,
  defaultIntensity,
  onApplyToDraft,
  onClose,
}) => {
  const [tab, setTab] = useState<'rewrite' | 'translate_improve'>(initialTab);
  const [draft, setDraft] = useState(initialDraft);
  const [action, setAction] = useState<RewriteAction>(focusCustom ? 'custom' : 'make_natural');
  const [sourceLang, setSourceLang] = useState('auto');
  const [targetLang, setTargetLang] = useState(defaultTargetLang || 'English');
  const [customTargetLang, setCustomTargetLang] = useState(
    Boolean(defaultTargetLang && !languages.some((l) => l.name === defaultTargetLang)),
  );
  const [tone, setTone] = useState(defaultTone || 'Professional & Friendly');
  const [intensity, setIntensity] = useState<'light' | 'balanced' | 'strong'>(defaultIntensity);
  const [customInstructions, setCustomInstructions] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RewriteResult | null>(null);
  const [editableOutput, setEditableOutput] = useState('');
  const [copied, setCopied] = useState(false);

  const run = async (overrideAction?: RewriteAction) => {
    const clean = draft.trim();
    if (!clean) {
      setError(t(uiLang, 'emptyDraft'));
      return;
    }
    const chosenAction = overrideAction ?? action;
    if (tab === 'rewrite' && chosenAction === 'custom' && !customInstructions.trim()) {
      setError('Enter custom instructions first.');
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res =
        tab === 'rewrite'
          ? await rpc.rewriteMessage(
              clean,
              chosenAction,
              undefined,
              intensity,
              chosenAction === 'custom' ? customInstructions.trim() : undefined,
            )
          : await rpc.translateAndRewrite(
              clean,
              sourceLang,
              targetLang,
              tone,
              intensity,
              customInstructions.trim() || undefined,
            );
      setResult(res);
      setEditableOutput(res.rewrittenText);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(editableOutput);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      className="popover"
      style={{
        left: `${Math.max(12, Math.min(anchorRect.left + 8, window.innerWidth - 472))}px`,
        bottom: `${Math.max(48, window.innerHeight - anchorRect.top + 42)}px`,
      }}
    >
      <div className="popover-header">
        <div className="popover-title">✦ WhatsApp AI Composer</div>
        <button type="button" className="btn btn-ghost" onClick={onClose} title={t(uiLang, 'close')}>
          ✕
        </button>
      </div>

      <div className="tabs">
        <button
          type="button"
          className={`tab ${tab === 'rewrite' ? 'active' : ''}`}
          onClick={() => {
            setTab('rewrite');
            setError(null);
          }}
        >
          ✎ {t(uiLang, 'rewrite')}
        </button>
        <button
          type="button"
          className={`tab ${tab === 'translate_improve' ? 'active' : ''}`}
          onClick={() => {
            setTab('translate_improve');
            setError(null);
          }}
        >
          文A {t(uiLang, 'improve')}
        </button>
      </div>

      <div className="field">
        <label className="label">Draft message</label>
        <textarea
          className="textarea"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={t(uiLang, 'emptyDraft')}
          rows={3}
        />
      </div>

      {tab === 'rewrite' ? (
        <>
          <div className="chip-grid">
            {REWRITE_ACTIONS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`btn ${action === item.id ? 'btn-chip-active' : ''}`}
                disabled={loading}
                onClick={() => {
                  setAction(item.id);
                  if (item.id !== 'custom' && draft.trim()) {
                    void run(item.id);
                  }
                }}
              >
                {t(uiLang, item.labelKey)}
              </button>
            ))}
          </div>

          {action === 'custom' && (
            <div className="field">
              <label className="label">{t(uiLang, 'customInstructions')}</label>
              <input
                type="text"
                className="input"
                autoFocus={focusCustom}
                value={customInstructions}
                onChange={(e) => setCustomInstructions(e.target.value)}
                placeholder={t(uiLang, 'customPlaceholder')}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void run('custom');
                }}
              />
            </div>
          )}
        </>
      ) : (
        <>
          <div className="field-row">
            <div>
              <label className="label">{t(uiLang, 'sourceLang')}</label>
              <select
                className="select"
                value={sourceLang}
                onChange={(e) => setSourceLang(e.target.value)}
              >
                <option value="auto">{t(uiLang, 'autoDetect')}</option>
                {languages.map((l) => (
                  <option key={l.code} value={l.name}>
                    {l.name} ({l.nativeName})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">{t(uiLang, 'targetLang')}</label>
              {!customTargetLang ? (
                <select
                  className="select"
                  value={targetLang}
                  onChange={(e) => {
                    if (e.target.value === '__other__') {
                      setCustomTargetLang(true);
                      setTargetLang('');
                    } else {
                      setTargetLang(e.target.value);
                    }
                  }}
                >
                  {languages.map((l) => (
                    <option key={l.code} value={l.name}>
                      {l.name} ({l.nativeName})
                    </option>
                  ))}
                  <option value="__other__">Other language…</option>
                </select>
              ) : (
                <div style={{ display: 'flex', gap: '4px' }}>
                  <input
                    type="text"
                    className="input"
                    placeholder="Language…"
                    value={targetLang}
                    onChange={(e) => setTargetLang(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      setCustomTargetLang(false);
                      setTargetLang('English');
                    }}
                  >
                    List
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="field-row">
            <div>
              <label className="label">{t(uiLang, 'tone')}</label>
              <select className="select" value={tone} onChange={(e) => setTone(e.target.value)}>
                {TONE_PRESETS.map((preset) => (
                  <option key={preset} value={preset}>
                    {preset}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label">{t(uiLang, 'intensity')}</label>
              <select
                className="select"
                value={intensity}
                onChange={(e) => setIntensity(e.target.value as 'light' | 'balanced' | 'strong')}
              >
                <option value="light">{t(uiLang, 'light')}</option>
                <option value="balanced">{t(uiLang, 'balanced')}</option>
                <option value="strong">{t(uiLang, 'strong')}</option>
              </select>
            </div>
          </div>

          <div className="field">
            <label className="label">{t(uiLang, 'customInstructions')} (optional)</label>
            <input
              type="text"
              className="input"
              value={customInstructions}
              onChange={(e) => setCustomInstructions(e.target.value)}
              placeholder={t(uiLang, 'customPlaceholder')}
            />
          </div>
        </>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
        <span className="note" style={{ marginTop: 0 }}>
          {t(uiLang, 'safetyNote')}
        </span>
        <button type="button" className="btn btn-primary" disabled={loading} onClick={() => void run()}>
          {loading ? <span className="spinner" /> : '✦'}{' '}
          {tab === 'rewrite' ? t(uiLang, 'rewrite') : t(uiLang, 'improve')}
        </button>
      </div>

      {error && <div className="error-banner">{error}</div>}

      {result && (
        <div className="preview-box">
          <div className="preview-meta">
            <span>
              {result.detectedCode.toUpperCase()} · {result.appliedTone}
            </span>
            <span>{result.latencyMs} ms</span>
          </div>
          <textarea
            className="textarea"
            value={editableOutput}
            onChange={(e) => setEditableOutput(e.target.value)}
            rows={3}
          />
          {result.notes && <div className="note">{result.notes}</div>}
          <div className="footer-actions">
            <button type="button" className="btn" onClick={handleCopy}>
              {copied ? t(uiLang, 'copied') : t(uiLang, 'copy')}
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                onApplyToDraft(initialDraft, editableOutput, result.appliedTone);
                onClose();
              }}
            >
              ✓ {t(uiLang, 'replaceDraft')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
