use std::fs;
use std::path::PathBuf;
use std::time::Duration;

use anyhow::{anyhow, Context, Result};
use reqwest::header::{HeaderMap, HeaderValue, ACCEPT, AUTHORIZATION, USER_AGENT};
use reqwest::Client;
use serde::Deserialize;

use crate::config::UpdateCheckResult;
use crate::credentials;
use crate::logging::log_info;

const ASSET_NAME: &str = "wa-ai-assistant-windows-x64.zip";

#[derive(Debug, Deserialize)]
struct GitHubAsset {
    name: String,
    url: String,
    browser_download_url: String,
    size: u64,
}

#[derive(Debug, Deserialize)]
struct GitHubRelease {
    tag_name: String,
    html_url: String,
    #[serde(default)]
    body: String,
    #[serde(default)]
    assets: Vec<GitHubAsset>,
}

fn validate_repo(raw: &str) -> Result<String> {
    let trimmed = raw
        .trim()
        .trim_start_matches("https://github.com/")
        .trim_start_matches("http://github.com/")
        .trim_end_matches(".git")
        .trim_matches('/');
    let parts: Vec<&str> = trimmed.split('/').collect();
    if parts.len() != 2 || parts[0].is_empty() || parts[1].is_empty() {
        return Err(anyhow!(
            "Invalid GitHub repository format. Use 'owner/repo' (for example: ahzem/wa-ai-assistant)."
        ));
    }
    if trimmed.contains(char::is_whitespace) {
        return Err(anyhow!("GitHub repository name cannot contain spaces."));
    }
    Ok(trimmed.to_string())
}

fn parse_semver(raw: &str) -> (u64, u64, u64) {
    let cleaned = raw
        .trim()
        .trim_start_matches('v')
        .trim_start_matches('V')
        .split(['-', '+'])
        .next()
        .unwrap_or("0.0.0");
    let mut it = cleaned.split('.').map(|s| s.parse::<u64>().unwrap_or(0));
    (
        it.next().unwrap_or(0),
        it.next().unwrap_or(0),
        it.next().unwrap_or(0),
    )
}

pub fn is_newer_version(current: &str, latest: &str) -> bool {
    parse_semver(latest) > parse_semver(current)
}

fn build_headers(accept_octet: bool) -> Result<(Client, HeaderMap, bool)> {
    let mut headers = HeaderMap::new();
    headers.insert(USER_AGENT, HeaderValue::from_static("WaAiAssistant-Updater"));
    headers.insert(
        ACCEPT,
        HeaderValue::from_static(if accept_octet {
            "application/octet-stream"
        } else {
            "application/vnd.github+json"
        }),
    );

    let mut has_token = false;
    if let Some(tok) = credentials::get_github_token() {
        if let Ok(hv) = HeaderValue::from_str(&format!("Bearer {}", tok.value)) {
            headers.insert(AUTHORIZATION, hv);
            has_token = true;
        }
    }

    let client = Client::builder()
        .timeout(Duration::from_secs(60))
        .build()?;
    Ok((client, headers, has_token))
}

async fn fetch_latest_release(repo: &str) -> Result<(GitHubRelease, bool)> {
    let clean_repo = validate_repo(repo)?;
    let (client, headers, has_token) = build_headers(false)?;
    let url = format!("https://api.github.com/repos/{clean_repo}/releases/latest");

    let resp = client
        .get(&url)
        .headers(headers)
        .timeout(Duration::from_secs(15))
        .send()
        .await
        .context("Could not reach GitHub API. Check your internet connection.")?;

    let status = resp.status();
    if status.as_u16() == 404 {
        if has_token {
            return Err(anyhow!(
                "No release found for '{clean_repo}' (404). Make sure a v* tag release is published and your token has Contents: Read permission."
            ));
        }
        return Err(anyhow!(
            "Repository or release not found (404). If '{clean_repo}' is private, add a read-only GitHub token (Contents: Read) below."
        ));
    }
    if status.as_u16() == 401 || status.as_u16() == 403 {
        return Err(anyhow!(
            "GitHub rejected the request ({}). Verify your GitHub token (Contents: Read) or wait if rate-limited.",
            status.as_u16()
        ));
    }
    if !status.is_success() {
        return Err(anyhow!("GitHub API returned HTTP {}.", status.as_u16()));
    }

    let rel: GitHubRelease = resp.json().await.context("Invalid GitHub Release JSON.")?;
    Ok((rel, has_token))
}

