import { rpc } from './bridge';
import { t, type UiLang } from './i18n';
import type { TranslationResult } from './types';
import { detectDarkMode, type IncomingMessageNode } from './whatsapp-dom';

interface MessageRecord {
  id: string;
  textHash: string;
  targetLang: string;
  status: 'loading' | 'done' | 'skipped' | 'error';
  result?: TranslationResult;
  error?: string;
  hidden: boolean;
  wrapEl: HTMLElement | null;
}

/**
 * Manages lightweight inline translation cards placed directly underneath
 * incoming WhatsApp messages (preserving original sender messages untouched).
 * Avoids creating dozens of separate React roots inside virtualized chat lists.
 */
export class InlineTranslationManager {
  private records = new Map<string, MessageRecord>();
  private queue: Array<{ msg: IncomingMessageNode; targetLang: string; force: boolean }> = [];
  private activeCount = 0;
  private readonly maxConcurrent = 3;
  private uiLang: UiLang = 'en';
  private showByDefault = true;
  private dark = false;
  private onErrorCallback?: (msg: string) => void;

  setConfig(uiLang: UiLang, showByDefault: boolean, dark: boolean, onError?: (msg: string) => void) {
    const darkChanged = this.dark !== dark;
    const showChanged = this.showByDefault !== showByDefault;
    this.uiLang = uiLang;
    this.showByDefault = showByDefault;
    this.dark = dark;
    this.onErrorCallback = onError;

    if (darkChanged) {
      document.querySelectorAll<HTMLElement>('[data-wa-ai-translation="true"]').forEach((el) => {
        el.setAttribute('data-wa-ai-dark', dark ? 'true' : 'false');
      });
    }
    if (showChanged) {
      for (const rec of this.records.values()) {
        if (rec.status === 'done') {
          rec.hidden = !showByDefault;
          if (rec.wrapEl && rec.wrapEl.isConnected) {
            this.renderCard(rec, rec.wrapEl);
          }
        }
      }
    }
  }

