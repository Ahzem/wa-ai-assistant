use anyhow::{anyhow, Result};

use crate::config::ApiKeyStatus;

#[cfg(windows)]
const GEMINI_CRED_TARGET: &str = "WaAiAssistant/GeminiApiKey";
#[cfg(windows)]
const GEMINI_CRED_USER: &str = "GeminiAPI";

#[cfg(windows)]
const GITHUB_CRED_TARGET: &str = "WaAiAssistant/GitHubToken";
#[cfg(windows)]
const GITHUB_CRED_USER: &str = "GitHubToken";

#[derive(Debug, Clone)]
pub struct SecretKey {
    pub value: String,
    pub source: &'static str,
}

/// Returns whether a Gemini API key is configured and where it comes from,
/// without ever exposing the secret value.
pub fn api_key_status() -> ApiKeyStatus {
    match get_api_key() {
        Some(secret) => ApiKeyStatus {
            configured: true,
            source: secret.source.to_string(),
        },
        None => ApiKeyStatus {
            configured: false,
            source: "none".to_string(),
        },
    }
}

/// Retrieves the Gemini API key securely:
/// 1. Windows Credential Manager (`WaAiAssistant/GeminiApiKey`)
/// 2. `GEMINI_API_KEY` environment variable fallback (read-only)
pub fn get_api_key() -> Option<SecretKey> {
    #[cfg(windows)]
    if let Some(key) = read_from_cred_manager(GEMINI_CRED_TARGET) {
        let trimmed = key.trim().to_string();
        if !trimmed.is_empty() {
            return Some(SecretKey {
                value: trimmed,
                source: "credential_manager",
            });
        }
    }

    if let Ok(env_key) = std::env::var("GEMINI_API_KEY") {
        let trimmed = env_key.trim().to_string();
        if !trimmed.is_empty() {
            return Some(SecretKey {
                value: trimmed,
                source: "env",
            });
        }
    }

    None
}

/// Stores the Gemini API key inside Windows Credential Manager.
pub fn set_api_key(raw_key: &str) -> Result<()> {
    let trimmed = raw_key.trim();
    if trimmed.is_empty() {
        return Err(anyhow!("API key cannot be empty."));
    }
    if trimmed.len() < 16 {
        return Err(anyhow!("That does not look like a valid Google Gemini API key."));
    }
    #[cfg(windows)]
    {
        write_to_cred_manager(GEMINI_CRED_TARGET, GEMINI_CRED_USER, trimmed)
    }
    #[cfg(not(windows))]
    {
        Err(anyhow!("Windows Credential Manager is only available on Windows."))
    }
}

/// Removes the stored Gemini API key from Windows Credential Manager.
pub fn delete_api_key() -> Result<()> {
    #[cfg(windows)]
    {
        delete_from_cred_manager(GEMINI_CRED_TARGET)
    }
    #[cfg(not(windows))]
    {
        Ok(())
    }
}

/// Returns whether an optional GitHub read-only token is configured (needed only for private repos).
pub fn github_token_status() -> ApiKeyStatus {
    match get_github_token() {
        Some(secret) => ApiKeyStatus {
            configured: true,
            source: secret.source.to_string(),
        },
        None => ApiKeyStatus {
            configured: false,
            source: "none".to_string(),
        },
    }
}

pub fn get_github_token() -> Option<SecretKey> {
    #[cfg(windows)]
    if let Some(tok) = read_from_cred_manager(GITHUB_CRED_TARGET) {
        let trimmed = tok.trim().to_string();
        if !trimmed.is_empty() {
            return Some(SecretKey {
                value: trimmed,
                source: "credential_manager",
            });
        }
    }

    if let Ok(env_tok) = std::env::var("GITHUB_TOKEN") {
        let trimmed = env_tok.trim().to_string();
        if !trimmed.is_empty() {
            return Some(SecretKey {
                value: trimmed,
                source: "env",
            });
        }
    }

    None
}