pub async fn check_for_update(repo: &str) -> Result<UpdateCheckResult> {
    let current = env!("CARGO_PKG_VERSION").to_string();
    let (rel, _) = fetch_latest_release(repo).await?;
    let latest_clean = rel.tag_name.trim_start_matches(['v', 'V']).to_string();
    let asset = rel.assets.iter().find(|a| a.name == ASSET_NAME);

    let notes = rel
        .body
        .lines()
        .take(8)
        .collect::<Vec<_>>()
        .join("\n")
        .trim()
        .to_string();

    Ok(UpdateCheckResult {
        update_available: is_newer_version(&current, &rel.tag_name),
        current_version: current,
        latest_version: latest_clean,
        asset_found: asset.is_some(),
        asset_size_bytes: asset.map(|a| a.size).unwrap_or(0),
        release_notes: notes,
        html_url: rel.html_url,
    })
}

/// Downloads the latest release ZIP, extracts it, verifies the new exe, and spawns
/// a detached PowerShell swapper that replaces the running binary after this process exits.
/// Never touches `%LOCALAPPDATA%\WaAiAssistant\assistant.db` or Windows Credential Manager!
pub async fn download_and_schedule_update(repo: &str) -> Result<String> {
    let (rel, has_token) = fetch_latest_release(repo).await?;
    let asset = rel
        .assets
        .iter()
        .find(|a| a.name == ASSET_NAME)
        .ok_or_else(|| anyhow!("Release {} does not contain {ASSET_NAME}.", rel.tag_name))?;

    let (client, headers, _) = build_headers(has_token)?;
    let download_url = if has_token {
        &asset.url
    } else {
        &asset.browser_download_url
    };

    log_info(
        "updater",
        &format!("Downloading release {} ({} bytes)", rel.tag_name, asset.size),
    );

    let resp = client
        .get(download_url)
        .headers(headers)
        .send()
        .await
        .context("Failed to download release ZIP from GitHub.")?;

    if !resp.status().is_success() {
        return Err(anyhow!(
            "Failed to download update asset (HTTP {}).",
            resp.status().as_u16()
        ));
    }

    let bytes = resp.bytes().await.context("Failed reading update payload.")?;
    if bytes.len() < 100_000 {
        return Err(anyhow!("Downloaded update file looks incomplete/corrupt."));
    }

    let stage_dir: PathBuf = std::env::temp_dir().join("wa-ai-assistant-selfupdate");
    let _ = fs::remove_dir_all(&stage_dir);
    fs::create_dir_all(&stage_dir)?;
    let zip_path = stage_dir.join(ASSET_NAME);
    let extract_dir = stage_dir.join("extracted");
    fs::write(&zip_path, &bytes)?;

    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        const CREATE_NO_WINDOW: u32 = 0x0800_0000;

        // Extract ZIP using built-in Windows PowerShell Expand-Archive
        let expand_cmd = format!(
            "Expand-Archive -Path '{}' -DestinationPath '{}' -Force",
            zip_path.display().to_string().replace('\'', "''"),
            extract_dir.display().to_string().replace('\'', "''")
        );
        let status = std::process::Command::new("powershell.exe")
            .args(["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", &expand_cmd])
            .creation_flags(CREATE_NO_WINDOW)
            .status()
            .context("Failed to extract update ZIP.")?;
        if !status.success() {
            return Err(anyhow!("Could not extract downloaded update ZIP."));
        }

        let new_exe = extract_dir.join("wa-ai-assistant.exe");
        if !new_exe.exists() || fs::metadata(&new_exe)?.len() < 100_000 {
            return Err(anyhow!("Extracted package is missing a valid wa-ai-assistant.exe."));
        }

        let current_exe = std::env::current_exe().context("Cannot locate current executable.")?;
        let install_dir = current_exe
            .parent()
            .ok_or_else(|| anyhow!("Cannot resolve install directory."))?
            .to_path_buf();
        let pid = std::process::id();

        let swapper_path = stage_dir.join("apply-update.ps1");
        let swapper_script = format!(
            r#"$ErrorActionPreference = 'Stop'
$targetPid = {pid}
$installDir = '{install_dir}'
$targetExe = '{target_exe}'
$extractDir = '{extract_dir}'
$newExe = Join-Path $extractDir 'wa-ai-assistant.exe'
$backupExe = "$targetExe.bak"

# Wait for current process to exit cleanly
for ($i = 0; $i -lt 40; $i++) {{
    if (-not (Get-Process -Id $targetPid -ErrorAction SilentlyContinue)) {{ break }}
    Start-Sleep -Milliseconds 250
}}
Start-Sleep -Milliseconds 400

try {{
    if (Test-Path $targetExe) {{ Copy-Item $targetExe $backupExe -Force }}
    Copy-Item $newExe $targetExe -Force
    $scriptsSrc = Join-Path $extractDir 'scripts'
    if (Test-Path $scriptsSrc) {{
        $scriptsDst = Join-Path $installDir 'scripts'
        New-Item -ItemType Directory -Force -Path $scriptsDst | Out-Null
        Copy-Item (Join-Path $scriptsSrc '*.ps1') $scriptsDst -Force
    }}
    foreach ($bat in @('INSTALL.bat','UPDATE.bat','UPDATE-FROM-GITHUB.bat','CHECK-STATUS.bat','UNINSTALL.bat')) {{
        $b = Join-Path $extractDir $bat
        if (Test-Path $b) {{ Copy-Item $b $installDir -Force }}
    }}
}} catch {{
    if (Test-Path $backupExe) {{ Copy-Item $backupExe $targetExe -Force }}
}}

Start-Process -FilePath $targetExe -WorkingDirectory $installDir
Start-Sleep -Seconds 2
Remove-Item '{stage_dir}' -Recurse -Force -ErrorAction SilentlyContinue
"#,
            pid = pid,
            install_dir = install_dir.display().to_string().replace('\'', "''"),
            target_exe = current_exe.display().to_string().replace('\'', "''"),
            extract_dir = extract_dir.display().to_string().replace('\'', "''"),
            stage_dir = stage_dir.display().to_string().replace('\'', "''"),
        );

        fs::write(&swapper_path, swapper_script)?;

        std::process::Command::new("powershell.exe")
            .args([
                "-NoProfile",
                "-ExecutionPolicy",
                "Bypass",
                "-File",
                &swapper_path.to_string_lossy(),
            ])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .context("Failed to launch updater swapper process.")?;

        log_info(
            "updater",
            &format!("Scheduled in-place restart to version {}", rel.tag_name),
        );
        Ok(rel.tag_name)
    }

    #[cfg(not(windows))]
    {
        Err(anyhow!("In-place auto-update is supported on Windows only."))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn semver_comparison_handles_v_prefix() {
        assert!(is_newer_version("0.1.0", "v0.2.0"));
        assert!(is_newer_version("0.1.0", "0.1.1"));
        assert!(is_newer_version("0.9.9", "1.0.0"));
        assert!(!is_newer_version("0.2.0", "v0.2.0"));
        assert!(!is_newer_version("0.3.0", "v0.2.9"));
    }

    #[test]
    fn validate_repo_normalizes_urls() {
        assert_eq!(validate_repo("ahzem/wa-ai-assistant").unwrap(), "ahzem/wa-ai-assistant");
        assert_eq!(
            validate_repo("https://github.com/ahzem/wa-ai-assistant.git").unwrap(),
            "ahzem/wa-ai-assistant"
        );
        assert!(validate_repo("not-a-repo").is_err());
    }
}
