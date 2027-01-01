use std::collections::HashMap;
use std::sync::Arc;
use std::time::{Duration, Instant};

use anyhow::{anyhow, Context, Result};
use reqwest::{Client, StatusCode};
use serde::Deserialize;
use serde_json::{json, Value};
use tokio::sync::{Mutex, Semaphore};

use crate::config::{
    ConnectionTestResult, DetectLanguageResult, RewriteAction, RewriteResult, TranslationResult,
};
use crate::credentials;
use crate::logging::{log_error, log_info, log_warn};
use crate::store::{CachedTranslation, Store};

const DEFAULT_BASE_URL: &str = "https://generativelanguage.googleapis.com";
const MAX_CONCURRENT_REQUESTS: usize = 3;
const MAX_RETRIES: u32 = 2;

#[derive(Clone)]
pub struct GeminiClient {
    http: Client,
    base_url: String,
    store: Store,
    semaphore: Arc<Semaphore>,
    in_flight: Arc<Mutex<HashMap<String, Arc<tokio::sync::Notify>>>>,
}

impl GeminiClient {
    pub fn new(store: Store) -> Self {
        Self::with_base_url(store, DEFAULT_BASE_URL.to_string())
    }

    pub fn with_base_url(store: Store, base_url: String) -> Self {
        let http = Client::builder()
            .connect_timeout(Duration::from_secs(10))
            .build()
            .expect("reqwest client");
        Self {
            http,
            base_url,
            store,
            semaphore: Arc::new(Semaphore::new(MAX_CONCURRENT_REQUESTS)),
            in_flight: Arc::new(Mutex::new(HashMap::new())),
        }
    }

    fn resolve_key(&self) -> Result<String> {
        credentials::get_api_key()
            .map(|k| k.value)
            .ok_or_else(|| {
                anyhow!(
                    "Gemini API key is not configured. Open Assistant Settings inside WhatsApp to save your key securely in Windows Credential Manager."
                )
            })
    }

    fn model_and_timeout(&self) -> (String, Duration, bool) {
        let settings = self.store.load_settings().unwrap_or_default();
        let model = if settings.gemini_model.trim().is_empty() {
            "gemini-2.5-flash".to_string()
        } else {
            settings.gemini_model.trim().to_string()
        };
        let timeout = Duration::from_secs(settings.request_timeout_secs.clamp(5, 120));
        (model, timeout, settings.cache_enabled)
    }