pub fn set_github_token(raw_token: &str) -> Result<()> {
    let trimmed = raw_token.trim();
    if trimmed.len() < 12 {
        return Err(anyhow!("That does not look like a valid GitHub token."));
    }
    #[cfg(windows)]
    {
        write_to_cred_manager(GITHUB_CRED_TARGET, GITHUB_CRED_USER, trimmed)
    }
    #[cfg(not(windows))]
    {
        Err(anyhow!("Windows Credential Manager is only available on Windows."))
    }
}

pub fn delete_github_token() -> Result<()> {
    #[cfg(windows)]
    {
        delete_from_cred_manager(GITHUB_CRED_TARGET)
    }
    #[cfg(not(windows))]
    {
        Ok(())
    }
}

#[cfg(windows)]
fn to_wide_null(s: &str) -> Vec<u16> {
    use std::os::windows::ffi::OsStrExt;
    std::ffi::OsStr::new(s)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect()
}

#[cfg(windows)]
fn read_from_cred_manager(target_name: &str) -> Option<String> {
    use std::ptr;
    use windows_sys::Win32::Security::Credentials::{
        CredFree, CredReadW, CREDENTIALW, CRED_TYPE_GENERIC,
    };

    let target = to_wide_null(target_name);
    let mut cred_ptr: *mut CREDENTIALW = ptr::null_mut();

    let ok = unsafe { CredReadW(target.as_ptr(), CRED_TYPE_GENERIC, 0, &mut cred_ptr) };
    if ok == 0 || cred_ptr.is_null() {
        return None;
    }

    let result = unsafe {
        let cred = &*cred_ptr;
        if cred.CredentialBlob.is_null() || cred.CredentialBlobSize == 0 {
            None
        } else {
            let slice =
                std::slice::from_raw_parts(cred.CredentialBlob, cred.CredentialBlobSize as usize);
            String::from_utf8(slice.to_vec()).ok()
        }
    };

    unsafe {
        CredFree(cred_ptr as *const core::ffi::c_void);
    }

    result
}

#[cfg(windows)]
fn write_to_cred_manager(target_name: &str, user_name: &str, secret: &str) -> Result<()> {
    use std::ptr;
    use windows_sys::Win32::Security::Credentials::{
        CredWriteW, CREDENTIALW, CRED_PERSIST_LOCAL_MACHINE, CRED_TYPE_GENERIC,
    };

    let mut target = to_wide_null(target_name);
    let mut user = to_wide_null(user_name);
    let mut blob = secret.as_bytes().to_vec();

    let cred = CREDENTIALW {
        Flags: 0,
        Type: CRED_TYPE_GENERIC,
        TargetName: target.as_mut_ptr(),
        Comment: ptr::null_mut(),
        LastWritten: windows_sys::Win32::Foundation::FILETIME {
            dwLowDateTime: 0,
            dwHighDateTime: 0,
        },
        CredentialBlobSize: blob.len() as u32,
        CredentialBlob: blob.as_mut_ptr(),
        Persist: CRED_PERSIST_LOCAL_MACHINE,
        AttributeCount: 0,
        Attributes: ptr::null_mut(),
        TargetAlias: ptr::null_mut(),
        UserName: user.as_mut_ptr(),
    };

    let ok = unsafe { CredWriteW(&cred, 0) };
    for b in &mut blob {
        unsafe { ptr::write_volatile(b, 0) };
    }

    if ok == 0 {
        let err = std::io::Error::last_os_error();
        return Err(anyhow!(
            "Failed to save secret to Windows Credential Manager: {err}"
        ));
    }

    Ok(())
}

#[cfg(windows)]
fn delete_from_cred_manager(target_name: &str) -> Result<()> {
    use windows_sys::Win32::Foundation::ERROR_NOT_FOUND;
    use windows_sys::Win32::Security::Credentials::{CredDeleteW, CRED_TYPE_GENERIC};

    let target = to_wide_null(target_name);
    let ok = unsafe { CredDeleteW(target.as_ptr(), CRED_TYPE_GENERIC, 0) };
    if ok == 0 {
        let err = std::io::Error::last_os_error();
        if err.raw_os_error() == Some(ERROR_NOT_FOUND as i32) {
            return Ok(());
        }
        return Err(anyhow!(
            "Failed to remove secret from Windows Credential Manager: {err}"
        ));
    }
    Ok(())
}
