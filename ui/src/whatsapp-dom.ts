import type { ActiveChatInfo } from './types';

export interface IncomingMessageNode {
  id: string;
  containerEl: HTMLElement;
  anchorEl: HTMLElement;
  text: string;
  textHash: string;
}

export function simpleHash(input: string): string {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h.toString(16);
}

export function normalizeContactKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ');
}

/** Detects whether WhatsApp Web is currently rendered in dark mode. */
export function detectDarkMode(): boolean {
  if (document.body.classList.contains('dark')) return true;
  if (document.documentElement.getAttribute('data-theme') === 'dark') return true;
  const bg = window.getComputedStyle(document.body).backgroundColor;
  const match = bg.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (match) {
    const r = Number(match[1]);
    const g = Number(match[2]);
    const b = Number(match[3]);
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    return lum < 128;
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
}

/** Returns the main active conversation pane element (`#main`). */
export function getMainPane(): HTMLElement | null {
  return document.querySelector<HTMLElement>('#main');
}

/** Returns WhatsApp's message composer footer (`#main footer`). */
export function getComposerFooter(): HTMLElement | null {
  return document.querySelector<HTMLElement>('#main footer');
}

/** Returns the Lexical/contenteditable message input element inside the active chat footer. */
export function getComposerInput(): HTMLElement | null {
  const footer = getComposerFooter();
  if (!footer) return null;
  const selectors = [
    'div[contenteditable="true"][data-tab]',
    'div[contenteditable="true"][role="textbox"]',
    'div[contenteditable="true"]',
  ];
  for (const sel of selectors) {
    const el = footer.querySelector<HTMLElement>(sel);
    if (el) return el;
  }
  return null;
}

/** Extracts plain multiline text from WhatsApp's Lexical contenteditable composer. */
export function readComposerText(): string {
  const input = getComposerInput();
  if (!input) return '';
  // Preserve paragraph breaks used by Lexical (<p> per line)
  const paragraphs = input.querySelectorAll('p');
  if (paragraphs.length > 0) {
    return Array.from(paragraphs)
      .map((p) => (p.textContent ?? '').replace(/\u200B/g, ''))
      .join('\n')
      .trim();
  }
  return (input.innerText ?? input.textContent ?? '').replace(/\u200B/g, '').trim();
}

/**
 * Safely replaces the current WhatsApp composer draft WITHOUT ever sending it.
 * Preserves multiline text and works reliably with WhatsApp Web's Lexical editor.
 */
export function replaceComposerText(newText: string): boolean {
  const input = getComposerInput();
  if (!input) return false;

  input.focus();

  // Select all current text inside the composer
  const sel = window.getSelection();
  if (sel) {
    const range = document.createRange();
    range.selectNodeContents(input);
    sel.removeAllRanges();
    sel.addRange(range);
  }

  // Delete existing content via execCommand (Lexical listens to beforeinput/input events)
  try {
    document.execCommand('delete', false);
  } catch {
    // continue to insert
  }

  // Insert lines using insertText + insertParagraph/insertLineBreak (never dispatches Enter keydown!)
  const lines = newText.replace(/\r\n/g, '\n').split('\n');
  let ok = false;
  try {
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].length > 0) {
        document.execCommand('insertText', false, lines[i]);
      }
      if (i < lines.length - 1) {
        // Shift+Enter equivalent in rich editors without triggering form send
        const br = document.execCommand('insertLineBreak', false);
        if (!br) {
          document.execCommand('insertText', false, '\n');
        }
      }
    }
    ok = true;
  } catch {
    ok = false;
  }

  // Verify text took effect; if Lexical ignored execCommand, try synthetic paste DataTransfer
  const after = readComposerText();
  const expectedNorm = newText.replace(/\r\n/g, '\n').trim();
  if (!ok || (expectedNorm.length > 0 && after.length === 0)) {
    try {
      const dt = new DataTransfer();
      dt.setData('text/plain', newText);
      const pasteEvent = new ClipboardEvent('paste', {
        bubbles: true,
        cancelable: true,
        clipboardData: dt,
      });
      input.dispatchEvent(pasteEvent);
    } catch {
      // Last-resort dispatch
      input.textContent = newText;
      input.dispatchEvent(new InputEvent('input', { bubbles: true, data: newText, inputType: 'insertText' }));
    }
  }

  return readComposerText().length > 0 || newText.trim().length === 0;
}

/** Detects currently open chat name and whether it appears to be a group chat. */
export function getActiveChatInfo(): ActiveChatInfo | null {
  const main = getMainPane();
  if (!main) return null;
  const header = main.querySelector<HTMLElement>('header');
  if (!header) return null;

  // Title usually lives in the first dir="auto" span inside the header text container
  const titleEl =
    header.querySelector<HTMLElement>('span[dir="auto"][title]') ??
    header.querySelector<HTMLElement>('div[role="button"] span[dir="auto"]') ??
    header.querySelector<HTMLElement>('span[dir="auto"]');

  const name = (titleEl?.getAttribute('title') ?? titleEl?.textContent ?? '').trim();
  if (!name) return null;

  // Group heuristic:
  // 1. Header subtitle lists multiple members (comma-separated, "You", "members", etc.)
  // 2. Or incoming messages display sender name labels (`data-pre-plain-text` with distinct senders)
  let isGroup = false;
  const headerText = (header.innerText ?? '').toLowerCase();
  if (
    headerText.includes(', you') ||
    headerText.includes('you, ') ||
    headerText.includes('click here for group info') ||
    headerText.includes('group info')
  ) {
    isGroup = true;
  }

  if (!isGroup) {
    const prePlainEls = main.querySelectorAll<HTMLElement>('div.message-in [data-pre-plain-text]');
    const senders = new Set<string>();
    for (let i = 0; i < Math.min(prePlainEls.length, 15); i++) {
      const attr = prePlainEls[i].getAttribute('data-pre-plain-text') ?? '';
      const m = attr.match(/\]\s*(.+?):\s*$/);
      if (m && m[1]) senders.add(m[1].trim());
      if (senders.size >= 2) {
        isGroup = true;
        break;
      }
    }
  }

  return {
    name,
    contactKey: normalizeContactKey(name),
    isGroup,
  };
}

