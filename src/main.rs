#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod cdp;
mod config;
mod credentials;
mod gemini;
mod logging;
mod rpc;
mod store;
mod tray;
mod updater;

use anyhow::Result;
use cdp::{find_whatsapp_target, run_cdp_supervisor, CdpState};
use gemini::GeminiClient;
use logging::{init_logging, log_error, log_info};
use rpc::RpcRouter;
use store::Store;

fn print_help() {
    println!(
        "WhatsApp AI Translator & Communication Assistant v{}\n\
         Usage:\n\
           wa-ai-assistant.exe              Start system-tray daemon and attach to WhatsApp Desktop\n\
           wa-ai-assistant.exe --headless   Run in foreground without tray icon (Ctrl+C to exit)\n\
           wa-ai-assistant.exe --check-cdp  Check if WhatsApp Desktop WebView2 CDP port is reachable\n\
           wa-ai-assistant.exe --help       Show this help message",
        env!("CARGO_PKG_VERSION")
    );
}

#[cfg(windows)]
fn acquire_single_instance_mutex() -> Option<windows_sys::Win32::Foundation::HANDLE> {
    use std::ffi::OsStr;
    use std::os::windows::ffi::OsStrExt;
    use windows_sys::Win32::Foundation::{GetLastError, ERROR_ALREADY_EXISTS};
    use windows_sys::Win32::System::Threading::CreateMutexW;

    let name: Vec<u16> = OsStr::new("Local\\WaAiAssistantSingleton")
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();
    let handle = unsafe { CreateMutexW(std::ptr::null(), 1, name.as_ptr()) };
    if handle.is_null() {
        return None;
    }
    if unsafe { GetLastError() } == ERROR_ALREADY_EXISTS {
        unsafe { windows_sys::Win32::Foundation::CloseHandle(handle) };
        return None;
    }
    Some(handle)
}

#[tokio::main]
async fn main() -> Result<()> {
    init_logging();

    let args: Vec<String> = std::env::args().skip(1).collect();
    if args.iter().any(|a| a == "--help" || a == "-h") {
        print_help();
        return Ok(());
    }

    #[cfg(windows)]
    let _singleton_guard = if !args.iter().any(|a| a == "--check-cdp") {
        match acquire_single_instance_mutex() {
            Some(h) => Some(h),
            None => {
                log_info("main", "Another instance of WaAiAssistant is already running; exiting.");
                return Ok(());
            }
        }
    } else {
        None
    };

    let store = Store::open_default()?;
    let gemini = GeminiClient::new(store.clone());
    let state = CdpState::new();
    let router = RpcRouter::new(store.clone(), gemini, state.clone());

    if args.iter().any(|a| a == "--check-cdp") {
        let port = store.load_settings()?.cdp_port;
        match find_whatsapp_target(port).await {
            Ok(Some(t)) => {
                println!(
                    "OK: Found WhatsApp WebView2 target on 127.0.0.1:{port} ({})",
                    t.url
                );
                return Ok(());
            }
            Ok(None) => {
                println!(
                    "WAITING: CDP port 127.0.0.1:{port} is open, but no WhatsApp page target found."
                );
                std::process::exit(2);
            }
            Err(e) => {
                println!(
                    "UNREACHABLE: 127.0.0.1:{port} ({e}). Run scripts/enable-cdp.ps1 once as Administrator and restart WhatsApp Desktop."
                );
                std::process::exit(1);
            }
        }
    }

    let headless = args.iter().any(|a| a == "--headless");

    // Spawn CDP supervision + RPC loop on Tokio runtime
    let sup_state = state.clone();
    let sup_handle = tokio::spawn(async move {
        run_cdp_supervisor(router, sup_state).await;
    });

    if headless {
        log_info("main", "Running in headless mode. Press Ctrl+C to quit.");
        if let Err(err) = tokio::signal::ctrl_c().await {
            log_error("main", &format!("Ctrl+C handler error: {err}"));
        }
        state.request_shutdown();
        let _ = sup_handle.await;
    } else {
        log_info("main", "Starting Windows system tray host.");
        // Win32 tray message loop runs on a dedicated OS thread / blocking task
        let tray_state = state.clone();
        tokio::task::spawn_blocking(move || {
            tray::run_tray_loop(tray_state);
        })
        .await
        .ok();
        state.request_shutdown();
        let _ = sup_handle.await;
    }

    log_info("main", "WhatsApp AI Assistant exited cleanly.");
    Ok(())
}
