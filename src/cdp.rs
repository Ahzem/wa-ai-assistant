use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;
use std::time::Duration;

use anyhow::{anyhow, Context, Result};
use futures_util::{SinkExt, StreamExt};
use serde::Deserialize;
use serde_json::{json, Value};
use tokio::sync::mpsc;
use tokio_tungstenite::{connect_async, tungstenite::Message};

use crate::logging::{log_error, log_info, log_warn};
use crate::rpc::RpcRouter;

const BINDING_NAME: &str = "__waAiBridge";

/// Embedded React + TypeScript bundle produced by Bun (`bun run build`).
const INJECTED_BUNDLE: &str = include_str!("../ui/dist/injected.js");

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CdpTarget {
    #[serde(rename = "type")]
    pub target_type: String,
    pub url: String,
    pub title: Option<String>,
    pub web_socket_debugger_url: Option<String>,
}

#[derive(Clone)]
pub struct CdpState {
    pub connected: Arc<AtomicBool>,
    pub paused: Arc<AtomicBool>,
    pub shutdown: Arc<AtomicBool>,
}

impl CdpState {
    pub fn new() -> Self {
        Self {
            connected: Arc::new(AtomicBool::new(false)),
            paused: Arc::new(AtomicBool::new(false)),
            shutdown: Arc::new(AtomicBool::new(false)),
        }
    }

    pub fn is_connected(&self) -> bool {
        self.connected.load(Ordering::Relaxed)
    }

    pub fn is_paused(&self) -> bool {
        self.paused.load(Ordering::Relaxed)
    }

    pub fn toggle_paused(&self) -> bool {
        let prev = self.paused.load(Ordering::Relaxed);
        self.paused.store(!prev, Ordering::Relaxed);
        !prev
    }

    pub fn request_shutdown(&self) {
        self.shutdown.store(true, Ordering::Relaxed);
    }

    pub fn should_shutdown(&self) -> bool {
        self.shutdown.load(Ordering::Relaxed)
    }
}

/// Probes the localhost CDP endpoint and returns the WhatsApp Web target if found.
pub async fn find_whatsapp_target(port: u16) -> Result<Option<CdpTarget>> {
    let url = format!("http://127.0.0.1:{port}/json/list");
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(3))
        .build()?;
    let resp = client.get(&url).send().await?;
    if !resp.status().is_success() {
        return Err(anyhow!("CDP returned HTTP {}", resp.status()));
    }
    let targets: Vec<CdpTarget> = resp.json().await.context("parse CDP target list")?;

    let matched = targets.into_iter().find(|t| {
        t.target_type == "page"
            && t.web_socket_debugger_url.is_some()
            && (t.url.contains("web.whatsapp.com")
                || t.title
                    .as_deref()
                    .map(|s| s.to_lowercase().contains("whatsapp"))
                    .unwrap_or(false))
    });

    Ok(matched)
}

/// Background supervision loop: discovers WhatsApp Desktop WebView2 CDP endpoint,
/// attaches, injects the React UI bundle, bridges RPC calls, and reconnects automatically
/// whenever WhatsApp closes or restarts.
pub async fn run_cdp_supervisor(router: RpcRouter, state: CdpState) {
    let mut backoff_secs = 2u64;
    let mut logged_waiting = false;

    while !state.should_shutdown() {
        let port = router
            .store
            .load_settings()
            .map(|s| s.cdp_port)
            .unwrap_or(9222);

        match find_whatsapp_target(port).await {
            Ok(Some(target)) => {
                logged_waiting = false;
                backoff_secs = 2;
                let ws_url = match target.web_socket_debugger_url {
                    Some(u) => u,
                    None => continue,
                };
                log_info("cdp", &format!("Found WhatsApp WebView2 target (port={port}); attaching..."));

                match attach_and_serve(&ws_url, &router, &state).await {
                    Ok(()) => {
                        log_info("cdp", "WhatsApp CDP session closed cleanly.");
                    }
                    Err(err) => {
                        log_warn("cdp", &format!("CDP session ended: {err}"));
                    }
                }
                state.connected.store(false, Ordering::Relaxed);
            }
            Ok(None) => {
                if !logged_waiting {
                    log_info(
                        "cdp",
                        &format!("CDP port {port} reachable, waiting for WhatsApp page target..."),
                    );
                    logged_waiting = true;
                }
            }
            Err(_) => {
                if !logged_waiting {
                    log_info(
                        "cdp",
                        &format!(
                            "Waiting for WhatsApp Desktop WebView2 CDP on 127.0.0.1:{port} (run scripts/enable-cdp.ps1 once if not yet enabled)."
                        ),
                    );
                    logged_waiting = true;
                }
            }
        }

        // Sleep in short slices so shutdown responds immediately
        let mut waited = 0u64;
        while waited < backoff_secs * 1000 && !state.should_shutdown() {
            tokio::time::sleep(Duration::from_millis(250)).await;
            waited += 250;
        }
        backoff_secs = (backoff_secs + 1).min(5);
    }
}

