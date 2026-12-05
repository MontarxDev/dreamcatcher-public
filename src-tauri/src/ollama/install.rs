//! Ollama install into DreamCatcher's own folder: preview, resumable download,
//! checksum, in-process unpack. No password and no system service.
//! `ensure_running` still starts an Ollama the writer installed themselves.

use super::allowlist::{
    host_arch, is_allowlisted_url, pinned_asset_url, pinned_checksum_url,
    tag_from_release_location, OllamaArch, LATEST_RELEASE_PREFIX, OLLAMA_BASE_URL, PKEXEC,
    SYSTEMCTL,
};
use super::{download, managed};
use super::detect::{detect, parse_tags_body};
use super::progress::emit_progress;
use crate::paths::{append_ollama_setup_log, ollama_install_cache_dir, ollama_setup_log_path};
use once_cell::sync::Lazy;
use parking_lot::Mutex;
use serde::Serialize;
use std::path::Path;
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;
use tauri::AppHandle;

static INSTALL_BUSY: AtomicBool = AtomicBool::new(false);
static CANCEL_REQUESTED: AtomicBool = AtomicBool::new(false);
/// Set true once download finishes and elevate begins — cancel becomes a no-op.
static PAST_DOWNLOAD: AtomicBool = AtomicBool::new(false);
static INSTALL_STATE: Lazy<Mutex<()>> = Lazy::new(|| Mutex::new(()));

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OllamaInstallPreview {
    pub arch: String,
    pub tarball_url: String,
    pub approx_tarball_bytes: u64,
    pub cache_dir: String,
    pub install_root_display: String,
    pub steps: Vec<String>,
    pub command_display: String,
    pub requires_admin: bool,
    pub notes: Vec<String>,
    pub missing_tools: Vec<String>,
    /// Bytes already downloaded by an earlier try (reused, not downloaded again).
    pub saved_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OllamaInstallOutcome {
    pub ok: bool,
    pub code: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OllamaEnsureOutcome {
    pub ok: bool,
    pub code: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OllamaCancelOutcome {
    pub ok: bool,
    pub code: String,
    pub message: String,
}

// ─── classify helpers (unit-tested) ─────────────────────────────────────────

/// Classify pkexec / elevate failures (mirror deps auth pattern).
pub fn classify_elevate_error(exit: Option<i32>, combined_lower: &str) -> String {
    if matches!(exit, Some(126) | Some(127))
        || combined_lower.contains("not authorized")
        || combined_lower.contains("dismissed")
        || (combined_lower.contains("authentication") && combined_lower.contains("cancel"))
        || (combined_lower.contains("polkit") && combined_lower.contains("cancel"))
        || combined_lower.contains("request dismissed")
    {
        return "auth_cancelled".into();
    }
    if combined_lower.contains("temporary failure resolving")
        || combined_lower.contains("failed to fetch")
        || combined_lower.contains("network is unreachable")
        || combined_lower.contains("could not resolve")
        || combined_lower.contains("connection refused") && combined_lower.contains("download")
    {
        return "network".into();
    }
    "extract_failed".into()
}

// ─── preview ────────────────────────────────────────────────────────────────

/// Room needed to unpack the engine (CUDA/ROCm libraries are large).
const UNPACK_BYTES: u64 = 4_000_000_000;

pub fn install_preview() -> Result<OllamaInstallPreview, String> {
    let arch = host_arch()?;
    let cache = ollama_install_cache_dir();
    let cache_display = cache.display().to_string();
    let mgr = managed::global();
    let install_dir = mgr.install_dir().display().to_string();
    let saved = saved_bytes_any(&cache.join(arch.tarball_filename()));

    let mut steps = vec![
        format!(
            "Download the official Ollama engine (about {}) from GitHub. If the download stops, it continues from where it left off next time.",
            format_approx_bytes(arch.approx_tarball_bytes())
        ),
        "Check the download against Ollama's published checksum.".into(),
        format!("Unpack it into DreamCatcher's own folder: {install_dir}"),
        "Start it only while DreamCatcher is open, on a private local port. It stops when you close DreamCatcher.".into(),
    ];
    if saved > 0 {
        steps.insert(0, format!("{} is already downloaded and will be reused.", format_approx_bytes(saved)));
    }

    let notes = vec![
        "No password needed. Nothing is installed system-wide and no background service is added.".into(),
        "Models you already have in ~/.ollama/models are reused — nothing is downloaded twice.".into(),
        "A copy of Ollama you installed yourself is never stopped or changed.".into(),
        format!("Install log: {}", ollama_setup_log_path().display()),
    ];

    Ok(OllamaInstallPreview {
        arch: arch.as_str().into(),
        tarball_url: arch.tarball_url().into(),
        approx_tarball_bytes: arch.approx_tarball_bytes(),
        cache_dir: cache_display,
        install_root_display: install_dir,
        steps,
        command_display: String::new(),
        requires_admin: false,
        notes,
        missing_tools: Vec::new(),
        saved_bytes: saved,
    })
}

/// Saved bytes for whichever release the partial/finished file belongs to.
fn saved_bytes_any(dest: &Path) -> u64 {
    let tag_of = |p: std::path::PathBuf| -> Option<String> {
        let v: serde_json::Value = serde_json::from_str(&std::fs::read_to_string(p).ok()?).ok()?;
        v.get("tag")?.as_str().map(|s| s.to_string())
    };
    tag_of(download::done_meta_path(dest))
        .or_else(|| tag_of(download::partial_meta_path(dest)))
        .map(|t| download::saved_bytes(dest, &t))
        .unwrap_or(0)
}

fn format_approx_bytes(n: u64) -> String {
    if n >= 1_000_000_000 {
        format!("{:.1} GB", n as f64 / 1_000_000_000.0)
    } else if n >= 1_000_000 {
        format!("{} MB", n / 1_000_000)
    } else {
        format!("{n} bytes")
    }
}

fn free_disk_bytes(dir: &Path) -> Option<u64> {
    use std::os::unix::ffi::OsStrExt;
    let c = std::ffi::CString::new(dir.as_os_str().as_bytes()).ok()?;
    let mut st: libc::statvfs = unsafe { std::mem::zeroed() };
    if unsafe { libc::statvfs(c.as_ptr(), &mut st) } != 0 {
        return None;
    }
    Some(st.f_bavail as u64 * st.f_frsize as u64)
}

/// Learn the current release tag from GitHub's "latest" redirect so the
/// tarball and its checksum are pinned to one release. Falls back to the
/// unpinned ollama.com URL + latest checksum if GitHub can't be asked.
pub fn resolve_release(arch: OllamaArch) -> (String, String, String) {
    let latest = format!("{LATEST_RELEASE_PREFIX}{}", arch.tarball_filename());
    let agent = ureq::AgentBuilder::new()
        .redirects(0)
        .timeout(Duration::from_secs(20))
        .build();
    let tag = agent
        .head(&latest)
        .call()
        .ok()
        .and_then(|r| r.header("Location").map(|s| s.to_string()))
        .and_then(|loc| tag_from_release_location(&loc));
    if let Some(tag) = tag {
        if let (Some(url), Some(sum)) = (
            pinned_asset_url(&tag, arch.tarball_filename()),
            pinned_checksum_url(&tag),
        ) {
            return (tag, url, sum);
        }
    }
    (
        "latest".into(),
        arch.tarball_url().into(),
        super::allowlist::CHECKSUM_URL_GITHUB.into(),
    )
}

// ─── cancel ─────────────────────────────────────────────────────────────────

pub fn install_cancel() -> OllamaCancelOutcome {
    if !INSTALL_BUSY.load(Ordering::SeqCst) {
        return OllamaCancelOutcome {
            ok: true,
            code: "ok".into(),
            message: "No install in progress.".into(),
        };
    }
    if PAST_DOWNLOAD.load(Ordering::SeqCst) {
        return OllamaCancelOutcome {
            ok: false,
            code: "too_late".into(),
            message: "The download is finished and Ollama is being unpacked — this takes a minute.".into(),
        };
    }
    CANCEL_REQUESTED.store(true, Ordering::SeqCst);
    OllamaCancelOutcome {
        ok: true,
        code: "ok".into(),
        message: "Pausing the download — what's downloaded so far is kept.".into(),
    }
}

// ─── install start ──────────────────────────────────────────────────────────

pub fn install_start(app: AppHandle) -> OllamaInstallOutcome {
    if INSTALL_BUSY
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return OllamaInstallOutcome {
            ok: false,
            code: "busy".into(),
            message: "An Ollama install is already in progress.".into(),
        };
    }
    CANCEL_REQUESTED.store(false, Ordering::SeqCst);
    PAST_DOWNLOAD.store(false, Ordering::SeqCst);
    let _guard = INSTALL_STATE.lock();

    let outcome = run_install_pipeline(&app);
    INSTALL_BUSY.store(false, Ordering::SeqCst);
    CANCEL_REQUESTED.store(false, Ordering::SeqCst);
    PAST_DOWNLOAD.store(false, Ordering::SeqCst);

    let _ = append_ollama_setup_log(&[format!(
        "install outcome ok={} code={} msg={}",
        outcome.ok, outcome.code, outcome.message
    )]);
    outcome
}

fn fail(app: &AppHandle, phase: &str, code: &str, message: String) -> OllamaInstallOutcome {
    emit_progress(app, phase, &message, None, None, None);
    OllamaInstallOutcome {
        ok: false,
        code: code.into(),
        message,
    }
}

fn run_install_pipeline(app: &AppHandle) -> OllamaInstallOutcome {
    let _ = append_ollama_setup_log(&["install_start (app-managed, no password)".into()]);
    emit_progress(app, "preparing", "Getting ready…", None, None, None);

    let arch = match host_arch() {
        Ok(a) => a,
        Err(message) => return fail(app, "failed", "unsupported_arch", message),
    };

    let cache = ollama_install_cache_dir();
    if let Err(e) = std::fs::create_dir_all(&cache) {
        return fail(app, "failed", "download_failed", format!("Could not create the download folder {}: {e}", cache.display()));
    }

    emit_progress(app, "preparing", "Finding the latest Ollama release…", None, None, None);
    let (tag, url, sum_url) = resolve_release(arch);
    let _ = append_ollama_setup_log(&[format!("release tag={tag} url={url}")]);
    if !is_allowlisted_url(&url) {
        return fail(app, "failed", "download_failed", "Internal error: download address not on the allowlist.".into());
    }
    let dest = cache.join(arch.tarball_filename());

    let saved = download::saved_bytes(&dest, &tag);
    let need = arch.approx_tarball_bytes().saturating_sub(saved) + UNPACK_BYTES;
    if let Some(free) = free_disk_bytes(&cache) {
        if free < need {
            return fail(
                app,
                "failed",
                "disk_full",
                format!(
                    "Not enough free disk space. Ollama needs about {} free, but only {} is available. Free up some space and press Try again.",
                    format_approx_bytes(need),
                    format_approx_bytes(free)
                ),
            );
        }
    }

    let approx = arch.approx_tarball_bytes();
    emit_progress(
        app,
        "downloading",
        if saved > 0 {
            format!("Continuing the download from {}…", download::human_bytes(saved))
        } else {
            format!("Downloading Ollama {tag}…")
        },
        Some(saved),
        Some(approx),
        None,
    );
    let _ = append_ollama_setup_log(&[format!("download start url={url} resume_from={saved}")]);
    let opts = download::DownloadOptions {
        url: &url,
        dest: &dest,
        tag: &tag,
        max_attempts: 6,
        backoff: Duration::from_secs(3),
        read_timeout: Duration::from_secs(60),
    };
    let mut on_event = |ev: download::DownloadEvent| match ev {
        download::DownloadEvent::Progress { received, total } => {
            let pct = (total > 0).then(|| (received as f64 / total as f64 * 100.0).min(100.0));
            emit_progress(
                app,
                "downloading",
                format!(
                    "Downloading Ollama… {}{}",
                    download::human_bytes(received),
                    if total > 0 { format!(" of {}", download::human_bytes(total)) } else { String::new() }
                ),
                Some(received),
                (total > 0).then_some(total),
                pct,
            );
        }
        download::DownloadEvent::Resuming { from, attempt, max_attempts } if attempt > 1 => {
            let _ = append_ollama_setup_log(&[format!("download resume from={from} attempt={attempt}")]);
            emit_progress(
                app,
                "downloading",
                format!(
                    "Connection dropped — continuing from {} (try {attempt} of {max_attempts})…",
                    download::human_bytes(from)
                ),
                Some(from),
                None,
                None,
            );
        }
        _ => {}
    };
    let size = match download::download_resumable(&opts, &|| CANCEL_REQUESTED.load(Ordering::SeqCst), &mut on_event) {
        Ok(n) => n,
        Err(e) => {
            let _ = append_ollama_setup_log(&[format!("download error {e:?}")]);
            let phase = if e.code() == "cancelled" { "cancelled" } else { "failed" };
            return fail(app, phase, e.code(), e.message());
        }
    };
    let _ = append_ollama_setup_log(&[format!("download complete bytes={size} path={}", dest.display())]);

    emit_progress(app, "verifying", "Checking the download is complete and genuine…", None, None, None);
    match super::checksum::verify_tarball_checksum_at(&dest, arch.tarball_filename(), &sum_url) {
        Ok(()) => {}
        Err(super::checksum::ChecksumError::Mismatch(detail)) => {
            download::discard_done(&dest);
            let _ = append_ollama_setup_log(&[format!("checksum_failed: {detail}")]);
            return fail(
                app,
                "failed",
                "checksum_failed",
                "The download was damaged (its checksum did not match Ollama's). DreamCatcher deleted it — press Try again to download a fresh copy.".into(),
            );
        }
        Err(super::checksum::ChecksumError::Other(detail)) => {
            let _ = append_ollama_setup_log(&[format!("checksum_unavailable: {detail}")]);
            return fail(
                app,
                "failed",
                "network",
                format!("Could not check the download because Ollama's checksum list could not be fetched ({detail}). The download is saved — press Try again."),
            );
        }
    }
    let _ = append_ollama_setup_log(&[format!("checksum verified for {}", dest.display())]);
    if CANCEL_REQUESTED.load(Ordering::SeqCst) {
        return fail(app, "cancelled", "cancelled", "Install paused. The download is saved — press Install again to finish.".into());
    }
    PAST_DOWNLOAD.store(true, Ordering::SeqCst);

    let mgr = managed::global();
    // Reinstalling over a running copy: stop ours first (never a system Ollama).
    mgr.stop();
    emit_progress(app, "installing", "Unpacking Ollama into DreamCatcher's folder…", Some(0), Some(size), Some(0.0));
    let app2 = app.clone();
    let progress = Box::new(move |done: u64| {
        let pct = (done as f64 / size.max(1) as f64 * 100.0).min(100.0);
        emit_progress(
            &app2,
            "installing",
            format!("Unpacking Ollama… {}%", pct.round() as u64),
            Some(done),
            Some(size),
            Some(pct),
        );
    });
    if let Err(e) = super::extract::extract_tar_zst(&dest, &mgr.install_dir(), progress) {
        let _ = append_ollama_setup_log(&[format!("extract_failed: {e}")]);
        return fail(app, "failed", "extract_failed", format!("Unpacking Ollama failed: {e}"));
    }
    if !mgr.is_installed() {
        return fail(app, "failed", "verify_failed", "Ollama was unpacked but its program file is missing.".into());
    }
    managed::write_version_file(mgr.install_dir().parent().unwrap_or(Path::new(".")), &tag);
    // Free the 1.5 GB download now that it is unpacked.
    download::discard_done(&dest);
    let _ = append_ollama_setup_log(&[format!("installed into {}", mgr.install_dir().display())]);

    emit_progress(app, "complete", "Local AI installed in DreamCatcher.", None, None, Some(100.0));
    OllamaInstallOutcome {
        ok: true,
        code: "ok".into(),
        message: format!(
            "Ollama {tag} is installed inside DreamCatcher. It runs only while DreamCatcher is open."
        ),
    }
}

fn truncate(s: &str, max: usize) -> String {
    let t = s.trim();
    if t.chars().count() <= max {
        t.to_string()
    } else {
        t.chars().take(max).collect::<String>() + "…"
    }
}

// ─── ensure running ─────────────────────────────────────────────────────────

pub fn ensure_running() -> OllamaEnsureOutcome {
    let _ = append_ollama_setup_log(&["ensure_running".into()]);

    // Already up?
    if http_up() {
        return OllamaEnsureOutcome {
            ok: true,
            code: "ok".into(),
            message: "Ollama is already running.".into(),
        };
    }

    let binary = find_binary_path();
    let unit_exists = systemd_unit_exists();

    if unit_exists {
        if !Path::new(PKEXEC).is_file() {
            return OllamaEnsureOutcome {
                ok: false,
                code: "missing_pkexec".into(),
                message: "systemd unit found but pkexec is missing; cannot start service.".into(),
            };
        }
        // Prefer enable --now if never enabled; start is enough if present
        let args = vec![
            SYSTEMCTL.to_string(),
            "enable".into(),
            "--now".into(),
            "ollama".into(),
        ];
        let output = match crate::host_command::host_command(PKEXEC).args(&args).output() {
            Ok(o) => o,
            Err(e) => {
                return OllamaEnsureOutcome {
                    ok: false,
                    code: "spawn_failed".into(),
                    message: format!("Failed to start PolicyKit: {e}"),
                };
            }
        };
        let combined = format!(
            "{}\n{}",
            String::from_utf8_lossy(&output.stdout),
            String::from_utf8_lossy(&output.stderr)
        );
        let _ = append_ollama_setup_log(&[format!(
            "systemctl enable --now exit={:?} tail={}",
            output.status.code(),
            truncate(&combined, 300)
        )]);
        if !output.status.success() {
            let code = classify_elevate_error(output.status.code(), &combined.to_lowercase());
            if code == "auth_cancelled" {
                return OllamaEnsureOutcome {
                    ok: false,
                    code: "auth_cancelled".into(),
                    message: "Authentication cancelled — Ollama was not started.".into(),
                };
            }
            // Fall through to user serve if binary exists
            if binary.is_none() {
                return OllamaEnsureOutcome {
                    ok: false,
                    code: "unit_failed".into(),
                    message: format!(
                        "systemctl failed (exit {:?}). {}",
                        output.status.code(),
                        truncate(&combined, 200)
                    ),
                };
            }
        }
    } else if let Some(bin) = binary.clone() {
        // User-level fallback: detached ollama serve
        let _ = append_ollama_setup_log(&[format!("spawning user serve: {bin}")]);
        match crate::host_command::host_command(&bin)
            .arg("serve")
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .spawn()
        {
            Ok(_child) => {
                // Intentionally not waited; kill_on_drop is false by default for detached use
            }
            Err(e) => {
                return OllamaEnsureOutcome {
                    ok: false,
                    code: "spawn_failed".into(),
                    message: format!("Failed to spawn `{bin} serve`: {e}"),
                };
            }
        }
    } else {
        return OllamaEnsureOutcome {
            ok: false,
            code: "verify_failed".into(),
            message: "Ollama binary not found and no systemd unit present.".into(),
        };
    }

    // Poll HTTP up to ~15s
    for _ in 0..30 {
        if http_up() {
            return OllamaEnsureOutcome {
                ok: true,
                code: "ok".into(),
                message: "Ollama is running.".into(),
            };
        }
        std::thread::sleep(Duration::from_millis(500));
    }

    OllamaEnsureOutcome {
        ok: false,
        code: "unit_failed".into(),
        message: "Ollama did not become reachable on 127.0.0.1:11434 within 15s.".into(),
    }
}

fn find_binary_path() -> Option<String> {
    detect().binary_path
}

fn systemd_unit_exists() -> bool {
    let s = detect().systemd_unit;
    s != "not_found" && s != "unknown"
}

fn http_up() -> bool {
    let url = format!("{}/api/tags", OLLAMA_BASE_URL);
    match ureq::get(&url).timeout(Duration::from_secs(2)).call() {
        Ok(resp) if (200..300).contains(&resp.status()) => {
            let _ = parse_tags_body(resp.into_string().unwrap_or_default());
            true
        }
        _ => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn preview_needs_no_password_and_installs_privately() {
        let preview = match install_preview() {
            Ok(p) => p,
            Err(e) if e.contains("Unsupported") => return,
            Err(e) => panic!("preview failed: {e}"),
        };
        assert!(!preview.requires_admin);
        assert!(preview.missing_tools.is_empty(), "no tar/zstd/pkexec needed");
        assert!(preview.install_root_display.contains("DreamCatcher"));
        assert!(preview.install_root_display.ends_with("local-ai/ollama"));
        let all = format!("{} {}", preview.steps.join(" "), preview.notes.join(" ")).to_lowercase();
        assert!(all.contains("no password"));
        assert!(all.contains("continues from where it left off"));
        assert!(all.contains("stops when you close dreamcatcher"));
        assert!(!all.contains("systemd unit"));
        assert!(super::super::allowlist::is_allowlisted_url(&preview.tarball_url));
    }

    #[test]
    fn install_path_never_runs_external_tar_flags() {
        // Regression: the old elevated helper passed GNU tar a flag it does not
        // have ("no absolute filenames"), so every install failed after the
        // download. Unpacking is now done in-process (extract.rs).
        let src = include_str!("install.rs");
        let needle = ["--no-absolute", "-filenames"].concat();
        assert!(!src.contains(&needle));
        assert!(!src.contains(&["pkexec env ", "TARBALL"].concat()));
    }

    #[test]
    fn classify_auth_cancelled() {
        assert_eq!(
            classify_elevate_error(Some(126), "not authorized"),
            "auth_cancelled"
        );
        assert_eq!(
            classify_elevate_error(Some(127), "polkit cancel"),
            "auth_cancelled"
        );
        assert_eq!(
            classify_elevate_error(Some(1), "request dismissed"),
            "auth_cancelled"
        );
    }

}
