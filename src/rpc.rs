use anyhow::{anyhow, Result};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::cdp::CdpState;
use crate::config::{AppSettings, ContactPreference, RewriteAction, SUPPORTED_LANGUAGES};
use crate::credentials;
use crate::gemini::GeminiClient;
use crate::logging::{log_info, logs_dir};
use crate::store::Store;
use crate::updater;

#[derive(Debug, Clone, Deserialize)]
pub struct RpcRequest {
    pub id: String,
    pub method: String,
    #[serde(default)]
    pub params: Value,
}

#[derive(Debug, Clone, Serialize)]
pub struct RpcResponse {
    pub id: String,
    pub ok: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub result: Option<Value>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

impl RpcResponse {
    fn ok(id: String, result: Value) -> Self {
        Self {
            id,
            ok: true,
            result: Some(result),
            error: None,
        }
    }

    fn err(id: String, msg: impl Into<String>) -> Self {
        Self {
            id,
            ok: false,
            result: None,
            error: Some(msg.into()),
        }
    }
}

#[derive(Clone)]
pub struct RpcRouter {
    pub store: Store,
    pub gemini: GeminiClient,
    pub cdp_state: CdpState,
}

impl RpcRouter {
    pub fn new(store: Store, gemini: GeminiClient, cdp_state: CdpState) -> Self {
        Self {
            store,
            gemini,
            cdp_state,
        }
    }

    pub async fn handle(&self, raw_json: &str) -> RpcResponse {
        let req: RpcRequest = match serde_json::from_str(raw_json) {
            Ok(r) => r,
            Err(_) => return RpcResponse::err("unknown".to_string(), "Invalid RPC request JSON."),
        };

        let id = req.id.clone();
        match self.dispatch(&req.method, req.params).await {
            Ok(val) => RpcResponse::ok(id, val),
            Err(err) => RpcResponse::err(id, err.to_string()),
        }
    }