    async fn call_structured(
        &self,
        model: &str,
        timeout: Duration,
        system_instruction: &str,
        user_prompt: &str,
        response_schema: Value,
        temperature: f32,
        api_key_override: Option<&str>,
    ) -> Result<(Value, u64)> {
        let owned_key;
        let api_key = match api_key_override {
            Some(k) => k,
            None => {
                owned_key = self.resolve_key()?;
                &owned_key
            }
        };

        let url = format!(
            "{}/v1beta/models/{}:generateContent",
            self.base_url.trim_end_matches('/'),
            model
        );

        let body = json!({
            "system_instruction": {
                "parts": [{ "text": system_instruction }]
            },
            "contents": [
                {
                    "role": "user",
                    "parts": [{ "text": user_prompt }]
                }
            ],
            "generationConfig": {
                "temperature": temperature,
                "responseMimeType": "application/json",
                "responseSchema": response_schema
            }
        });

        let started = Instant::now();
        let _permit = self
            .semaphore
            .acquire()
            .await
            .map_err(|_| anyhow!("AI request queue closed"))?;

        let mut last_err: Option<anyhow::Error> = None;

        for attempt in 0..=MAX_RETRIES {
            if attempt > 0 {
                let backoff_ms = 500u64 * (1u64 << attempt);
                log_warn(
                    "gemini",
                    &format!("Retrying Gemini request (attempt {attempt}/{MAX_RETRIES}) after {backoff_ms}ms"),
                );
                tokio::time::sleep(Duration::from_millis(backoff_ms)).await;
            }

            let resp_res = self
                .http
                .post(&url)
                .timeout(timeout)
                .header("x-goog-api-key", api_key)
                .header("Content-Type", "application/json")
                .json(&body)
                .send()
                .await;

            match resp_res {
                Ok(resp) => {
                    let status = resp.status();
                    let raw_text = resp.text().await.unwrap_or_default();
                    let elapsed = started.elapsed().as_millis() as u64;

                    if status.is_success() {
                        let parsed = extract_json_candidate(&raw_text)
                            .context("Failed to parse Gemini JSON response")?;
                        log_info(
                            "gemini",
                            &format!("model={model} status=200 latency_ms={elapsed}"),
                        );
                        return Ok((parsed, elapsed));
                    }

                    let friendly = parse_gemini_error(status, &raw_text, model);
                    log_error(
                        "gemini",
                        &format!("model={model} status={} latency_ms={elapsed}", status.as_u16()),
                    );

                    // Retry only on transient rate-limit / server overload errors
                    if (status == StatusCode::TOO_MANY_REQUESTS
                        || status.is_server_error())
                        && attempt < MAX_RETRIES
                    {
                        last_err = Some(anyhow!(friendly));
                        continue;
                    }
                    return Err(anyhow!(friendly));
                }
                Err(err) => {
                    let msg = if err.is_timeout() {
                        format!(
                            "Gemini request timed out after {}s. Check your internet connection or try a faster model.",
                            timeout.as_secs()
                        )
                    } else if err.is_connect() {
                        "Could not reach Google Gemini API. Check your internet connection.".to_string()
                    } else {
                        "Network error while contacting Google Gemini API.".to_string()
                    };
                    log_error("gemini", &format!("model={model} network_error=true timeout={}", err.is_timeout()));
                    last_err = Some(anyhow!(msg));
                    if attempt >= MAX_RETRIES {
                        break;
                    }
                }
            }
        }

        Err(last_err.unwrap_or_else(|| anyhow!("Gemini API request failed.")))
    }

    pub async fn test_connection(&self, model_override: Option<String>) -> ConnectionTestResult {
        let (default_model, timeout, _) = self.model_and_timeout();
        let model = model_override
            .filter(|m| !m.trim().is_empty())
            .unwrap_or(default_model);

        let schema = json!({
            "type": "OBJECT",
            "properties": {
                "ok": { "type": "BOOLEAN" }
            },
            "required": ["ok"]
        });

        match self
            .call_structured(
                &model,
                timeout.min(Duration::from_secs(15)),
                "Reply with valid JSON matching the schema.",
                "Ping test. Return {\"ok\": true}.",
                schema,
                0.0,
                None,
            )
            .await
        {
            Ok((_, latency_ms)) => ConnectionTestResult {
                ok: true,
                model,
                latency_ms,
                message: "Connected to Google Gemini API successfully.".to_string(),
            },
            Err(err) => ConnectionTestResult {
                ok: false,
                model,
                latency_ms: 0,
                message: err.to_string(),
            },
        }
    }

