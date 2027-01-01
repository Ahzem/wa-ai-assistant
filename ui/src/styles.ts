/**
 * Styles injected into the main WhatsApp document for inline message translation blocks
 * (strictly scoped via `.wa-ai-inline-*` classes so WhatsApp's own CSS is untouched).
 */
export const INLINE_MESSAGE_CSS = `
.wa-ai-inline-wrap {
  margin-top: 5px;
  padding-top: 5px;
  border-top: 1px dashed rgba(11, 20, 26, 0.14);
  font-family: "Segoe UI", "Nirmala UI", "Noto Sans Tamil", "Noto Sans Sinhala", system-ui, sans-serif;
  font-size: 13px;
  line-height: 1.42;
  color: #111b21;
  user-select: text;
}
body.dark .wa-ai-inline-wrap,
[data-theme="dark"] .wa-ai-inline-wrap,
.wa-ai-inline-wrap[data-wa-ai-dark="true"] {
  border-top-color: rgba(233, 237, 239, 0.16);
  color: #e9edef;
}
.wa-ai-inline-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 2px;
  font-size: 10.5px;
  color: #54656f;
  user-select: none;
}
.wa-ai-inline-wrap[data-wa-ai-dark="true"] .wa-ai-inline-header {
  color: #8696a0;
}
.wa-ai-inline-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: #008069;
  font-size: 10px;
}
.wa-ai-inline-wrap[data-wa-ai-dark="true"] .wa-ai-inline-badge {
  color: #00a884;
}
.wa-ai-inline-actions {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  opacity: 0.72;
  transition: opacity 120ms ease;
}
.wa-ai-inline-wrap:hover .wa-ai-inline-actions {
  opacity: 1;
}
.wa-ai-inline-btn {
  appearance: none;
  border: none;
  background: transparent;
  color: inherit;
  cursor: pointer;
  padding: 1px 5px;
  border-radius: 4px;
  font-size: 10.5px;
  line-height: 1.3;
  transition: background 120ms ease, color 120ms ease;
}
.wa-ai-inline-btn:hover {
  background: rgba(0, 168, 132, 0.12);
  color: #008069;
}
.wa-ai-inline-wrap[data-wa-ai-dark="true"] .wa-ai-inline-btn:hover {
  background: rgba(0, 168, 132, 0.18);
  color: #25d366;
}
.wa-ai-inline-text {
  white-space: pre-wrap;
  word-break: break-word;
  font-size: 13.2px;
  line-height: 1.45;
}
.wa-ai-inline-error {
  color: #c62828;
  font-size: 11.5px;
  display: flex;
  align-items: center;
  gap: 6px;
}
.wa-ai-inline-wrap[data-wa-ai-dark="true"] .wa-ai-inline-error {
  color: #ff8a80;
}
.wa-ai-inline-shimmer {
  display: inline-block;
  width: 110px;
  height: 11px;
  border-radius: 4px;
  background: linear-gradient(90deg, rgba(134,150,160,0.16) 25%, rgba(134,150,160,0.32) 50%, rgba(134,150,160,0.16) 75%);
  background-size: 200% 100%;
  animation: waAiShimmer 1.2s infinite linear;
}
@keyframes waAiShimmer {
  0% { background-position: 200% 0; }
  100% { background-position: -200% 0; }
}
.wa-ai-manual-btn {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  margin-top: 4px;
  padding: 2px 7px;
  border-radius: 999px;
  border: 1px solid rgba(0, 168, 132, 0.3);
  background: rgba(0, 168, 132, 0.06);
  color: #008069;
  font-size: 10.5px;
  font-family: "Segoe UI", "Nirmala UI", system-ui, sans-serif;
  cursor: pointer;
  opacity: 0.75;
  transition: opacity 120ms ease, background 120ms ease;
}
.wa-ai-manual-btn:hover {
  opacity: 1;
  background: rgba(0, 168, 132, 0.14);
}
body.dark .wa-ai-manual-btn,
[data-theme="dark"] .wa-ai-manual-btn {
  color: #25d366;
  border-color: rgba(37, 211, 102, 0.35);
  background: rgba(0, 168, 132, 0.14);
}
`;

