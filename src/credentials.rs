use anyhow::{anyhow, Result};

use crate::config::ApiKeyStatus;

#[cfg(windows)]
const CRED_TARGET: &str = "WaAiAssistant/GeminiApiKey";
#[cfg(windows)]
const CRED_USER: &str = "GeminiAPI";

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
    if let Some(key) = read_from_cred_manager() {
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
    write_to_cred_manager(trimmed)
}

/// Removes the stored Gemini API key from Windows Credential Manager.
pub fn delete_api_key() -> Result<()> {
    delete_from_cred_manager()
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
fn read_from_cred_manager() -> Option<String> {
    use std::ptr;
    use windows_sys::Win32::Security::Credentials::{
        CredFree, CredReadW, CREDENTIALW, CRED_TYPE_GENERIC,
    };

    let target = to_wide_null(CRED_TARGET);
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
fn write_to_cred_manager(secret: &str) -> Result<()> {
    use std::ptr;
    use windows_sys::Win32::Security::Credentials::{
        CredWriteW, CREDENTIALW, CRED_PERSIST_LOCAL_MACHINE, CRED_TYPE_GENERIC,
    };

    let mut target = to_wide_null(CRED_TARGET);
    let mut user = to_wide_null(CRED_USER);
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
    // Best-effort scrub of in-memory copy
    for b in &mut blob {
        unsafe { ptr::write_volatile(b, 0) };
    }

    if ok == 0 {
        let err = std::io::Error::last_os_error();
        return Err(anyhow!(
            "Failed to save API key to Windows Credential Manager: {err}"
        ));
    }

    Ok(())
}

#[cfg(windows)]
fn delete_from_cred_manager() -> Result<()> {
    use windows_sys::Win32::Foundation::ERROR_NOT_FOUND;
    use windows_sys::Win32::Security::Credentials::{CredDeleteW, CRED_TYPE_GENERIC};

    let target = to_wide_null(CRED_TARGET);
    let ok = unsafe { CredDeleteW(target.as_ptr(), CRED_TYPE_GENERIC, 0) };
    if ok == 0 {
        let err = std::io::Error::last_os_error();
        if err.raw_os_error() == Some(ERROR_NOT_FOUND as i32) {
            return Ok(());
        }
        return Err(anyhow!(
            "Failed to remove API key from Windows Credential Manager: {err}"
        ));
    }
    Ok(())
}

#[cfg(not(windows))]
fn read_from_cred_manager() -> Option<String> {
    None
}

#[cfg(not(windows))]
fn write_to_cred_manager(_secret: &str) -> Result<()> {
    Err(anyhow!(
        "Windows Credential Manager is only available on Windows."
    ))
}

#[cfg(not(windows))]
fn delete_from_cred_manager() -> Result<()> {
    Ok(())
}