  /**
   * Processes visible incoming messages:
   * - If autoTranslate is true: queues new or edited messages automatically.
   * - If autoTranslate is false: inserts a tiny unobtrusive "Translate" pill for manual translation.
   */
  syncMessages(messages: IncomingMessageNode[], targetLang: string, autoTranslate: boolean) {
    this.dark = detectDarkMode();

    for (const msg of messages) {
      const existing = this.records.get(msg.id);

      // Detect edited incoming message (same message ID, different text hash!)
      const isEdited = Boolean(existing && existing.textHash !== msg.textHash);
      const targetChanged = Boolean(existing && existing.targetLang !== targetLang && existing.status === 'done');

      if (existing && !isEdited && !targetChanged) {
        // Ensure card is still attached if WhatsApp virtual scrolling re-rendered the bubble
        const currentWrap = msg.anchorEl.querySelector<HTMLElement>('[data-wa-ai-translation="true"]');
        if (!currentWrap && existing.status !== 'skipped') {
          const wrap = this.createWrap(msg.id);
          msg.anchorEl.appendChild(wrap);
          existing.wrapEl = wrap;
          this.renderCard(existing, wrap, msg, targetLang);
        }
        continue;
      }

      if (autoTranslate) {
        this.requestTranslation(msg, targetLang, isEdited);
      } else {
        // Insert unobtrusive manual "Translate" button so user can translate individual messages
        const alreadyManual = msg.anchorEl.querySelector<HTMLElement>('[data-wa-ai-manual="true"]');
        if (!alreadyManual && !existing) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'wa-ai-manual-btn';
          btn.setAttribute('data-wa-ai-manual', 'true');
          btn.setAttribute('data-wa-ai-translation', 'true');
          btn.textContent = `文A ${t(this.uiLang, 'translate')}`;
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            btn.remove();
            this.requestTranslation(msg, targetLang, true);
          });
          msg.anchorEl.appendChild(btn);
        }
      }
    }
  }

  requestTranslation(msg: IncomingMessageNode, targetLang: string, force = false) {
    // Remove manual trigger button if present
    msg.anchorEl.querySelectorAll('[data-wa-ai-manual="true"]').forEach((n) => n.remove());

    let wrap = msg.anchorEl.querySelector<HTMLElement>('[data-wa-ai-translation="true"]');
    if (!wrap) {
      wrap = this.createWrap(msg.id);
      msg.anchorEl.appendChild(wrap);
    }

    const rec: MessageRecord = {
      id: msg.id,
      textHash: msg.textHash,
      targetLang,
      status: 'loading',
      hidden: !this.showByDefault,
      wrapEl: wrap,
    };
    this.records.set(msg.id, rec);
    this.renderCard(rec, wrap, msg, targetLang);

    // Avoid duplicate queued work for same message ID + hash
    this.queue = this.queue.filter((q) => !(q.msg.id === msg.id && q.msg.textHash === msg.textHash));
    this.queue.push({ msg, targetLang, force });
    this.pumpQueue();
  }

  private pumpQueue() {
    while (this.activeCount < this.maxConcurrent && this.queue.length > 0) {
      const job = this.queue.shift()!;
      this.activeCount++;
      this.runJob(job.msg, job.targetLang, job.force).finally(() => {
        this.activeCount--;
        this.pumpQueue();
      });
    }
  }

  private async runJob(msg: IncomingMessageNode, targetLang: string, force: boolean) {
    const rec = this.records.get(msg.id);
    if (!rec || rec.textHash !== msg.textHash) return;

    try {
      const res = await rpc.translateMessage(msg.text, 'auto', targetLang, force);
      // Verify message wasn't edited again while request was in flight
      const latest = this.records.get(msg.id);
      if (!latest || latest.textHash !== msg.textHash) return;

      if (res.skippedSameLanguage) {
        latest.status = 'skipped';
        latest.result = res;
        if (latest.wrapEl && latest.wrapEl.isConnected) {
          latest.wrapEl.remove();
        }
        return;
      }

      latest.status = 'done';
      latest.result = res;
      if (latest.wrapEl && latest.wrapEl.isConnected) {
        this.renderCard(latest, latest.wrapEl, msg, targetLang);
      }
    } catch (err) {
      const latest = this.records.get(msg.id);
      if (!latest || latest.textHash !== msg.textHash) return;
      const errMsg = err instanceof Error ? err.message : String(err);
      latest.status = 'error';
      latest.error = errMsg;
      if (latest.wrapEl && latest.wrapEl.isConnected) {
        this.renderCard(latest, latest.wrapEl, msg, targetLang);
      }
      this.onErrorCallback?.(errMsg);
    }
  }

  private createWrap(msgId: string): HTMLElement {
    const el = document.createElement('div');
    el.className = 'wa-ai-inline-wrap';
    el.setAttribute('data-wa-ai-translation', 'true');
    el.setAttribute('data-wa-ai-msg-id', msgId);
    el.setAttribute('data-wa-ai-dark', this.dark ? 'true' : 'false');
    el.addEventListener('click', (e) => e.stopPropagation());
    return el;
  }

  private renderCard(
    rec: MessageRecord,
    wrap: HTMLElement,
    msg?: IncomingMessageNode,
    targetLang?: string,
  ) {
    wrap.setAttribute('data-wa-ai-dark', this.dark ? 'true' : 'false');
    wrap.innerHTML = '';

    if (rec.status === 'loading') {
      const header = document.createElement('div');
      header.className = 'wa-ai-inline-header';
      const badge = document.createElement('span');
      badge.className = 'wa-ai-inline-badge';
      badge.textContent = t(this.uiLang, 'translating');
      header.appendChild(badge);
      wrap.appendChild(header);

      const shimmer = document.createElement('span');
      shimmer.className = 'wa-ai-inline-shimmer';
      wrap.appendChild(shimmer);
      return;
    }

    if (rec.status === 'error') {
      const errRow = document.createElement('div');
      errRow.className = 'wa-ai-inline-error';
      const span = document.createElement('span');
      span.textContent = rec.error ? rec.error.slice(0, 96) : 'Translation failed';
      errRow.appendChild(span);

      if (msg && targetLang) {
        const retryBtn = document.createElement('button');
        retryBtn.type = 'button';
        retryBtn.className = 'wa-ai-inline-btn';
        retryBtn.textContent = t(this.uiLang, 'retry');
        retryBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.requestTranslation(msg, targetLang, true);
        });
        errRow.appendChild(retryBtn);
      }
      wrap.appendChild(errRow);
      return;
    }

    if (rec.status === 'done' && rec.result) {
      const header = document.createElement('div');
      header.className = 'wa-ai-inline-header';

      const srcCode = (rec.result.detectedCode || '??').toUpperCase();
      const tgtShort = rec.result.targetLanguage.slice(0, 2).toUpperCase();
      const badge = document.createElement('span');
      badge.className = 'wa-ai-inline-badge';
      badge.textContent = `${srcCode} → ${rec.result.targetLanguage === 'Tamil' ? 'தமிழ்' : rec.result.targetLanguage === 'Sinhala' ? 'සිංහල' : tgtShort}`;
      header.appendChild(badge);

      const actions = document.createElement('div');
      actions.className = 'wa-ai-inline-actions';
      const compactLang: UiLang = this.uiLang === 'bi' ? 'en' : this.uiLang;

      if (!rec.hidden) {
        const copyBtn = document.createElement('button');
        copyBtn.type = 'button';
        copyBtn.className = 'wa-ai-inline-btn';
        copyBtn.textContent = t(compactLang, 'copy');
        copyBtn.title = t(this.uiLang, 'copy');
        copyBtn.addEventListener('click', async (e) => {
          e.stopPropagation();
          try {
            await navigator.clipboard.writeText(rec.result!.translatedText);
            copyBtn.textContent = t(compactLang, 'copied');
            window.setTimeout(() => {
              copyBtn.textContent = t(compactLang, 'copy');
            }, 1200);
          } catch {
            // Clipboard fallback ignored
          }
        });
        actions.appendChild(copyBtn);

        if (msg && targetLang) {
          const reBtn = document.createElement('button');
          reBtn.type = 'button';
          reBtn.className = 'wa-ai-inline-btn';
          reBtn.textContent = '↻';
          reBtn.title = t(this.uiLang, 'retranslate');
          reBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            this.requestTranslation(msg, targetLang, true);
          });
          actions.appendChild(reBtn);
        }
      }

      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = 'wa-ai-inline-btn';
      toggleBtn.textContent = rec.hidden ? t(compactLang, 'show') : t(compactLang, 'hide');
      toggleBtn.title = rec.hidden ? t(this.uiLang, 'show') : t(this.uiLang, 'hide');
      toggleBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        rec.hidden = !rec.hidden;
        this.renderCard(rec, wrap, msg, targetLang);
      });
      actions.appendChild(toggleBtn);

      header.appendChild(actions);
      wrap.appendChild(header);

      if (!rec.hidden) {
        const body = document.createElement('div');
        body.className = 'wa-ai-inline-text';
        body.textContent = rec.result.translatedText;
        wrap.appendChild(body);
      }
    }
  }

  clearAll() {
    this.queue = [];
    this.records.clear();
    document.querySelectorAll('[data-wa-ai-translation="true"]').forEach((el) => el.remove());
  }
}
