//! Optional direct HTTPS client for a user-configured ChurchTools instance.
//! Bypasses browser CORS while keeping the Login Token strictly on the user's machine
//! and restricted to the configured HTTPS host.

use std::collections::HashSet;
use std::time::Duration;
use reqwest::Url;

const MAX_JSON_BYTES: usize = 10 * 1024 * 1024; // 10 MB
const MAX_FILE_BYTES: usize = 60 * 1024 * 1024; // 60 MB
const MAX_REDIRECTS: usize = 8;

fn parse_base_url(base_url: &str) -> Result<Url, String> {
    let trimmed = base_url.trim().trim_end_matches('/');
    let with_scheme = if trimmed.starts_with("https://") || trimmed.starts_with("http://") {
        trimmed.to_string()
    } else {
        format!("https://{trimmed}")
    };
    let url = Url::parse(&with_scheme).map_err(|e| format!("Invalid ChurchTools URL: {e}"))?;
    if url.scheme() != "https" {
        return Err("ChurchTools URL must use https://".to_string());
    }
    if url.host_str().is_none() {
        return Err("ChurchTools URL is missing a hostname".to_string());
    }
    Ok(url)
}

fn same_origin(a: &Url, b: &Url) -> bool {
    a.scheme() == b.scheme()
        && a.host_str() == b.host_str()
        && a.port_or_known_default() == b.port_or_known_default()
}

fn build_client() -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .timeout(Duration::from_secs(45))
        .user_agent("LiveLyrics/Desktop")
        .cookie_store(true)
        .redirect(reqwest::redirect::Policy::none())
        .build()
        .map_err(|e| format!("Could not initialize HTTP client: {e}"))
}

fn format_status_error(status: reqwest::StatusCode, body: &str) -> String {
    if status == reqwest::StatusCode::UNAUTHORIZED || status == reqwest::StatusCode::FORBIDDEN {
        return format!("ChurchTools rejected the Login Token (HTTP {}). Check token & permissions.", status.as_u16());
    }
    let snippet = body.trim().chars().take(180).collect::<String>();
    if snippet.is_empty() {
        format!("ChurchTools returned HTTP {}", status.as_u16())
    } else {
        format!("ChurchTools returned HTTP {}: {}", status.as_u16(), snippet)
    }
}

/// Sends an authenticated GET request to `<base_url><path>` and returns the response body text.
pub async fn get_json(base_url: &str, token: &str, path: &str) -> Result<String, String> {
    let base = parse_base_url(base_url)?;
    let token = token.trim();
    if token.is_empty() {
        return Err("ChurchTools Login Token is required.".to_string());
    }
    if !path.starts_with("/api/") {
        return Err("ChurchTools API path must start with /api/".to_string());
    }
    let full = format!("{}{}", base.as_str().trim_end_matches('/'), path);
    let target = Url::parse(&full).map_err(|e| format!("Invalid request path: {e}"))?;
    if !same_origin(&target, &base) {
        return Err("Request host mismatch.".to_string());
    }

    let client = build_client()?;
    let resp = client
        .get(target)
        .header("Authorization", format!("Login {token}"))
        .header("Accept", "application/json")
        .send()
        .await
        .map_err(|e| format!("Could not reach ChurchTools: {e}"))?;

    let status = resp.status();
    let bytes = resp.bytes().await.map_err(|e| format!("Failed reading ChurchTools response: {e}"))?;
    if bytes.len() > MAX_JSON_BYTES {
        return Err("ChurchTools response is too large.".to_string());
    }
    let text = String::from_utf8_lossy(&bytes).into_owned();
    if !status.is_success() {
        return Err(format_status_error(status, &text));
    }
    Ok(text)
}

fn looks_like_login_url(url: &Url) -> bool {
    let path = url.path().to_ascii_lowercase();
    let query = url.query().unwrap_or("").to_ascii_lowercase();
    path.contains("/login") || query.contains("q=login")
}

