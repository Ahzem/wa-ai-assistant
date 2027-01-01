export interface ShortcutConfig {
  translateDraft: string;
  rewriteDraft: string;
  translateAndImprove: string;
}

export interface AppSettings {
  uiLanguage: 'en' | 'ta' | 'bi';
  primaryLanguage: string;
  secondaryLanguage: string;
  additionalLanguage: string;
  incomingTargetLanguage: string;
  outgoingTargetLanguage: string;
  defaultRewriteTone: string;
  defaultIntensity: 'light' | 'balanced' | 'strong';
  autoTranslateIncoming: boolean;
  translateGroups: boolean;
  showTranslations: boolean;
  cacheEnabled: boolean;
  geminiModel: string;
  requestTimeoutSecs: number;
  cdpPort: number;
  githubRepo: string;
  shortcuts: ShortcutConfig;
}

export interface ContactPreference {
  contactKey: string;
  displayName: string;
  isGroup: boolean;
  incomingTargetLang: string | null;
  outgoingTargetLang: string | null;
  defaultTone: string | null;
  autoTranslateIncoming: boolean | null;
  showTranslations: boolean | null;
  updatedAt: number;
}

export interface LanguageInfo {
  code: string;
  name: string;
  nativeName: string;
}

export interface ApiKeyStatus {
  configured: boolean;
  source: 'credential_manager' | 'env' | 'none' | string;
}

export interface CacheStats {
  entryCount: number;
  approxBytes: number;
}

export interface UpdateCheckResult {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  assetFound: boolean;
  assetSizeBytes: number;
  releaseNotes: string;
  htmlUrl: string;
}

export interface BootstrapData {
  version: string;
  settings: AppSettings;
  contacts: ContactPreference[];
  languages: LanguageInfo[];
  apiKey: ApiKeyStatus;
  githubToken: ApiKeyStatus;
  cache: CacheStats;
  logsDir: string;
}

export interface TranslationResult {
  translatedText: string;
  detectedLanguage: string;
  detectedCode: string;
  targetLanguage: string;
  skippedSameLanguage: boolean;
  fromCache: boolean;
  latencyMs: number;
}

export interface RewriteResult {
  rewrittenText: string;
  detectedLanguage: string;
  detectedCode: string;
  appliedTone: string;
  notes?: string | null;
  latencyMs: number;
}

export interface ConnectionTestResult {
  ok: boolean;
  model: string;
  latencyMs: number;
  message: string;
}

export type RewriteAction =
  | 'improve_grammar'
  | 'make_natural'
  | 'professional'
  | 'friendly'
  | 'polite'
  | 'shorten'
  | 'expand'
  | 'simplify'
  | 'custom';

export interface ActiveChatInfo {
  name: string;
  contactKey: string;
  isGroup: boolean;
}

export interface UndoEntry {
  originalText: string;
  translatedText: string;
  label: string;
  timestamp: number;
}

export const TONE_PRESETS = [
  'Professional & Friendly',
  'Professional',
  'Friendly',
  'Polite',
  'Natural',
  'Formal',
  'Casual',
  'Concise',
] as const;

export const MODEL_PRESETS = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-2.5-pro',
  'gemini-3.5-flash-lite',
] as const;
