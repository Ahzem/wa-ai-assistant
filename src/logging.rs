use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};

use chrono::Utc;

static LOG_PATH: OnceLock<PathBuf> = OnceLock::new();
static LOG_MUTEX: Mutex<()> = Mutex::new(());

/// Base application data directory under `%LOCALAPPDATA%\WaAiAssistant`.
pub fn app_data_dir() -> PathBuf {
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        PathBuf::from(local).join("WaAiAssistant")
    } else if let Ok(home) = std::env::var("USERPROFILE") {
        PathBuf::from(home).join(".wa-ai-assistant")
    } else {
        PathBuf::from(".wa-ai-assistant")
    }
}

pub fn logs_dir() -> PathBuf {
    app_data_dir().join("logs")
}

pub fn init_logging() {
    let dir = logs_dir();
    let _ = fs::create_dir_all(&dir);
    let log_file = dir.join("assistant.log");

    // Rotate if log exceeds 2 MB
    if let Ok(meta) = fs::metadata(&log_file) {
        if meta.len() > 2 * 1024 * 1024 {
            let rotated = dir.join("assistant.old.log");
            let _ = fs::rename(&log_file, rotated);
        }
    }

    let _ = LOG_PATH.set(log_file);
    log_info(
        "startup",
        "WaAiAssistant logger initialized (privacy mode: no message text recorded)",
    );
}

fn write_line(level: &str, component: &str, message: &str) {
    let ts = Utc::now().format("%Y-%m-%dT%H:%M:%S%.3fZ");
    let line = format!("[{ts}] [{level}] [{component}] {message}\n");

    if let Ok(_guard) = LOG_MUTEX.lock() {
        if let Some(path) = LOG_PATH.get() {
            if let Ok(mut f) = OpenOptions::new().create(true).append(true).open(path) {
                let _ = f.write_all(line.as_bytes());
            }
        }
    }

    let _ = std::io::stderr().write_all(line.as_bytes());
}

pub fn log_info(component: &str, message: &str) {
    write_line("INFO", component, message);
}

pub fn log_warn(component: &str, message: &str) {
    write_line("WARN", component, message);
}

pub fn log_error(component: &str, message: &str) {
    write_line("ERROR", component, message);
}