/// Downloads a file from ChurchTools.
///
/// ChurchTools file download URLs (`?q=churchdb/filedownload...` or `/files/...`) often validate
/// the PHP session cookie rather than only the `Authorization: Login` header. We therefore:
/// 1. Warm up a session cookie via `GET /api/whoami` on a cookie-enabled client.
/// 2. Request the file URL with both the session cookie and `Authorization: Login` (same origin only).
/// 3. Follow up to `MAX_REDIRECTS` manually so the Login Token is never sent to third-party hosts.
pub async fn download_file(base_url: &str, token: &str, file_url: &str) -> Result<Vec<u8>, String> {
    let base = parse_base_url(base_url)?;
    let token = token.trim();
    if token.is_empty() {
        return Err("ChurchTools Login Token is required.".to_string());
    }

    let trimmed_url = file_url.trim();
    let target = if trimmed_url.starts_with("https://") || trimmed_url.starts_with("http://") {
        Url::parse(trimmed_url).map_err(|e| format!("Invalid file URL: {e}"))?
    } else {
        base.join(trimmed_url).map_err(|e| format!("Invalid file URL: {e}"))?
    };

    if target.scheme() != "https" {
        return Err("File download URL must use https://".to_string());
    }
    if !same_origin(&target, &base) {
        return Err("Refusing to download from a different host than the configured ChurchTools server.".to_string());
    }

    let client = build_client()?;

    // Step 1: Establish a ChurchTools session cookie via /api/whoami using the Login Token.
    let whoami_url = base
        .join("/api/whoami")
        .map_err(|e| format!("Invalid ChurchTools base URL: {e}"))?;
    let whoami_resp = client
        .get(whoami_url)
        .header("Authorization", format!("Login {token}"))
        .header("Accept", "application/json")
        .send()
        .await
        .map_err(|e| format!("Could not authenticate with ChurchTools: {e}"))?;
    if !whoami_resp.status().is_success() {
        let status = whoami_resp.status();
        let body = whoami_resp.text().await.unwrap_or_default();
        return Err(format_status_error(status, &body));
    }
    // Consume response body so the connection/cookies are cleanly finalized.
    let _ = whoami_resp.bytes().await;

    // Step 2: Follow redirects manually (never forwarding Authorization to third-party hosts).
    let mut current = target;
    let mut visited = HashSet::new();
    for _ in 0..=MAX_REDIRECTS {
        visited.insert(current.as_str().to_string());
        let mut req = client.get(current.clone());
        if same_origin(&current, &base) {
            req = req.header("Authorization", format!("Login {token}"));
        }
        let resp = req
            .send()
            .await
            .map_err(|e| format!("Could not download file from ChurchTools: {e}"))?;
        let status = resp.status();

        if status.is_redirection() {
            if let Some(loc) = resp.headers().get(reqwest::header::LOCATION).and_then(|v| v.to_str().ok()) {
                let next = current.join(loc).map_err(|e| format!("Invalid redirect URL: {e}"))?;
                if next.scheme() != "https" {
                    return Err("Refusing insecure HTTP redirect during file download.".to_string());
                }
                if same_origin(&next, &base) && looks_like_login_url(&next) {
                    return Err(
                        "ChurchTools redirected the file download to the login page. Please check that your Login Token has permission to view/download song and event files.".to_string(),
                    );
                }
                if visited.contains(next.as_str()) {
                    return Err(format!(
                        "ChurchTools redirect loop while downloading file ({}). Please check file permissions for your Login Token.",
                        next.path()
                    ));
                }
                current = next;
                continue;
            }
        }

        if !status.is_success() {
            let body = resp.text().await.unwrap_or_default();
            return Err(format_status_error(status, &body));
        }

        let content_type = resp
            .headers()
            .get(reqwest::header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok())
            .unwrap_or("")
            .to_ascii_lowercase();
        if content_type.starts_with("text/html") {
            return Err(
                "ChurchTools returned an HTML page instead of the file (likely missing file permissions or login required).".to_string(),
            );
        }

        if let Some(len) = resp.content_length() {
            if len as usize > MAX_FILE_BYTES {
                return Err("File exceeds the 60 MB download limit.".to_string());
            }
        }
        let bytes = resp
            .bytes()
            .await
            .map_err(|e| format!("Failed reading downloaded file: {e}"))?;
        if bytes.len() > MAX_FILE_BYTES {
            return Err("File exceeds the 60 MB download limit.".to_string());
        }
        return Ok(bytes.to_vec());
    }

    Err(format!(
        "Too many redirects while downloading file from ChurchTools (last path: {}).",
        current.path()
    ))
}