const SKIP_EXACT = new Set([
  'this message was deleted',
  'you deleted this message',
  'waiting for this message. this may take a while.',
  'missed voice call',
  'missed video call',
  'voice call',
  'video call',
]);

/** Checks if text contains meaningful translatable words (skips pure emoji/numbers/URLs/timestamps). */
export function isTranslatableText(raw: string): boolean {
  const text = raw.trim();
  if (!text || text.length < 2) return false;
  const lower = text.toLowerCase();
  if (SKIP_EXACT.has(lower)) return false;

  // Skip bare timestamps like "10:42 AM", "9:05 pm", "23:15"
  if (/^\d{1,2}:\d{2}(\s*[ap]m)?$/i.test(text)) return false;

  // Strip URLs, numbers, whitespace, punctuation, and symbols/emojis
  const stripped = text
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/www\.\S+/gi, '')
    .replace(/[\d\s.,!?;:'"()[\]{}\-–—_/+*=<>@#$%^&|\\~`€£¥₹$]+/g, '')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .trim();

  // Need at least 2 letter characters in any Unicode script (Latin, Tamil, Sinhala, Arabic, etc.)
  return /[\p{L}]{2,}/u.test(stripped);
}

/**
 * Extracts message text from a bubble while excluding timestamps, "Edited" tags,
 * quoted replies, sender names, and our own injected translation element.
 */
function extractBubbleText(bubble: HTMLElement): { text: string; anchorEl: HTMLElement } | null {
  // Primary: `.copyable-text` excluding quoted message blocks
  const copyables = Array.from(bubble.querySelectorAll<HTMLElement>('.copyable-text'));
  let targetCopyable: HTMLElement | null = null;
  for (let i = copyables.length - 1; i >= 0; i--) {
    const c = copyables[i];
    if (c.closest('[data-wa-ai-translation="true"]')) continue;
    // Skip quoted reply preview inside a bubble
    if (c.closest('[aria-label*="Quoted message"]') || c.closest('div[role="button"] [data-testid="quoted-message"]')) {
      continue;
    }
    targetCopyable = c;
    break;
  }

  let textEl: HTMLElement | null = null;
  if (targetCopyable) {
    textEl =
      targetCopyable.querySelector<HTMLElement>('span[dir="ltr"], span[dir="auto"], span.selectable-text') ??
      targetCopyable;
  } else {
    textEl = bubble.querySelector<HTMLElement>('span.selectable-text');
  }

  if (!textEl || textEl.closest('[data-wa-ai-translation="true"]')) return null;

  // Clone and strip any injected child or timestamp/aria metadata
  const clone = textEl.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('[data-wa-ai-translation="true"]').forEach((n) => n.remove());
  // Preserve emojis rendered as <img alt="...">
  clone.querySelectorAll('img[alt]').forEach((img) => {
    const alt = img.getAttribute('alt') ?? '';
    img.replaceWith(document.createTextNode(alt));
  });

  const text = (clone.textContent ?? '').replace(/\u200B/g, '').trim();
  if (!isTranslatableText(text)) return null;

  const anchorEl = (targetCopyable ?? textEl.parentElement ?? bubble) as HTMLElement;
  return { text, anchorEl };
}

/** Scans the active chat pane for incoming message bubbles. */
export function scanIncomingMessages(): IncomingMessageNode[] {
  const main = getMainPane();
  if (!main) return [];

  // Multi-selector strategy for resilience against WhatsApp Web updates
  const nodes = Array.from(
    main.querySelectorAll<HTMLElement>('div.message-in, [data-id^="false_"]'),
  );

  // Deduplicate if a bubble matches both selectors
  const seenEls = new Set<HTMLElement>();
  const results: IncomingMessageNode[] = [];

  for (const el of nodes) {
    const bubble = el.closest<HTMLElement>('[data-id]') ?? el;
    if (seenEls.has(bubble)) continue;
    seenEls.add(bubble);

    // Ensure it is an incoming message (skip outgoing!)
    if (bubble.classList.contains('message-out')) continue;
    const dataId = bubble.getAttribute('data-id') ?? '';
    if (dataId.startsWith('true_')) continue;

    // Skip system/notification rows
    if (bubble.querySelector('[data-testid="msg-notification-container"]')) continue;

    const extracted = extractBubbleText(bubble);
    if (!extracted) continue;

    const prePlain = bubble.querySelector('[data-pre-plain-text]')?.getAttribute('data-pre-plain-text') ?? '';
    const id = dataId || `msg_${simpleHash(prePlain + '|' + extracted.text.slice(0, 64))}`;
    const textHash = simpleHash(extracted.text);

    results.push({
      id,
      containerEl: bubble,
      anchorEl: extracted.anchorEl,
      text: extracted.text,
      textHash,
    });
  }

  return results;
}

export function collectDomHealthSummary(): string {
  const main = getMainPane();
  const footer = getComposerFooter();
  const input = getComposerInput();
  const incomingCount = main ? main.querySelectorAll('div.message-in, [data-id^="false_"]').length : 0;
  return `main=${Boolean(main)} footer=${Boolean(footer)} composer=${Boolean(input)} incomingVisible=${incomingCount} dark=${detectDarkMode()}`;
}