    async fn dispatch(&self, method: &str, params: Value) -> Result<Value> {
        match method {
            "bootstrap" => {
                let settings = self.store.load_settings()?;
                let contacts = self.store.list_contact_preferences()?;
                let api_key = credentials::api_key_status();
                let github_token = credentials::github_token_status();
                let cache = self.store.cache_stats()?;
                Ok(json!({
                    "version": env!("CARGO_PKG_VERSION"),
                    "settings": settings,
                    "contacts": contacts,
                    "languages": SUPPORTED_LANGUAGES,
                    "apiKey": api_key,
                    "githubToken": github_token,
                    "cache": cache,
                    "logsDir": logs_dir().to_string_lossy().to_string(),
                }))
            }

            "getSettings" => Ok(serde_json::to_value(self.store.load_settings()?)?),

            "saveSettings" => {
                let settings: AppSettings = serde_json::from_value(params)?;
                self.store.save_settings(&settings)?;
                log_info("rpc", "Global settings updated");
                Ok(serde_json::to_value(settings)?)
            }

            "getApiKeyStatus" => Ok(serde_json::to_value(credentials::api_key_status())?),

            "setApiKey" => {
                let key = params
                    .get("apiKey")
                    .and_then(|v| v.as_str())
                    .ok_or_else(|| anyhow!("Missing apiKey parameter."))?;
                credentials::set_api_key(key)?;
                log_info("rpc", "Gemini API key saved to Windows Credential Manager");
                Ok(serde_json::to_value(credentials::api_key_status())?)
            }

            "deleteApiKey" => {
                credentials::delete_api_key()?;
                log_info("rpc", "Gemini API key removed from Windows Credential Manager");
                Ok(serde_json::to_value(credentials::api_key_status())?)
            }

            "testConnection" => {
                let model = params
                    .get("model")
                    .and_then(|v| v.as_str())
                    .map(String::from);
                let res = self.gemini.test_connection(model).await;
                Ok(serde_json::to_value(res)?)
            }

            "listContacts" => Ok(serde_json::to_value(self.store.list_contact_preferences()?)?),

            "upsertContact" => {
                let pref: ContactPreference = serde_json::from_value(params)?;
                let saved = self.store.upsert_contact_preference(pref)?;
                log_info("rpc", "Contact preference saved locally");
                Ok(serde_json::to_value(saved)?)
            }

            "deleteContact" => {
                let key = params
                    .get("contactKey")
                    .and_then(|v| v.as_str())
                    .ok_or_else(|| anyhow!("Missing contactKey parameter."))?;
                self.store.delete_contact_preference(key)?;
                log_info("rpc", "Contact preference deleted");
                Ok(json!({ "deleted": true }))
            }

            "clearCache" => {
                let deleted = self.store.clear_cache()?;
                log_info("rpc", &format!("Cleared {deleted} cached translation entries"));
                Ok(json!({ "deleted": deleted, "cache": self.store.cache_stats()? }))
            }

            "cacheStats" => Ok(serde_json::to_value(self.store.cache_stats()?)?),

            "detectLanguage" => {
                let text = params
                    .get("text")
                    .and_then(|v| v.as_str())
                    .ok_or_else(|| anyhow!("Missing text parameter."))?;
                let res = self.gemini.detect_language(text).await?;
                Ok(serde_json::to_value(res)?)
            }

            "translateMessage" => {
                let text = params
                    .get("text")
                    .and_then(|v| v.as_str())
                    .ok_or_else(|| anyhow!("Missing text parameter."))?;
                let source_lang = params
                    .get("sourceLang")
                    .and_then(|v| v.as_str())
                    .unwrap_or("auto");
                let target_lang = params
                    .get("targetLang")
                    .and_then(|v| v.as_str())
                    .unwrap_or("Tamil");
                let force_refresh = params
                    .get("forceRefresh")
                    .and_then(|v| v.as_bool())
                    .unwrap_or(false);
                let res = self
                    .gemini
                    .translate_message(text, source_lang, target_lang, force_refresh)
                    .await?;
                Ok(serde_json::to_value(res)?)
            }

            "rewriteMessage" => {
                let text = params
                    .get("text")
                    .and_then(|v| v.as_str())
                    .ok_or_else(|| anyhow!("Missing text parameter."))?;
                let action: RewriteAction = params
                    .get("action")
                    .cloned()
                    .map(serde_json::from_value)
                    .transpose()?
                    .unwrap_or(RewriteAction::MakeNatural);
                let tone = params.get("tone").and_then(|v| v.as_str());
                let intensity = params
                    .get("intensity")
                    .and_then(|v| v.as_str())
                    .unwrap_or("balanced");
                let custom = params.get("customInstructions").and_then(|v| v.as_str());
                let res = self
                    .gemini
                    .rewrite_message(text, action, tone, intensity, custom)
                    .await?;
                Ok(serde_json::to_value(res)?)
            }

            "translateAndRewrite" => {
                let text = params
                    .get("text")
                    .and_then(|v| v.as_str())
                    .ok_or_else(|| anyhow!("Missing text parameter."))?;
                let source_lang = params
                    .get("sourceLang")
                    .and_then(|v| v.as_str())
                    .unwrap_or("auto");
                let target_lang = params
                    .get("targetLang")
                    .and_then(|v| v.as_str())
                    .unwrap_or("English");
                let tone = params
                    .get("tone")
                    .and_then(|v| v.as_str())
                    .unwrap_or("Professional & Friendly");
                let intensity = params
                    .get("intensity")
                    .and_then(|v| v.as_str())
                    .unwrap_or("balanced");
                let custom = params.get("customInstructions").and_then(|v| v.as_str());
                let res = self
                    .gemini
                    .translate_and_rewrite(text, source_lang, target_lang, tone, intensity, custom)
                    .await?;
                Ok(serde_json::to_value(res)?)
            }

            "setGitHubToken" => {
                let token = params
                    .get("token")
                    .and_then(|v| v.as_str())
                    .ok_or_else(|| anyhow!("Missing token parameter."))?;
                credentials::set_github_token(token)?;
                log_info("rpc", "GitHub token saved to Windows Credential Manager");
                Ok(serde_json::to_value(credentials::github_token_status())?)
            }

            "deleteGitHubToken" => {
                credentials::delete_github_token()?;
                log_info("rpc", "GitHub token removed from Windows Credential Manager");
                Ok(serde_json::to_value(credentials::github_token_status())?)
            }

            "checkUpdate" => {
                let repo = params
                    .get("repo")
                    .and_then(|v| v.as_str())
                    .map(String::from)
                    .unwrap_or_else(|| self.store.load_settings().map(|s| s.github_repo).unwrap_or_default());
                let res = updater::check_for_update(&repo).await?;
                Ok(serde_json::to_value(res)?)
            }

            "applyUpdate" => {
                let repo = params
                    .get("repo")
                    .and_then(|v| v.as_str())
                    .map(String::from)
                    .unwrap_or_else(|| self.store.load_settings().map(|s| s.github_repo).unwrap_or_default());
                let tag = updater::download_and_schedule_update(&repo).await?;
                // Give CDP response 700ms to reach WhatsApp UI before exiting so the swapper replaces the exe
                let st = self.cdp_state.clone();
                tokio::spawn(async move {
                    tokio::time::sleep(std::time::Duration::from_millis(700)).await;
                    st.request_shutdown();
                    std::process::exit(0);
                });
                Ok(json!({ "updatingTo": tag, "restarting": true }))
            }

            "reportHealth" => {
                // Privacy-safe selector health summary (counts only, no message content!)
                let msg = params
                    .get("summary")
                    .and_then(|v| v.as_str())
                    .unwrap_or("ok");
                log_info("dom-health", msg);
                Ok(json!({ "ok": true }))
            }

            _ => Err(anyhow!("Unknown RPC method: {method}")),
        }
    }
}