    pub async fn detect_language(&self, text: &str) -> Result<DetectLanguageResult> {
        let trimmed = text.trim();
        if trimmed.is_empty() {
            return Err(anyhow!("Cannot detect language of an empty message."));
        }
        let (model, timeout, _) = self.model_and_timeout();
        let schema = json!({
            "type": "OBJECT",
            "properties": {
                "languageName": { "type": "STRING" },
                "languageCode": { "type": "STRING" },
                "confidence": { "type": "NUMBER" }
            },
            "required": ["languageName", "languageCode", "confidence"]
        });

        let system = "You are a precise language detector. Identify the primary natural language of the user message. Return its English name (e.g. 'Tamil', 'English', 'Sinhala', 'Arabic'), ISO 639-1 code (e.g. 'ta', 'en', 'si', 'ar'), and confidence from 0.0 to 1.0.";
        let prompt = format!("Detect the language of this text:\n\"\"\"\n{trimmed}\n\"\"\"");

        let (val, _) = self
            .call_structured(&model, timeout, system, &prompt, schema, 0.0, None)
            .await?;

        #[derive(Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct Raw {
            language_name: String,
            language_code: String,
            confidence: f32,
        }
        let raw: Raw = serde_json::from_value(val)?;
        Ok(DetectLanguageResult {
            language_name: raw.language_name,
            language_code: raw.language_code.to_lowercase(),
            confidence: raw.confidence.clamp(0.0, 1.0),
        })
    }

    pub async fn translate_message(
        &self,
        text: &str,
        source_lang: &str,
        target_lang: &str,
        force_refresh: bool,
    ) -> Result<TranslationResult> {
        let trimmed = text.trim();
        if trimmed.is_empty() {
            return Err(anyhow!("Cannot translate an empty message."));
        }
        let src = if source_lang.trim().is_empty() {
            "auto"
        } else {
            source_lang.trim()
        };
        let tgt = if target_lang.trim().is_empty() {
            "Tamil"
        } else {
            target_lang.trim()
        };

        let (model, timeout, cache_enabled) = self.model_and_timeout();
        let cache_key = Store::make_cache_key(&model, src, tgt, trimmed);

        if cache_enabled && !force_refresh {
            if let Ok(Some(hit)) = self.store.get_cached_translation(&cache_key) {
                return Ok(TranslationResult {
                    translated_text: hit.translated_text,
                    detected_language: hit.detected_language,
                    detected_code: hit.detected_code,
                    target_language: tgt.to_string(),
                    skipped_same_language: hit.skipped_same_language,
                    from_cache: true,
                    latency_ms: 0,
                });
            }
        }

        // Coalesce identical concurrent requests so rapid re-renders never double-bill Gemini
        let waiter = {
            let mut map = self.in_flight.lock().await;
            if let Some(existing) = map.get(&cache_key) {
                Some(existing.clone())
            } else {
                map.insert(cache_key.clone(), Arc::new(tokio::sync::Notify::new()));
                None
            }
        };

        if let Some(notify) = waiter {
            notify.notified().await;
            if cache_enabled && !force_refresh {
                if let Ok(Some(hit)) = self.store.get_cached_translation(&cache_key) {
                    return Ok(TranslationResult {
                        translated_text: hit.translated_text,
                        detected_language: hit.detected_language,
                        detected_code: hit.detected_code,
                        target_language: tgt.to_string(),
                        skipped_same_language: hit.skipped_same_language,
                        from_cache: true,
                        latency_ms: 0,
                    });
                }
            }
        }

        let schema = json!({
            "type": "OBJECT",
            "properties": {
                "translatedText": { "type": "STRING" },
                "detectedLanguage": { "type": "STRING" },
                "detectedCode": { "type": "STRING" },
                "isAlreadyTargetLanguage": { "type": "BOOLEAN" }
            },
            "required": ["translatedText", "detectedLanguage", "detectedCode", "isAlreadyTargetLanguage"]
        });

        let system = format!(
            "You are an expert human-quality translator for personal and business WhatsApp messages.\n\
             Rules:\n\
             1. Translate naturally into {tgt}, preserving intent, tone, line breaks, and politeness level.\n\
             2. NEVER alter or drop emojis, URLs, phone numbers, email addresses, order IDs, currency symbols/amounts, dates, or proper names (unless a target script requires standard transliteration only for names—keep Latin brand names intact).\n\
             3. If the message is already written primarily in {tgt}, set isAlreadyTargetLanguage=true and return the original text unchanged in translatedText.\n\
             4. Never add explanations, quotation marks, prefixes, or invented facts.\n\
             5. For Tamil, use natural, respectful everyday/business Tamil (not overly archaic literary Tamil).\n\
             6. For Sinhala, use natural, polite everyday/business Sinhala."
        );

        let src_hint = if src.eq_ignore_ascii_case("auto") {
            "Detect the source language automatically.".to_string()
        } else {
            format!("Expected source language: {src}.")
        };

        let prompt = format!(
            "{src_hint}\nTarget language: {tgt}.\n\nMessage to translate:\n\"\"\"\n{trimmed}\n\"\"\""
        );

        let call_result = self
            .call_structured(&model, timeout, &system, &prompt, schema, 0.2, None)
            .await;

        let (val, latency_ms) = match call_result {
            Ok(v) => v,
            Err(err) => {
                if let Some(n) = self.in_flight.lock().await.remove(&cache_key) {
                    n.notify_waiters();
                }
                return Err(err);
            }
        };

        #[derive(Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct Raw {
            translated_text: String,
            detected_language: String,
            detected_code: String,
            is_already_target_language: bool,
        }
        let raw: Raw = match serde_json::from_value(val) {
            Ok(r) => r,
            Err(err) => {
                if let Some(n) = self.in_flight.lock().await.remove(&cache_key) {
                    n.notify_waiters();
                }
                return Err(err.into());
            }
        };

        let final_text = if raw.is_already_target_language {
            trimmed.to_string()
        } else {
            raw.translated_text.trim().to_string()
        };

        // Write cache BEFORE waking coalesced waiters so they hit cache immediately!
        if cache_enabled {
            let _ = self.store.put_cached_translation(
                &cache_key,
                &CachedTranslation {
                    translated_text: final_text.clone(),
                    detected_language: raw.detected_language.clone(),
                    detected_code: raw.detected_code.to_lowercase(),
                    skipped_same_language: raw.is_already_target_language,
                },
            );
        }

        if let Some(n) = self.in_flight.lock().await.remove(&cache_key) {
            n.notify_waiters();
        }

        Ok(TranslationResult {
            translated_text: final_text,
            detected_language: raw.detected_language,
            detected_code: raw.detected_code.to_lowercase(),
            target_language: tgt.to_string(),
            skipped_same_language: raw.is_already_target_language,
            from_cache: false,
            latency_ms,
        })
    }

    pub async fn rewrite_message(
        &self,
        text: &str,
        action: RewriteAction,
        tone: Option<&str>,
        intensity: &str,
        custom_instructions: Option<&str>,
    ) -> Result<RewriteResult> {
        let trimmed = text.trim();
        if trimmed.is_empty() {
            return Err(anyhow!("Type a draft message first before rewriting."));
        }

        let (model, timeout, _) = self.model_and_timeout();
        let applied_tone = match action {
            RewriteAction::Custom => "Custom".to_string(),
            RewriteAction::Professional => "Professional".to_string(),
            RewriteAction::Friendly => "Friendly".to_string(),
            RewriteAction::Polite => "Polite".to_string(),
            RewriteAction::ImproveGrammar => "Grammar Corrected".to_string(),
            RewriteAction::MakeNatural => "Natural".to_string(),
            RewriteAction::Shorten => "Shortened".to_string(),
            RewriteAction::Expand => "Expanded".to_string(),
            RewriteAction::Simplify => "Simplified".to_string(),
        };

        let intensity_rule = match intensity.to_lowercase().as_str() {
            "light" => "Make minimal edits; keep phrasing very close to the original.",
            "strong" => "Feel free to restructure sentences significantly for maximum clarity and polish while preserving every fact.",
            _ => "Use balanced editing: polish phrasing and flow naturally without over-editing.",
        };

        let extra_tone = tone
            .filter(|t| !t.trim().is_empty())
            .map(|t| format!("Preferred tone: {t}."))
            .unwrap_or_default();

        let custom = custom_instructions
            .filter(|c| !c.trim().is_empty())
            .map(|c| format!("User's custom instructions: {c}"))
            .unwrap_or_default();

        let schema = json!({
            "type": "OBJECT",
            "properties": {
                "rewrittenText": { "type": "STRING" },
                "detectedLanguage": { "type": "STRING" },
                "detectedCode": { "type": "STRING" },
                "notes": { "type": "STRING" }
            },
            "required": ["rewrittenText", "detectedLanguage", "detectedCode"]
        });

        let system = format!(
            "You are an expert WhatsApp communication assistant helping improve outgoing messages.\n\
             Action goal: {}\n\
             {}\n\
             {}\n\
             {}\n\
             STRICT SAFETY & ACCURACY RULES:\n\
             1. Keep the message in the SAME language as the input unless the user's custom instructions explicitly ask to translate.\n\
             2. Preserve the EXACT original meaning, intent, emojis, numbers, URLs, phone numbers, currencies, and names.\n\
             3. NEVER invent prices, discounts, product specifications, stock availability, delivery dates/commitments, business promises, or customer details.\n\
             4. Output only the ready-to-send message in rewrittenText (no surrounding quotes or commentary).\n\
             5. Preserve useful line breaks for readability.\n\
             6. Put a very brief 1-sentence note in notes (optional) explaining key improvements.",
            action.instruction(),
            intensity_rule,
            extra_tone,
            custom
        );

        let prompt = format!("Improve this draft message:\n\"\"\"\n{trimmed}\n\"\"\"");

        let (val, latency_ms) = self
            .call_structured(&model, timeout, &system, &prompt, schema, 0.35, None)
            .await?;

        #[derive(Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct Raw {
            rewritten_text: String,
            detected_language: String,
            detected_code: String,
            notes: Option<String>,
        }
        let raw: Raw = serde_json::from_value(val)?;

        Ok(RewriteResult {
            rewritten_text: raw.rewritten_text.trim().to_string(),
            detected_language: raw.detected_language,
            detected_code: raw.detected_code.to_lowercase(),
            applied_tone,
            notes: raw.notes.filter(|n| !n.trim().is_empty()),
            latency_ms,
        })
    }

    pub async fn translate_and_rewrite(
        &self,
        text: &str,
        source_lang: &str,
        target_lang: &str,
        tone: &str,
        intensity: &str,
        custom_instructions: Option<&str>,
    ) -> Result<RewriteResult> {
        let trimmed = text.trim();
        if trimmed.is_empty() {
            return Err(anyhow!("Type a draft message first before translating."));
        }

        let src = if source_lang.trim().is_empty() {
            "auto"
        } else {
            source_lang.trim()
        };
        let tgt = if target_lang.trim().is_empty() {
            "English"
        } else {
            target_lang.trim()
        };
        let effective_tone = if tone.trim().is_empty() {
            "Professional & Friendly"
        } else {
            tone.trim()
        };

        let intensity_rule = match intensity.to_lowercase().as_str() {
            "light" => "Keep the translation close to the original sentence structure while fixing awkwardness.",
            "strong" => "Reframe naturally like a fluent native business communicator, while keeping every fact identical.",
            _ => "Translate naturally for intent and context rather than word-for-word, with balanced polish.",
        };

        let custom = custom_instructions
            .filter(|c| !c.trim().is_empty())
            .map(|c| format!("Additional user instructions: {c}"))
            .unwrap_or_default();

        let (model, timeout, _) = self.model_and_timeout();

        let schema = json!({
            "type": "OBJECT",
            "properties": {
                "rewrittenText": { "type": "STRING" },
                "detectedLanguage": { "type": "STRING" },
                "detectedCode": { "type": "STRING" },
                "notes": { "type": "STRING" }
            },
            "required": ["rewrittenText", "detectedLanguage", "detectedCode"]
        });

        let system = format!(
            "You are a bilingual communication specialist translating and polishing outgoing WhatsApp messages.\n\
             Task: Translate into {tgt} AND polish the message in a {effective_tone} tone.\n\
             {intensity_rule}\n\
             {custom}\n\
             STRICT RULES:\n\
             1. Do NOT translate literally word-for-word when it sounds unnatural — capture the real intent and context.\n\
             2. Preserve all emojis, URLs, phone numbers, currencies, quantities, dates, and proper names accurately.\n\
             3. NEVER invent prices, product specifications, availability, delivery commitments, business promises, or customer details.\n\
             4. Output only the clean ready-to-send {tgt} message in rewrittenText.\n\
             5. Preserve line breaks where helpful.\n\
             6. Optionally put a brief 1-sentence note in notes."
        );

        let src_hint = if src.eq_ignore_ascii_case("auto") {
            "Detect the source language automatically.".to_string()
        } else {
            format!("Source language: {src}.")
        };

        let prompt = format!(
            "{src_hint}\nTarget language: {tgt}\nTone: {effective_tone}\n\nMessage:\n\"\"\"\n{trimmed}\n\"\"\""
        );

        let (val, latency_ms) = self
            .call_structured(&model, timeout, &system, &prompt, schema, 0.35, None)
            .await?;

        #[derive(Deserialize)]
        #[serde(rename_all = "camelCase")]
        struct Raw {
            rewritten_text: String,
            detected_language: String,
            detected_code: String,
            notes: Option<String>,
        }
        let raw: Raw = serde_json::from_value(val)?;

        Ok(RewriteResult {
            rewritten_text: raw.rewritten_text.trim().to_string(),
            detected_language: raw.detected_language,
            detected_code: raw.detected_code.to_lowercase(),
            applied_tone: effective_tone.to_string(),
            notes: raw.notes.filter(|n| !n.trim().is_empty()),
            latency_ms,
        })
    }
}

