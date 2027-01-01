import type {
  ApiKeyStatus,
  AppSettings,
  BootstrapData,
  CacheStats,
  ConnectionTestResult,
  ContactPreference,
  RewriteAction,
  RewriteResult,
  TranslationResult,
  UpdateCheckResult,
} from './types';

interface RpcResponse {
  id: string;
  ok: boolean;
  result?: unknown;
  error?: string;
}

interface PendingCall {
  resolve: (value: unknown) => void;
  reject: (err: Error) => void;
  timer: number;
}

declare global {
  interface Window {
    __waAiBridge?: (payload: string) => void;
    __waAiReceiveResponse?: (resp: RpcResponse) => void;
    __waAiUnmount?: () => void;
    __waAiSetPaused?: (paused: boolean) => void;
  }
}

const pending = new Map<string, PendingCall>();
let seq = 1;

// Register response callback invoked by Rust over CDP Runtime.evaluate
window.__waAiReceiveResponse = (resp: RpcResponse) => {
  const entry = pending.get(resp.id);
  if (!entry) return;
  window.clearTimeout(entry.timer);
  pending.delete(resp.id);
  if (resp.ok) {
    entry.resolve(resp.result);
  } else {
    entry.reject(new Error(resp.error || 'Unknown assistant backend error.'));
  }
};

export function isBridgeAvailable(): boolean {
  return typeof window.__waAiBridge === 'function';
}

export function callRpc<T>(method: string, params: Record<string, unknown> = {}, timeoutMs = 35000): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    if (typeof window.__waAiBridge !== 'function') {
      reject(new Error('Assistant desktop bridge is not connected.'));
      return;
    }

    const id = `rpc_${Date.now()}_${seq++}`;
    const timer = window.setTimeout(() => {
      pending.delete(id);
      reject(new Error(`Assistant request timed out (${method}).`));
    }, timeoutMs);

    pending.set(id, {
      resolve: resolve as (v: unknown) => void,
      reject,
      timer,
    });

    try {
      window.__waAiBridge(JSON.stringify({ id, method, params }));
    } catch (err) {
      window.clearTimeout(timer);
      pending.delete(id);
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });
}

export const rpc = {
  bootstrap: () => callRpc<BootstrapData>('bootstrap'),
  getSettings: () => callRpc<AppSettings>('getSettings'),
  saveSettings: (settings: AppSettings) => callRpc<AppSettings>('saveSettings', settings as unknown as Record<string, unknown>),
  getApiKeyStatus: () => callRpc<ApiKeyStatus>('getApiKeyStatus'),
  setApiKey: (apiKey: string) => callRpc<ApiKeyStatus>('setApiKey', { apiKey }),
  deleteApiKey: () => callRpc<ApiKeyStatus>('deleteApiKey'),
  testConnection: (model?: string) => callRpc<ConnectionTestResult>('testConnection', { model }, 20000),
  listContacts: () => callRpc<ContactPreference[]>('listContacts'),
  upsertContact: (pref: ContactPreference) =>
    callRpc<ContactPreference>('upsertContact', pref as unknown as Record<string, unknown>),
  deleteContact: (contactKey: string) => callRpc<{ deleted: boolean }>('deleteContact', { contactKey }),
  clearCache: () => callRpc<{ deleted: number; cache: CacheStats }>('clearCache'),
  cacheStats: () => callRpc<CacheStats>('cacheStats'),
  translateMessage: (text: string, sourceLang: string, targetLang: string, forceRefresh = false) =>
    callRpc<TranslationResult>('translateMessage', { text, sourceLang, targetLang, forceRefresh }),
  rewriteMessage: (
    text: string,
    action: RewriteAction,
    tone?: string,
    intensity = 'balanced',
    customInstructions?: string,
  ) =>
    callRpc<RewriteResult>('rewriteMessage', {
      text,
      action,
      tone,
      intensity,
      customInstructions,
    }),
  translateAndRewrite: (
    text: string,
    sourceLang: string,
    targetLang: string,
    tone: string,
    intensity: string,
    customInstructions?: string,
  ) =>
    callRpc<RewriteResult>('translateAndRewrite', {
      text,
      sourceLang,
      targetLang,
      tone,
      intensity,
      customInstructions,
    }),
  setGitHubToken: (token: string) => callRpc<ApiKeyStatus>('setGitHubToken', { token }),
  deleteGitHubToken: () => callRpc<ApiKeyStatus>('deleteGitHubToken'),
  checkUpdate: (repo?: string) => callRpc<UpdateCheckResult>('checkUpdate', { repo }, 20000),
  applyUpdate: (repo?: string) =>
    callRpc<{ updatingTo: string; restarting: boolean }>('applyUpdate', { repo }, 90000),
  reportHealth: (summary: string) => callRpc<{ ok: boolean }>('reportHealth', { summary }, 5000).catch(() => ({ ok: false })),
};