/**
 * Isolated CSS rendered inside our Shadow DOM host (`#wa-ai-root`) for the
 * composer AI toolbar, Rewrite/Translate+Improve popover, Contact Prefs popover,
 * and bilingual Settings Modal.
 */
export const SHADOW_UI_CSS = `
:host {
  all: initial;
  font-family: "Segoe UI", "Nirmala UI", "Noto Sans Tamil", "Noto Sans Sinhala", system-ui, -apple-system, sans-serif;
  font-size: 13px;
  line-height: 1.4;
  color: var(--wa-ai-fg);
}

.wa-ai-theme {
  --wa-ai-bg: #ffffff;
  --wa-ai-bg-soft: #f0f2f5;
  --wa-ai-bg-hover: #e9edef;
  --wa-ai-fg: #111b21;
  --wa-ai-muted: #54656f;
  --wa-ai-border: rgba(11, 20, 26, 0.12);
  --wa-ai-accent: #00a884;
  --wa-ai-accent-hover: #008f6f;
  --wa-ai-accent-soft: rgba(0, 168, 132, 0.12);
  --wa-ai-danger: #d93025;
  --wa-ai-warn: #b45309;
  --wa-ai-shadow: 0 8px 28px rgba(11, 20, 26, 0.18), 0 1px 4px rgba(11, 20, 26, 0.1);
}

.wa-ai-theme.dark {
  --wa-ai-bg: #202c33;
  --wa-ai-bg-soft: #111b21;
  --wa-ai-bg-hover: #2a3942;
  --wa-ai-fg: #e9edef;
  --wa-ai-muted: #8696a0;
  --wa-ai-border: rgba(233, 237, 239, 0.12);
  --wa-ai-accent: #00a884;
  --wa-ai-accent-hover: #25d366;
  --wa-ai-accent-soft: rgba(0, 168, 132, 0.18);
  --wa-ai-danger: #f28b82;
  --wa-ai-warn: #fbbf24;
  --wa-ai-shadow: 0 10px 32px rgba(0, 0, 0, 0.48), 0 1px 4px rgba(0, 0, 0, 0.35);
}

* {
  box-sizing: border-box;
}

.toolbar-dock {
  position: fixed;
  z-index: 2147483000;
  pointer-events: auto;
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  background: var(--wa-ai-bg);
  border-top: 1px solid var(--wa-ai-border);
  border-bottom: 1px solid var(--wa-ai-border);
  color: var(--wa-ai-fg);
  font-size: 12px;
  user-select: none;
  box-shadow: 0 -2px 10px rgba(0, 0, 0, 0.08);
}

.corner-pill {
  position: fixed;
  right: 18px;
  bottom: 18px;
  z-index: 2147483000;
  pointer-events: auto;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 32px;
  padding: 0 12px;
  border-radius: 999px;
  border: 1px solid var(--wa-ai-accent);
  background: var(--wa-ai-bg);
  color: var(--wa-ai-fg);
  font-family: inherit;
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  box-shadow: var(--wa-ai-shadow);
  transition: transform 120ms ease, background 120ms ease;
}
.corner-pill:hover {
  background: var(--wa-ai-bg-hover);
  transform: translateY(-1px);
}

.toolbar-scroll {
  display: flex;
  align-items: center;
  gap: 4px;
  flex: 1;
  min-width: 0;
  overflow-x: auto;
  scrollbar-width: none;
}
.toolbar-scroll::-webkit-scrollbar {
  display: none;
}

.btn {
  appearance: none;
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 26px;
  padding: 0 9px;
  border-radius: 999px;
  border: 1px solid var(--wa-ai-border);
  background: var(--wa-ai-bg-soft);
  color: var(--wa-ai-fg);
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  transition: background 120ms ease, border-color 120ms ease, color 120ms ease;
}
.btn:hover:not(:disabled) {
  background: var(--wa-ai-bg-hover);
  border-color: var(--wa-ai-accent);
}
.btn:disabled {
  opacity: 0.52;
  cursor: not-allowed;
}
.btn-primary {
  background: var(--wa-ai-accent);
  border-color: var(--wa-ai-accent);
  color: #ffffff;
  font-weight: 600;
}
.btn-primary:hover:not(:disabled) {
  background: var(--wa-ai-accent-hover);
  border-color: var(--wa-ai-accent-hover);
}
.btn-ghost {
  background: transparent;
  border-color: transparent;
  padding: 0 6px;
}
.btn-ghost:hover:not(:disabled) {
  background: var(--wa-ai-bg-hover);
  border-color: transparent;
}
.btn-undo {
  background: var(--wa-ai-accent-soft);
  border-color: rgba(0, 168, 132, 0.35);
  color: var(--wa-ai-accent);
  font-weight: 600;
}
.btn-danger {
  color: var(--wa-ai-danger);
  border-color: rgba(217, 48, 37, 0.35);
  background: transparent;
}
.btn-danger:hover:not(:disabled) {
  background: rgba(217, 48, 37, 0.1);
}
.btn-chip-active {
  background: var(--wa-ai-accent-soft);
  border-color: var(--wa-ai-accent);
  color: var(--wa-ai-accent);
  font-weight: 600;
}

.status-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  flex-shrink: 0;
  background: var(--wa-ai-accent);
}
.status-dot.working {
  animation: pulse 0.9s infinite alternate;
  background: #f59e0b;
}
.status-dot.warn {
  background: #f59e0b;
}
.status-dot.error {
  background: var(--wa-ai-danger);
}
.status-dot.paused {
  background: var(--wa-ai-muted);
}
@keyframes pulse {
  from { opacity: 0.35; transform: scale(0.9); }
  to { opacity: 1; transform: scale(1.18); }
}

.contact-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  height: 24px;
  padding: 0 8px;
  border-radius: 999px;
  border: 1px solid var(--wa-ai-border);
  background: transparent;
  color: var(--wa-ai-muted);
  font-family: inherit;
  font-size: 11px;
  cursor: pointer;
  white-space: nowrap;
  max-width: 210px;
  flex-shrink: 0;
}
.contact-badge-name {
  max-width: 115px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.contact-badge-pair {
  font-weight: 600;
  color: var(--wa-ai-accent);
  flex-shrink: 0;
}
.contact-badge:hover {
  color: var(--wa-ai-fg);
  border-color: var(--wa-ai-accent);
  background: var(--wa-ai-accent-soft);
}

.toast {
  position: fixed;
  z-index: 2147483020;
  pointer-events: auto;
  padding: 7px 12px;
  border-radius: 8px;
  background: var(--wa-ai-bg);
  border: 1px solid var(--wa-ai-border);
  box-shadow: var(--wa-ai-shadow);
  color: var(--wa-ai-fg);
  font-size: 12px;
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: 440px;
}
.toast.error {
  border-color: var(--wa-ai-danger);
  color: var(--wa-ai-danger);
}

.popover {
  position: fixed;
  z-index: 2147483010;
  pointer-events: auto;
  width: 460px;
  max-width: calc(100vw - 24px);
  max-height: min(74vh, 620px);
  overflow-y: auto;
  background: var(--wa-ai-bg);
  border: 1px solid var(--wa-ai-border);
  border-radius: 12px;
  box-shadow: var(--wa-ai-shadow);
  color: var(--wa-ai-fg);
  padding: 12px;
}
.popover-sm {
  width: 340px;
}

.popover-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
  padding-bottom: 8px;
  border-bottom: 1px solid var(--wa-ai-border);
}
.popover-title {
  font-size: 13.5px;
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 6px;
}

.tabs {
  display: flex;
  gap: 4px;
  background: var(--wa-ai-bg-soft);
  padding: 3px;
  border-radius: 8px;
  margin-bottom: 10px;
}
.tab {
  flex: 1;
  appearance: none;
  border: none;
  background: transparent;
  color: var(--wa-ai-muted);
  font-family: inherit;
  font-size: 12px;
  font-weight: 500;
  padding: 6px 8px;
  border-radius: 6px;
  cursor: pointer;
  white-space: nowrap;
}
.tab.active {
  background: var(--wa-ai-bg);
  color: var(--wa-ai-fg);
  font-weight: 600;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.12);
}

.chip-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-bottom: 10px;
}

.field {
  margin-bottom: 9px;
}
.field-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin-bottom: 9px;
}
.label {
  display: block;
  font-size: 11px;
  font-weight: 600;
  color: var(--wa-ai-muted);
  margin-bottom: 3px;
}
.input,
.select,
.textarea {
  width: 100%;
  padding: 6px 9px;
  border-radius: 7px;
  border: 1px solid var(--wa-ai-border);
  background: var(--wa-ai-bg-soft);
  color: var(--wa-ai-fg);
  font-family: inherit;
  font-size: 12.5px;
  outline: none;
  transition: border-color 120ms ease;
}
.input:focus,
.select:focus,
.textarea:focus {
  border-color: var(--wa-ai-accent);
}
.textarea {
  resize: vertical;
  min-height: 68px;
  line-height: 1.42;
}

.preview-box {
  border: 1px solid var(--wa-ai-accent);
  background: var(--wa-ai-accent-soft);
  border-radius: 9px;
  padding: 8px;
  margin-top: 8px;
}
.preview-meta {
  font-size: 11px;
  color: var(--wa-ai-muted);
  margin-bottom: 5px;
  display: flex;
  justify-content: space-between;
}
.note {
  font-size: 11px;
  color: var(--wa-ai-muted);
  margin-top: 6px;
}
.error-banner {
  padding: 7px 10px;
  border-radius: 7px;
  background: rgba(217, 48, 37, 0.1);
  border: 1px solid rgba(217, 48, 37, 0.35);
  color: var(--wa-ai-danger);
  font-size: 12px;
  margin-top: 6px;
}
.success-banner {
  padding: 7px 10px;
  border-radius: 7px;
  background: var(--wa-ai-accent-soft);
  border: 1px solid rgba(0, 168, 132, 0.35);
  color: var(--wa-ai-accent);
  font-size: 12px;
  margin-top: 6px;
}

.footer-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 6px;
  margin-top: 10px;
}

/* Modal overlay (Settings) */
.modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 2147483015;
  pointer-events: auto;
  background: rgba(11, 20, 26, 0.52);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}
.modal {
  width: 620px;
  max-width: 100%;
  max-height: 88vh;
  display: flex;
  flex-direction: column;
  background: var(--wa-ai-bg);
  border: 1px solid var(--wa-ai-border);
  border-radius: 14px;
  box-shadow: var(--wa-ai-shadow);
  overflow: hidden;
}
.modal-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 18px;
  border-bottom: 1px solid var(--wa-ai-border);
}
.modal-body {
  padding: 14px 18px;
  overflow-y: auto;
  flex: 1;
}
.modal-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 11px 18px;
  border-top: 1px solid var(--wa-ai-border);
  background: var(--wa-ai-bg-soft);
}

.toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 0;
  border-bottom: 1px solid var(--wa-ai-border);
  gap: 12px;
}
.toggle-row:last-child {
  border-bottom: none;
}
.toggle-desc {
  font-size: 11px;
  color: var(--wa-ai-muted);
}

.contact-list-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid var(--wa-ai-border);
  background: var(--wa-ai-bg-soft);
  margin-bottom: 6px;
}

.spinner {
  width: 12px;
  height: 12px;
  border: 2px solid rgba(255, 255, 255, 0.35);
  border-top-color: currentColor;
  border-radius: 50%;
  animation: spin 0.7s linear infinite;
}
@keyframes spin {
  to { transform: rotate(360deg); }
}

.kbd {
  display: inline-block;
  padding: 2px 6px;
  border-radius: 5px;
  border: 1px solid var(--wa-ai-border);
  background: var(--wa-ai-bg-soft);
  font-family: ui-monospace, Consolas, monospace;
  font-size: 11px;
}
`;