fn extract_json_candidate(raw_body: &str) -> Result<Value> {
    let envelope: Value = serde_json::from_str(raw_body)
        .with_context(|| "Gemini returned non-JSON envelope")?;

    let text = envelope
        .pointer("/candidates/0/content/parts/0/text")
        .and_then(|v| v.as_str())
        .ok_or_else(|| {
            let reason = envelope
                .pointer("/candidates/0/finishReason")
                .and_then(|v| v.as_str())
                .unwrap_or("unknown");
            anyhow!("Gemini did not return message text (finishReason: {reason}).")
        })?;

    let cleaned = text
        .trim()
        .trim_start_matches("```json")
        .trim_start_matches("```")
        .trim_end_matches("```")
        .trim();

    serde_json::from_str(cleaned).with_context(|| "Gemini output text was not valid JSON")
}

fn parse_gemini_error(status: StatusCode, body: &str, model: &str) -> String {
    let api_msg = serde_json::from_str::<Value>(body)
        .ok()
        .and_then(|v| v.pointer("/error/message").and_then(|m| m.as_str()).map(String::from));

    match status {
        StatusCode::UNAUTHORIZED | StatusCode::FORBIDDEN => {
            "Gemini API key was rejected (401/403). Please verify your API key in Settings.".to_string()
        }
        StatusCode::NOT_FOUND => format!(
            "Gemini model '{model}' was not found (404). Try switching to 'gemini-2.5-flash' or another available model in Settings."
        ),
        StatusCode::TOO_MANY_REQUESTS => {
            "Gemini rate limit reached (429). Wait a moment and try again.".to_string()
        }
        s if s.is_server_error() => {
            format!("Google Gemini service is temporarily unavailable ({}). Please retry.", s.as_u16())
        }
        _ => api_msg
            .map(|m| format!("Gemini API error ({}): {m}", status.as_u16()))
            .unwrap_or_else(|| format!("Gemini API error ({}).", status.as_u16())),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    use tokio::net::TcpListener;

    async fn spawn_mock_gemini(response_json: String, status: &str) -> String {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let addr = listener.local_addr().unwrap();
        let status_owned = status.to_string();

        tokio::spawn(async move {
            loop {
                let Ok((mut socket, _)) = listener.accept().await else {
                    break;
                };
                let mut buf = vec![0u8; 8192];
                let _ = socket.read(&mut buf).await;
                let http_resp = format!(
                    "HTTP/1.1 {status_owned}\r\nContent-Type: application/json\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{}",
                    response_json.len(),
                    response_json
                );
                let _ = socket.write_all(http_resp.as_bytes()).await;
            }
        });

        format!("http://{}", addr)
    }

    #[test]
    fn extract_json_candidate_strips_fences() {
        let env = json!({
            "candidates": [{
                "content": {
                    "parts": [{
                        "text": "```json\n{\"translatedText\":\"வணக்கம்\",\"detectedLanguage\":\"English\",\"detectedCode\":\"en\",\"isAlreadyTargetLanguage\":false}\n```"
                    }]
                }
            }]
        });
        let val = extract_json_candidate(&env.to_string()).unwrap();
        assert_eq!(val["translatedText"], "வணக்கம்");
    }

    #[test]
    fn error_messages_are_actionable() {
        assert!(parse_gemini_error(StatusCode::TOO_MANY_REQUESTS, "", "m").contains("429"));
        assert!(parse_gemini_error(StatusCode::NOT_FOUND, "", "bad-model").contains("bad-model"));
        assert!(parse_gemini_error(StatusCode::UNAUTHORIZED, "", "m").contains("API key"));
    }

    #[tokio::test]
    async fn translate_and_cache_against_mock_server() {
        std::env::set_var("GEMINI_API_KEY", "test_key_1234567890_mock");
        let inner = json!({
            "translatedText": "வணக்கம், உங்கள் தயாரிப்புகளைப் பற்றி மேலும் அறிந்துகொள்ள விரும்புகிறேன்.",
            "detectedLanguage": "English",
            "detectedCode": "en",
            "isAlreadyTargetLanguage": false
        });
        let envelope = json!({
            "candidates": [{
                "content": { "parts": [{ "text": inner.to_string() }] },
                "finishReason": "STOP"
            }]
        });
        let url = spawn_mock_gemini(envelope.to_string(), "200 OK").await;
        let store = Store::open_in_memory().unwrap();
        let client = GeminiClient::with_base_url(store, url);

        let r1 = client
            .translate_message(
                "Hello, I would like to know more about your products.",
                "auto",
                "Tamil",
                false,
            )
            .await
            .unwrap();
        assert!(!r1.from_cache);
        assert_eq!(r1.detected_code, "en");
        assert!(r1.translated_text.contains("வணக்கம்"));

        let r2 = client
            .translate_message(
                "Hello, I would like to know more about your products.",
                "auto",
                "Tamil",
                false,
            )
            .await
            .unwrap();
        assert!(r2.from_cache);
        assert_eq!(r2.translated_text, r1.translated_text);
    }

    #[tokio::test]
    async fn rewrite_message_against_mock_server() {
        std::env::set_var("GEMINI_API_KEY", "test_key_1234567890_mock");
        let inner = json!({
            "rewrittenText": "We currently have several gemstones available. I'll share the details with you shortly.",
            "detectedLanguage": "English",
            "detectedCode": "en",
            "notes": "Polished grammar and business tone."
        });
        let envelope = json!({
            "candidates": [{
                "content": { "parts": [{ "text": inner.to_string() }] },
                "finishReason": "STOP"
            }]
        });
        let url = spawn_mock_gemini(envelope.to_string(), "200 OK").await;
        let store = Store::open_in_memory().unwrap();
        let client = GeminiClient::with_base_url(store, url);

        let res = client
            .rewrite_message(
                "we have many stones and i send you details soon",
                RewriteAction::Professional,
                None,
                "balanced",
                None,
            )
            .await
            .unwrap();
        assert_eq!(res.applied_tone, "Professional");
        assert!(res.rewritten_text.contains("gemstones"));
    }
}