async fn attach_and_serve(ws_url: &str, router: &RpcRouter, state: &CdpState) -> Result<()> {
    let (ws_stream, _) = connect_async(ws_url)
        .await
        .with_context(|| "connect CDP WebSocket")?;
    let (mut ws_write, mut ws_read) = ws_stream.split();

    let (tx, mut rx) = mpsc::unbounded_channel::<String>();
    let cmd_id = Arc::new(AtomicU64::new(1));

    let send_cdp = |method: &str, params: Value| {
        let id = cmd_id.fetch_add(1, Ordering::Relaxed);
        let msg = json!({
            "id": id,
            "method": method,
            "params": params
        })
        .to_string();
        let _ = tx.send(msg);
        id
    };

    // Enable required CDP domains
    send_cdp("Runtime.enable", json!({}));
    send_cdp("Page.enable", json!({}));

    // Register secret-free binding from page -> Rust backend (bypasses WhatsApp CSP cleanly!)
    send_cdp("Runtime.addBinding", json!({ "name": BINDING_NAME }));

    // Ensure UI automatically re-injects on reload/navigation inside WebView2
    send_cdp(
        "Page.addScriptToEvaluateOnNewDocument",
        json!({ "source": INJECTED_BUNDLE }),
    );

    // Inject immediately into the already-loaded WhatsApp Web page
    send_cdp(
        "Runtime.evaluate",
        json!({
            "expression": INJECTED_BUNDLE,
            "awaitPromise": false,
            "returnByValue": false
        }),
    );

    state.connected.store(true, Ordering::Relaxed);
    log_info("cdp", "Injected AI Assistant UI into WhatsApp Desktop WebView2.");

    // Periodically sync paused flag if toggled from system tray
    let mut last_paused = state.is_paused();
    let mut sync_interval = tokio::time::interval(Duration::from_millis(600));

    loop {
        tokio::select! {
            _ = sync_interval.tick() => {
                if state.should_shutdown() {
                    let _ = tx.send(json!({
                        "id": cmd_id.fetch_add(1, Ordering::Relaxed),
                        "method": "Runtime.evaluate",
                        "params": {
                            "expression": "window.__waAiUnmount && window.__waAiUnmount();",
                            "returnByValue": false
                        }
                    }).to_string());
                    break;
                }
                let paused = state.is_paused();
                if paused != last_paused {
                    last_paused = paused;
                    let expr = format!(
                        "window.__waAiSetPaused && window.__waAiSetPaused({});",
                        if paused { "true" } else { "false" }
                    );
                    let _ = tx.send(json!({
                        "id": cmd_id.fetch_add(1, Ordering::Relaxed),
                        "method": "Runtime.evaluate",
                        "params": { "expression": expr }
                    }).to_string());
                }
            }
            Some(outbound) = rx.recv() => {
                if let Err(err) = ws_write.send(Message::Text(outbound)).await {
                    return Err(anyhow!("WebSocket send error: {err}"));
                }
            }
            incoming = ws_read.next() => {
                match incoming {
                    Some(Ok(Message::Text(text))) => {
                        if let Ok(val) = serde_json::from_str::<Value>(&text) {
                            let method = val.get("method").and_then(|m| m.as_str()).unwrap_or("");
                            if method == "Runtime.bindingCalled" {
                                let name = val.pointer("/params/name").and_then(|v| v.as_str()).unwrap_or("");
                                if name == BINDING_NAME {
                                    if let Some(payload) = val.pointer("/params/payload").and_then(|v| v.as_str()) {
                                        let payload_owned = payload.to_string();
                                        let router_clone = router.clone();
                                        let tx_clone = tx.clone();
                                        let id_gen = cmd_id.clone();

                                        tokio::spawn(async move {
                                            let resp = router_clone.handle(&payload_owned).await;
                                            let resp_json = serde_json::to_string(&resp).unwrap_or_default();
                                            let expr = format!(
                                                "window.__waAiReceiveResponse && window.__waAiReceiveResponse({resp_json});"
                                            );
                                            let cmd = json!({
                                                "id": id_gen.fetch_add(1, Ordering::Relaxed),
                                                "method": "Runtime.evaluate",
                                                "params": {
                                                    "expression": expr,
                                                    "returnByValue": false
                                                }
                                            })
                                            .to_string();
                                            let _ = tx_clone.send(cmd);
                                        });
                                    }
                                }
                            } else if method == "Page.frameNavigated" {
                                // Only top-level frame navigations
                                let has_parent = val.pointer("/params/frame/parentId").is_some();
                                if !has_parent {
                                    let _ = tx.send(json!({
                                        "id": cmd_id.fetch_add(1, Ordering::Relaxed),
                                        "method": "Runtime.addBinding",
                                        "params": { "name": BINDING_NAME }
                                    }).to_string());
                                    let _ = tx.send(json!({
                                        "id": cmd_id.fetch_add(1, Ordering::Relaxed),
                                        "method": "Runtime.evaluate",
                                        "params": { "expression": INJECTED_BUNDLE }
                                    }).to_string());
                                }
                            }
                        }
                    }
                    Some(Ok(Message::Ping(p))) => {
                        let _ = ws_write.send(Message::Pong(p)).await;
                    }
                    Some(Ok(Message::Close(_))) | None => {
                        break;
                    }
                    Some(Err(err)) => {
                        log_error("cdp", &format!("WebSocket receive error: {err}"));
                        break;
                    }
                    _ => {}
                }
            }
        }
    }

    Ok(())
}
