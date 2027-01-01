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

function isVisible(el: HTMLElement | null): el is HTMLElement {
  if (!el || !el.isConnected) return false;
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0;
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

/**
 * Returns the Lexical/contenteditable message input element inside the active chat.
 * Uses multi-tier semantic + geometry fallback so WhatsApp Web updates do not hide the toolbar.
 */
export function getComposerInput(): HTMLElement | null {
  const orderedSelectors = [
    '#main footer div[contenteditable="true"][data-lexical-editor="true"]',
    '#main footer div[contenteditable="true"][data-tab]',
    '#main footer div[contenteditable="true"][role="textbox"]',
    '#main footer div[contenteditable="true"]',
    'div[data-testid="conversation-compose-box-input"]',
    'footer div[contenteditable="true"][data-lexical-editor="true"]',
    'footer div[contenteditable="true"][role="textbox"]',
    'footer div[contenteditable="true"]',
    'div[contenteditable="true"][data-lexical-editor="true"][aria-label*="message" i]',
    'div[contenteditable="true"][data-lexical-editor="true"][aria-placeholder*="message" i]',
    'div[contenteditable="true"][aria-label*="Type a message" i]',
    'div[contenteditable="true"][aria-placeholder*="Type a message" i]',
  ];

  for (const sel of orderedSelectors) {
    const candidates = Array.from(document.querySelectorAll<HTMLElement>(sel));
    for (const el of candidates) {
      if (el.closest('#wa-ai-root')) continue;
      if (isVisible(el)) return el;
    }
  }

  // Geometry fallback: bottom-right visible contenteditable textbox (excludes chat search box at top-left)
  const vh = window.innerHeight || 800;
  const vw = window.innerWidth || 1200;
  const allEditables = Array.from(
    document.querySelectorAll<HTMLElement>('div[contenteditable="true"][role="textbox"], div[contenteditable="true"][data-lexical-editor="true"]'),
  );
  let best: HTMLElement | null = null;
  let bestBottom = -1;
  for (const el of allEditables) {
    if (el.closest('#wa-ai-root')) continue;
    const r = el.getBoundingClientRect();
    const isBottomArea = r.bottom > vh * 0.68 && r.top > vh * 0.45;
    const isWideEnough = r.width >= Math.min(180, vw * 0.25) && r.height >= 18;
    const notSearchBar = r.top > 180;
    if (isBottomArea && isWideEnough && notSearchBar && r.bottom > bestBottom) {
      best = el;
      bestBottom = r.bottom;
    }
  }
  return best;
}

/**
 * Returns WhatsApp's message composer footer container (or nearest wide bar around the input).
 */
export function getComposerFooter(): HTMLElement | null {
  const mainFooter = document.querySelector<HTMLElement>('#main footer');
  if (isVisible(mainFooter)) {
    const r = mainFooter.getBoundingClientRect();
    if (r.width > 160 && r.height >= 24) return mainFooter;
  }

  const input = getComposerInput();
  if (!input) return null;

  const nearestFooter = input.closest<HTMLElement>('footer');
  if (isVisible(nearestFooter)) return nearestFooter;

  // Walk up to find the full-width bottom composer bar (between 300px wide and 40–180px tall)
  let node: HTMLElement | null = input.parentElement;
  let candidate: HTMLElement | null = null;
  for (let i = 0; i < 8 && node && node !== document.body; i++) {
    const r = node.getBoundingClientRect();
    if (r.width >= 300 && r.height >= 40 && r.height <= 190 && r.bottom >= window.innerHeight - 24) {
      candidate = node;
    }
    if (r.height > 200) break;
    node = node.parentElement;
  }
  return candidate ?? input.parentElement;
}

/** Returns the main active conversation pane element (`#main` or inferred right-side chat pane). */
export function getMainPane(): HTMLElement | null {
  const main = document.querySelector<HTMLElement>('#main');
  if (isVisible(main)) return main;

  const footer = getComposerFooter();
  if (!footer) return null;

  // Walk up from footer to find the conversation pane (tall container containing messages + composer)
  let node: HTMLElement | null = footer.parentElement;
  for (let i = 0; i < 6 && node && node !== document.body; i++) {
    const r = node.getBoundingClientRect();
    if (r.height > window.innerHeight * 0.6 && r.width >= footer.getBoundingClientRect().width - 40) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
}

/** Extracts plain multiline text from WhatsApp's Lexical contenteditable composer. */
export function readComposerText(): string {
  const input = getComposerInput();
  if (!input) return '';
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

  const sel = window.getSelection();
  if (sel) {
    const range = document.createRange();
    range.selectNodeContents(input);
    sel.removeAllRanges();
    sel.addRange(range);
  }

  try {
    document.execCommand('delete', false);
  } catch {
    // continue to insert
  }

  const lines = newText.replace(/\r\n/g, '\n').split('\n');
  let ok = false;
  try {
    for (let i = 0; i < lines.length; i++) {
      if (lines[i].length > 0) {
        document.execCommand('insertText', false, lines[i]);
      }
      if (i < lines.length - 1) {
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
      input.textContent = newText;
      input.dispatchEvent(new InputEvent('input', { bubbles: true, data: newText, inputType: 'insertText' }));
    }
  }

  return readComposerText().length > 0 || newText.trim().length === 0;
}

/** Detects currently open chat name and whether it appears to be a group chat. */
export function getActiveChatInfo(): ActiveChatInfo | null {
  const main = getMainPane();
  const footerRect = getComposerFooter()?.getBoundingClientRect();

  let header: HTMLElement | null = main?.querySelector<HTMLElement>('header') ?? null;
  if (!header && footerRect) {
    // Fallback: pick visible <header> aligned horizontally with the composer pane
    const headers = Array.from(document.querySelectorAll<HTMLElement>('header'));
    header =
      headers.find((h) => {
        const r = h.getBoundingClientRect();
        return r.width > 200 && r.top < 120 && r.left >= footerRect.left - 30;
      }) ?? null;
  }
  if (!header) return null;

  const titleEl =
    header.querySelector<HTMLElement>('span[dir="auto"][title]') ??
    header.querySelector<HTMLElement>('div[role="button"] span[dir="auto"]') ??
    header.querySelector<HTMLElement>('span[dir="auto"]');

  const name = (titleEl?.getAttribute('title') ?? titleEl?.textContent ?? '').trim();
  if (!name) return null;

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

  if (!isGroup && main) {
    const prePlainEls = main.querySelectorAll<HTMLElement>('div.message-in [data-pre-plain-text], [data-pre-plain-text]');
    const senders = new Set<string>();
    for (let i = 0; i < Math.min(prePlainEls.length, 20); i++) {
      const el = prePlainEls[i];
      if (el.closest('.message-out') || el.closest('[data-id^="true_"]')) continue;
      const attr = el.getAttribute('data-pre-plain-text') ?? '';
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

  if (/^\d{1,2}:\d{2}(\s*[ap]m)?$/i.test(text)) return false;

  const stripped = text
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/www\.\S+/gi, '')
    .replace(/[\d\s.,!?;:'"()[\]{}\-–—_/+*=<>@#$%^&|\\~`€£¥₹$]+/g, '')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .trim();

  return /[\p{L}]{2,}/u.test(stripped);
}

function extractBubbleText(bubble: HTMLElement): { text: string; anchorEl: HTMLElement } | null {
  const copyables = Array.from(bubble.querySelectorAll<HTMLElement>('.copyable-text'));
  let targetCopyable: HTMLElement | null = null;
  for (let i = copyables.length - 1; i >= 0; i--) {
    const c = copyables[i];
    if (c.closest('[data-wa-ai-translation="true"]')) continue;
    if (
      c.closest('[aria-label*="Quoted message"]') ||
      c.closest('div[role="button"] [data-testid="quoted-message"]')
    ) {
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
    textEl = bubble.querySelector<HTMLElement>('span.selectable-text, span[dir="ltr"], span[dir="auto"]');
  }

  if (!textEl || textEl.closest('[data-wa-ai-translation="true"]')) return null;

  const clone = textEl.cloneNode(true) as HTMLElement;
  clone.querySelectorAll('[data-wa-ai-translation="true"]').forEach((n) => n.remove());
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

  let nodes = Array.from(
    main.querySelectorAll<HTMLElement>('div.message-in, [data-id^="false_"]'),
  );

  // Fallback for newer WhatsApp builds that drop `.message-in` / `data-id` prefix:
  if (nodes.length === 0) {
    nodes = Array.from(main.querySelectorAll<HTMLElement>('[data-pre-plain-text]')).filter(
      (el) => !el.closest('.message-out') && !el.closest('[data-id^="true_"]'),
    );
  }

  const seenEls = new Set<HTMLElement>();
  const results: IncomingMessageNode[] = [];

  for (const el of nodes) {
    const bubble = el.closest<HTMLElement>('[data-id]') ?? el.closest<HTMLElement>('[role="row"]') ?? el;
    if (seenEls.has(bubble)) continue;
    seenEls.add(bubble);

    if (bubble.classList.contains('message-out')) continue;
    const dataId = bubble.getAttribute('data-id') ?? '';
    if (dataId.startsWith('true_')) continue;

    if (bubble.querySelector('[data-testid="msg-notification-container"]')) continue;

    const extracted = extractBubbleText(bubble);
    if (!extracted) continue;

    const prePlain =
      bubble.querySelector('[data-pre-plain-text]')?.getAttribute('data-pre-plain-text') ?? '';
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
  const rawMain = Boolean(document.querySelector('#main'));
  const rawFooter = Boolean(document.querySelector('#main footer'));
  const input = getComposerInput();
  const footer = getComposerFooter();
  const main = getMainPane();
  const msgIn = document.querySelectorAll('div.message-in, [data-id^="false_"]').length;
  const msgOut = document.querySelectorAll('div.message-out, [data-id^="true_"]').length;
  const editables = document.querySelectorAll('[contenteditable="true"]').length;
  const rows = document.querySelectorAll('[role="row"]').length;
  return `rawMain=${rawMain} rawFooter=${rawFooter} inferredMain=${Boolean(main)} footer=${Boolean(footer)} composer=${Boolean(input)} editables=${editables} msgIn=${msgIn} msgOut=${msgOut} rows=${rows} dark=${detectDarkMode()}`;
}
