//! Optional native PowerPoint / LibreOffice PPTX-to-PDF exporter (Option B).
//! When Microsoft PowerPoint or LibreOffice is installed on the host computer, Live Lyrics
//! exports imported `.pptx` files to pixel-exact PDFs locally (100% offline) and renders them
//! through the existing PDF slide pipeline. If neither is available or conversion fails,
//! the frontend transparently falls back to the built-in offline PPTX Canvas renderer (Option C).

use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{Duration, SystemTime, UNIX_EPOCH};

const MAX_INPUT_BYTES: usize = 60 * 1024 * 1024; // 60 MB
const CONVERT_TIMEOUT: Duration = Duration::from_secs(45);

static JOB_SEQ: AtomicU64 = AtomicU64::new(1);

struct TempDirGuard(PathBuf);

impl Drop for TempDirGuard {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}

fn unique_job_id() -> String {
    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis())
        .unwrap_or(0);
    let seq = JOB_SEQ.fetch_add(1, Ordering::Relaxed);
    format!("ll-pptx-{}-{ts}-{seq}", std::process::id())
}

fn find_in_path(names: &[&str]) -> Option<PathBuf> {
    let path_var = std::env::var_os("PATH")?;
    for dir in std::env::split_paths(&path_var) {
        for name in names {
            let candidate = dir.join(name);
            if candidate.is_file() {
                return Some(candidate);
            }
        }
    }
    None
}

fn find_libreoffice() -> Option<PathBuf> {
    #[cfg(target_os = "macos")]
    {
        let app_bin = PathBuf::from("/Applications/LibreOffice.app/Contents/MacOS/soffice");
        if app_bin.is_file() {
            return Some(app_bin);
        }
        return find_in_path(&["soffice", "libreoffice"]);
    }
    #[cfg(target_os = "windows")]
    {
        for env_key in ["ProgramFiles", "ProgramFiles(x86)"] {
            if let Some(root) = std::env::var_os(env_key) {
                let candidate = PathBuf::from(root)
                    .join("LibreOffice")
                    .join("program")
                    .join("soffice.exe");
                if candidate.is_file() {
                    return Some(candidate);
                }
            }
        }
        return find_in_path(&["soffice.exe", "soffice.com"]);
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        find_in_path(&["soffice", "libreoffice"])
    }
}

fn has_powerpoint() -> bool {
    #[cfg(target_os = "macos")]
    {
        Path::new("/Applications/Microsoft PowerPoint.app").exists()
    }
    #[cfg(target_os = "windows")]
    {
        for env_key in ["ProgramFiles", "ProgramFiles(x86)"] {
            if let Some(root) = std::env::var_os(env_key) {
                let base = PathBuf::from(root).join("Microsoft Office");
                for sub in [
                    "root/Office16/POWERPNT.EXE",
                    "Office16/POWERPNT.EXE",
                    "root/Office15/POWERPNT.EXE",
                    "Office15/POWERPNT.EXE",
                    "Office14/POWERPNT.EXE",
                ] {
                    if base.join(sub).is_file() {
                        return true;
                    }
                }
            }
        }
        find_in_path(&["POWERPNT.EXE"]).is_some()
    }
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        false
    }
}

/// Detects the preferred locally installed Office converter:
/// - Windows: Microsoft PowerPoint (COM, silent) -> LibreOffice
/// - macOS:   LibreOffice (headless, silent) -> Microsoft PowerPoint (AppleScript)
/// - Linux:   LibreOffice
pub fn detect_converter() -> Option<String> {
    #[cfg(target_os = "windows")]
    {
        if has_powerpoint() {
            return Some("powerpoint".to_string());
        }
        if find_libreoffice().is_some() {
            return Some("libreoffice".to_string());
        }
        None
    }
    #[cfg(target_os = "macos")]
    {
        if find_libreoffice().is_some() {
            return Some("libreoffice".to_string());
        }
        if has_powerpoint() {
            return Some("powerpoint".to_string());
        }
        None
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos")))]
    {
        if find_libreoffice().is_some() {
            Some("libreoffice".to_string())
        } else {
            None
        }
    }
}

fn convert_with_libreoffice(soffice: &Path, data: &[u8]) -> Result<Vec<u8>, String> {
    let dir = std::env::temp_dir().join(unique_job_id());
    fs::create_dir_all(&dir).map_err(|e| format!("Could not create temp dir: {e}"))?;
    let _guard = TempDirGuard(dir.clone());

    let profile_dir = dir.join("profile");
    fs::create_dir_all(&profile_dir).map_err(|e| format!("Could not create LibreOffice profile dir: {e}"))?;

    let in_path = dir.join("deck.pptx");
    let out_path = dir.join("deck.pdf");
    fs::write(&in_path, data).map_err(|e| format!("Could not write temp .pptx: {e}"))?;

    let profile_url = format!(
        "file:///{}",
        profile_dir.to_string_lossy().replace('\\', "/").trim_start_matches('/')
    );

    let mut cmd = Command::new(soffice);
    cmd.arg("--headless")
        .arg("--nologo")
        .arg("--norestore")
        .arg("--nodefault")
        .arg(format!("-env:UserInstallation={profile_url}"))
        .arg("--convert-to")
        .arg("pdf")
        .arg("--outdir")
        .arg(&dir)
        .arg(&in_path);

    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000); // CREATE_NO_WINDOW
    }

    let output = cmd
        .output()
        .map_err(|e| format!("Failed launching LibreOffice: {e}"))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("LibreOffice conversion failed: {}", stderr.trim()));
    }
    fs::read(&out_path).map_err(|e| format!("LibreOffice did not produce a PDF: {e}"))
}

