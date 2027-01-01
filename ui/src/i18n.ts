export type UiLang = 'en' | 'ta' | 'bi';

interface Dict {
  translate: string;
  rewrite: string;
  professional: string;
  friendly: string;
  polite: string;
  improve: string;
  custom: string;
  undo: string;
  restoreOriginal: string;
  settings: string;
  contactPrefs: string;
  copy: string;
  copied: string;
  retranslate: string;
  hide: string;
  show: string;
  translating: string;
  retry: string;
  replaceDraft: string;
  cancel: string;
  apply: string;
  save: string;
  saved: string;
  delete: string;
  close: string;
  noApiKey: string;
  paused: string;
  ready: string;
  working: string;
  emptyDraft: string;
  groupSkipped: string;
  translateNow: string;
  sourceLang: string;
  targetLang: string;
  tone: string;
  intensity: string;
  light: string;
  balanced: string;
  strong: string;
  customInstructions: string;
  customPlaceholder: string;
  autoDetect: string;
  globalDefault: string;
  apiTab: string;
  languagesTab: string;
  contactsTab: string;
  shortcutsTab: string;
  privacyTab: string;
  apiKeyLabel: string;
  apiKeySavedInCred: string;
  testConnection: string;
  clearCache: string;
  noContacts: string;
  actionImproveGrammar: string;
  actionMakeNatural: string;
  actionShorten: string;
  actionExpand: string;
  actionSimplify: string;
  safetyNote: string;
}

const EN: Dict = {
  translate: 'Translate',
  rewrite: 'Rewrite',
  professional: 'Professional',
  friendly: 'Friendly',
  polite: 'Polite',
  improve: 'Translate + Improve',
  custom: 'Custom',
  undo: 'Undo',
  restoreOriginal: 'Restore original',
  settings: 'Settings',
  contactPrefs: 'Contact Language',
  copy: 'Copy',
  copied: 'Copied',
  retranslate: 'Retranslate',
  hide: 'Hide',
  show: 'Show translation',
  translating: 'Translating…',
  retry: 'Retry',
  replaceDraft: 'Replace Draft',
  cancel: 'Cancel',
  apply: 'Apply',
  save: 'Save',
  saved: 'Saved',
  delete: 'Delete',
  close: 'Close',
  noApiKey: 'Add API Key',
  paused: 'Paused',
  ready: 'AI Ready',
  working: 'Working…',
  emptyDraft: 'Type a message in WhatsApp first.',
  groupSkipped: 'Group translation is off',
  translateNow: 'Translate',
  sourceLang: 'Source language',
  targetLang: 'Target language',
  tone: 'Tone',
  intensity: 'Intensity',
  light: 'Light',
  balanced: 'Balanced',
  strong: 'Strong',
  customInstructions: 'Custom instructions',
  customPlaceholder: 'e.g. Make it polite and ask if they prefer blue or yellow sapphires…',
  autoDetect: 'Automatic',
  globalDefault: 'Use global default',
  apiTab: 'API & Model',
  languagesTab: 'Languages',
  contactsTab: 'Contacts',
  shortcutsTab: 'Shortcuts',
  privacyTab: 'Privacy',
  apiKeyLabel: 'Google Gemini API Key',
  apiKeySavedInCred: 'Stored securely in Windows Credential Manager (never exposed to WhatsApp DOM).',
  testConnection: 'Test Connection',
  clearCache: 'Clear Translation Cache',
  noContacts: 'No contact-specific preferences saved yet. Open any chat and click the contact badge in the AI toolbar.',
  actionImproveGrammar: 'Improve Grammar',
  actionMakeNatural: 'Make Natural',
  actionShorten: 'Shorten',
  actionExpand: 'Expand',
  actionSimplify: 'Simplify',
  safetyNote: 'Original meaning is preserved. AI will not invent prices, specs, availability, or dates.',
};

const TA: Dict = {
  translate: 'மொழிபெயர்',
  rewrite: 'மாற்றி எழுது',
  professional: 'தொழில்முறை',
  friendly: 'நட்புணர்வு',
  polite: 'பணிவு',
  improve: 'மொழிபெயர் + மேம்படுத்து',
  custom: 'தனிப்பயன்',
  undo: 'மீளமை',
  restoreOriginal: 'அசல் உரையை மீட்க',
  settings: 'அமைப்புகள்',
  contactPrefs: 'தொடர்பு மொழி',
  copy: 'நகலெடு',
  copied: 'நகலெடுக்கப்பட்டது',
  retranslate: 'மீண்டும் மொழிபெயர்',
  hide: 'மறை',
  show: 'மொழிபெயர்ப்பை காட்டு',
  translating: 'மொழிபெயர்க்கிறது…',
  retry: 'மீண்டும் முயல்',
  replaceDraft: 'வரைவை மாற்று',
  cancel: 'ரத்து',
  apply: 'பயன்படுத்து',
  save: 'சேமி',
  saved: 'சேமிக்கப்பட்டது',
  delete: 'நீக்கு',
  close: 'மூடு',
  noApiKey: 'API விசை சேர்',
  paused: 'இடைநிறுத்தம்',
  ready: 'AI தயார்',
  working: 'செயல்படுகிறது…',
  emptyDraft: 'முதலில் WhatsApp-ல் செய்தியை தட்டச்சு செய்யவும்.',
  groupSkipped: 'குழு மொழிபெயர்ப்பு அணைந்துள்ளது',
  translateNow: 'மொழிபெயர்',
  sourceLang: 'மூல மொழி',
  targetLang: 'இலக்கு மொழி',
  tone: 'தொனி',
  intensity: 'மாற்ற அளவு',
  light: 'லேசான',
  balanced: 'சமநிலை',
  strong: 'ஆழமான',
  customInstructions: 'தனிப்பயன் வழிகாட்டுதல்',
  customPlaceholder: 'எ.கா. பணிவாக எழுதி, அவர்களுக்கு எந்த வகை கல் விருப்பம் என்று கேட்கவும்…',
  autoDetect: 'தானியங்கி',
  globalDefault: 'பொது அமைப்பை பயன்படுத்து',
  apiTab: 'API & மாதிரி',
  languagesTab: 'மொழிகள்',
  contactsTab: 'தொடர்புகள்',
  shortcutsTab: 'குறுக்குவழிகள்',
  privacyTab: 'தனியுரிமை',
  apiKeyLabel: 'Google Gemini API விசை',
  apiKeySavedInCred: 'Windows Credential Manager-ல் பாதுகாப்பாக சேமிக்கப்பட்டுள்ளது.',
  testConnection: 'இணைப்பை சோதி',
  clearCache: 'சேமிக்கப்பட்ட மொழிபெயர்ப்புகளை அழி',
  noContacts: 'தொடர்பு மொழி அமைப்புகள் இன்னும் இல்லை.',
  actionImproveGrammar: 'இலக்கணம் திருத்து',
  actionMakeNatural: 'இயல்பாக மாற்று',
  actionShorten: 'சுருக்கு',
  actionExpand: 'விரிவுபடுத்து',
  actionSimplify: 'எளிதாக்கு',
  safetyNote: 'அசல் அர்த்தம் மாறாது. விலை, விபரங்கள் அல்லது தேதிகளை AI உருவாக்காது.',
};

export function t(lang: UiLang, key: keyof Dict): string {
  if (lang === 'ta') return TA[key];
  if (lang === 'bi') {
    if (EN[key] === TA[key]) return EN[key];
    return `${EN[key]} · ${TA[key]}`;
  }
  return EN[key];
}
