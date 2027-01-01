use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShortcutConfig {
    pub translate_draft: String,
    pub rewrite_draft: String,
    pub translate_and_improve: String,
}

impl Default for ShortcutConfig {
    fn default() -> Self {
        Self {
            translate_draft: "Ctrl+Shift+T".to_string(),
            rewrite_draft: "Ctrl+Shift+R".to_string(),
            translate_and_improve: "Ctrl+Shift+I".to_string(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    /// UI language: "en" | "ta" | "bi" (bilingual EN + TA)
    pub ui_language: String,
    /// User's strongest language (default: "Tamil")
    pub primary_language: String,
    /// Secondary language (default: "English")
    pub secondary_language: String,
    /// Additional frequent language (default: "Sinhala")
    pub additional_language: String,
    /// Target language for incoming message translation (default: "Tamil")
    pub incoming_target_language: String,
    /// Fallback outgoing target language when contact has no preference
    pub outgoing_target_language: String,
    /// Default tone for rewrite and translate+rewrite
    pub default_rewrite_tone: String,
    /// Default rewrite intensity: "light" | "balanced" | "strong"
    pub default_intensity: String,
    /// Auto-translate incoming messages in 1:1 chats
    pub auto_translate_incoming: bool,
    /// Auto-translate incoming messages in group chats
    pub translate_groups: bool,
    /// Show inline translations by default
    pub show_translations: bool,
    /// Enable local SHA-256 translation cache
    pub cache_enabled: bool,
    /// Configured Gemini model ID
    pub gemini_model: String,
    /// Request timeout in seconds
    pub request_timeout_secs: u64,
    /// Localhost CDP debugging port for WhatsApp WebView2
    pub cdp_port: u16,
    /// Optional GitHub repository ("owner/repo") for in-app updates (empty = disabled)
    #[serde(default)]
    pub github_repo: String,
    /// Configurable keyboard shortcuts
    pub shortcuts: ShortcutConfig,
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            ui_language: "en".to_string(),
            primary_language: "Tamil".to_string(),
            secondary_language: "English".to_string(),
            additional_language: "Sinhala".to_string(),
            incoming_target_language: "Tamil".to_string(),
            outgoing_target_language: "Auto".to_string(),
            default_rewrite_tone: "Professional & Friendly".to_string(),
            default_intensity: "balanced".to_string(),
            auto_translate_incoming: true,
            translate_groups: false,
            show_translations: true,
            cache_enabled: true,
            gemini_model: "gemini-2.5-flash".to_string(),
            request_timeout_secs: 25,
            cdp_port: 9222,
            github_repo: String::new(),
            shortcuts: ShortcutConfig::default(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContactPreference {
    /// Normalized local chat identifier (e.g. lowercased title/phone; never sent to Gemini)
    pub contact_key: String,
    pub display_name: String,
    pub is_group: bool,
    /// Optional override (e.g., "Tamil", "English", "Arabic", etc.). None => use global.
    pub incoming_target_lang: Option<String>,
    /// Optional override for outgoing drafts. None => use global.
    pub outgoing_target_lang: Option<String>,
    /// Optional default communication tone. None => use global.
    pub default_tone: Option<String>,
    /// None => inherit global, Some(true/false) => explicit override
    pub auto_translate_incoming: Option<bool>,
    /// None => inherit global, Some(true/false) => explicit override
    pub show_translations: Option<bool>,
    pub updated_at: i64,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
pub enum RewriteAction {
    ImproveGrammar,
    MakeNatural,
    Professional,
    Friendly,
    Polite,
    Shorten,
    Expand,
    Simplify,
    Custom,
}

impl RewriteAction {
    pub fn instruction(&self) -> &'static str {
        match self {
            RewriteAction::ImproveGrammar => {
                "Fix grammar, spelling, and punctuation while keeping the exact tone and meaning."
            }
            RewriteAction::MakeNatural => {
                "Make the message sound smooth, fluent, and natural to a native speaker without changing its meaning."
            }
            RewriteAction::Professional => {
                "Rewrite in a clear, polished, business-professional tone suitable for customers and suppliers."
            }
            RewriteAction::Friendly => {
                "Rewrite in a warm, approachable, friendly tone while remaining respectful and clear."
            }
            RewriteAction::Polite => {
                "Rewrite in a courteous, respectful, and polite tone."
            }
            RewriteAction::Shorten => {
                "Make the message shorter and more concise while preserving every essential fact and intent."
            }
            RewriteAction::Expand => {
                "Make the message slightly fuller and clearer with courteous framing, WITHOUT adding any new facts, prices, specifications, timelines, or promises."
            }
            RewriteAction::Simplify => {
                "Simplify the wording so it is very easy to read and understand across language barriers."
            }
            RewriteAction::Custom => {
                "Follow the user's custom instructions while preserving factual accuracy and never inventing details."
            }
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DetectLanguageResult {
    pub language_name: String,
    pub language_code: String,
    pub confidence: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TranslationResult {
    pub translated_text: String,
    pub detected_language: String,
    pub detected_code: String,
    pub target_language: String,
    pub skipped_same_language: bool,
    pub from_cache: bool,
    pub latency_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RewriteResult {
    pub rewritten_text: String,
    pub detected_language: String,
    pub detected_code: String,
    pub applied_tone: String,
    pub notes: Option<String>,
    pub latency_ms: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApiKeyStatus {
    pub configured: bool,
    /// "credential_manager" | "env" | "none"
    pub source: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CacheStats {
    pub entry_count: u64,
    pub approx_bytes: u64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionTestResult {
    pub ok: bool,
    pub model: String,
    pub latency_ms: u64,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateCheckResult {
    pub current_version: String,
    pub latest_version: String,
    pub update_available: bool,
    pub asset_found: bool,
    pub asset_size_bytes: u64,
    pub release_notes: String,
    pub html_url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LanguageInfo {
    pub code: &'static str,
    pub name: &'static str,
    pub native_name: &'static str,
}

pub const SUPPORTED_LANGUAGES: &[LanguageInfo] = &[
    LanguageInfo { code: "ta", name: "Tamil", native_name: "தமிழ்" },
    LanguageInfo { code: "en", name: "English", native_name: "English" },
    LanguageInfo { code: "si", name: "Sinhala", native_name: "සිංහල" },
    LanguageInfo { code: "ar", name: "Arabic", native_name: "العربية" },
    LanguageInfo { code: "es", name: "Spanish", native_name: "Español" },
    LanguageInfo { code: "fr", name: "French", native_name: "Français" },
    LanguageInfo { code: "de", name: "German", native_name: "Deutsch" },
    LanguageInfo { code: "hi", name: "Hindi", native_name: "हिन्दी" },
    LanguageInfo { code: "ur", name: "Urdu", native_name: "اردو" },
    LanguageInfo { code: "zh", name: "Chinese", native_name: "中文" },
    LanguageInfo { code: "ja", name: "Japanese", native_name: "日本語" },
];

pub fn normalize_contact_key(raw: &str) -> String {
    raw.trim()
        .to_lowercase()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn default_settings_match_user_requirements() {
        let s = AppSettings::default();
        assert_eq!(s.primary_language, "Tamil");
        assert_eq!(s.secondary_language, "English");
        assert_eq!(s.additional_language, "Sinhala");
        assert_eq!(s.incoming_target_language, "Tamil");
        assert_eq!(s.outgoing_target_language, "Auto");
        assert!(!s.translate_groups);
        assert_eq!(s.shortcuts.translate_draft, "Ctrl+Shift+T");
        assert_eq!(s.shortcuts.rewrite_draft, "Ctrl+Shift+R");
        assert_eq!(s.shortcuts.translate_and_improve, "Ctrl+Shift+I");
    }

    #[test]
    fn normalize_contact_key_collapses_whitespace() {
        assert_eq!(normalize_contact_key("  John   Doe \t"), "john doe");
    }
}