#[cfg(target_os = "windows")]
fn convert_with_powerpoint(data: &[u8]) -> Result<Vec<u8>, String> {
    use std::os::windows::process::CommandExt;

    let dir = std::env::temp_dir().join(unique_job_id());
    fs::create_dir_all(&dir).map_err(|e| format!("Could not create temp dir: {e}"))?;
    let _guard = TempDirGuard(dir.clone());

    let in_path = dir.join("deck.pptx");
    let out_path = dir.join("deck.pdf");
    fs::write(&in_path, data).map_err(|e| format!("Could not write temp .pptx: {e}"))?;

    let script = r#"
param([string]$inFile, [string]$outFile)
$ErrorActionPreference = 'Stop'
$hadPpt = @(Get-Process -Name POWERPNT -ErrorAction SilentlyContinue).Count -gt 0
$ppt = New-Object -ComObject PowerPoint.Application
$pres = $null
try {
  $pres = $ppt.Presentations.Open($inFile, $true, $false, $false)
  $pres.SaveAs($outFile, 32)
} finally {
  if ($pres -ne $null) { $pres.Close() }
  if (-not $hadPpt -and $ppt.Presentations.Count -eq 0) { $ppt.Quit() }
}
"#;

    let output = Command::new("powershell")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-Command",
            script,
            "-inFile",
            &in_path.to_string_lossy(),
            "-outFile",
            &out_path.to_string_lossy(),
        ])
        .creation_flags(0x08000000) // CREATE_NO_WINDOW
        .output()
        .map_err(|e| format!("Failed launching PowerPoint COM script: {e}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("PowerPoint export failed: {}", stderr.trim()));
    }
    fs::read(&out_path).map_err(|e| format!("PowerPoint did not produce a PDF: {e}"))
}

#[cfg(target_os = "macos")]
fn convert_with_powerpoint(data: &[u8]) -> Result<Vec<u8>, String> {
    // Prefer Microsoft's official Office sandbox group container so macOS PowerPoint does not
    // prompt with a "Grant File Access" dialog on every imported presentation.
    let office_group = std::env::var_os("HOME")
        .map(|h| PathBuf::from(h).join("Library/Group Containers/UBF8T346G9.Office"))
        .filter(|p| p.is_dir());

    let dir = office_group
        .unwrap_or_else(std::env::temp_dir)
        .join("LiveLyricsTemp")
        .join(unique_job_id());
    fs::create_dir_all(&dir).map_err(|e| format!("Could not create temp dir: {e}"))?;
    let _guard = TempDirGuard(dir.clone());

    let in_path = dir.join("deck.pptx");
    let out_path = dir.join("deck.pdf");
    fs::write(&in_path, data).map_err(|e| format!("Could not write temp .pptx: {e}"))?;

    let script = r#"
on run argv
  set inPath to item 1 of argv
  set outPath to item 2 of argv
  set wasRunning to application "Microsoft PowerPoint" is running
  tell application "Microsoft PowerPoint"
    open POSIX file inPath
    set activePres to active presentation
    save activePres in POSIX file outPath as save as PDF
    close activePres saving no
    if not wasRunning then quit
  end tell
end run
"#;

    let output = Command::new("osascript")
        .arg("-e")
        .arg(script)
        .arg(in_path.to_string_lossy().as_ref())
        .arg(out_path.to_string_lossy().as_ref())
        .output()
        .map_err(|e| format!("Failed running AppleScript for PowerPoint: {e}"))?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!("PowerPoint for Mac export failed: {}", stderr.trim()));
    }
    fs::read(&out_path).map_err(|e| format!("PowerPoint for Mac did not produce a PDF: {e}"))
}

#[cfg(not(any(target_os = "windows", target_os = "macos")))]
fn convert_with_powerpoint(_data: &[u8]) -> Result<Vec<u8>, String> {
    Err("Microsoft PowerPoint is not available on this OS.".to_string())
}

fn convert_blocking(data: Vec<u8>) -> Result<Vec<u8>, String> {
    if data.len() > MAX_INPUT_BYTES {
        return Err("PPTX exceeds the 60 MB conversion limit.".to_string());
    }
    match detect_converter().as_deref() {
        Some("powerpoint") => {
            if let Ok(pdf) = convert_with_powerpoint(&data) {
                return Ok(pdf);
            }
            if let Some(soffice) = find_libreoffice() {
                return convert_with_libreoffice(&soffice, &data);
            }
            Err("PowerPoint conversion failed.".to_string())
        }
        Some("libreoffice") => {
            if let Some(soffice) = find_libreoffice() {
                if let Ok(pdf) = convert_with_libreoffice(&soffice, &data) {
                    return Ok(pdf);
                }
            }
            if has_powerpoint() {
                return convert_with_powerpoint(&data);
            }
            Err("LibreOffice conversion failed.".to_string())
        }
        _ => Err("No local PowerPoint or LibreOffice installation found.".to_string()),
    }
}

/// Converts a `.pptx` buffer into a PDF buffer via locally installed PowerPoint or LibreOffice.
pub async fn convert_pptx_to_pdf(data: Vec<u8>) -> Result<Vec<u8>, String> {
    let task = tokio::task::spawn_blocking(move || convert_blocking(data));
    match tokio::time::timeout(CONVERT_TIMEOUT, task).await {
        Ok(Ok(res)) => res,
        Ok(Err(e)) => Err(format!("Office conversion worker failed: {e}")),
        Err(_) => Err("Office conversion timed out after 45 seconds.".to_string()),
    }
}
