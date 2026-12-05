use crate::paths;
use crate::stt::vosk_ready;
use libloading::Library;
use serde::{Deserialize, Serialize};
use std::path::Path;
const PKEXEC: &str = "/usr/bin/pkexec";
const APT_GET: &str = "/usr/bin/apt-get";
const APT_CACHE: &str = "/usr/bin/apt-cache";

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum DepStatus {
    Ok,
    Warn,
    Fail,
    Info,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DepCheck {
    pub id: String,
    pub label: String,
    pub status: DepStatus,
    pub detail: String,
    pub install_hint: Option<String>,
    pub blocking: bool,
    pub install_action_id: Option<String>,
    pub recommended: bool,
    pub requires_admin: bool,
    pub approx_bytes: Option<u64>,
    pub installed: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DepCheckResult {
    pub checks: Vec<DepCheck>,
    pub distro_hint: String,
    pub has_blocking_fail: bool,
    pub can_auto_install: bool,
    pub pkexec_present: bool,
    pub apt_get_present: bool,
    pub debian_family: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallPreview {
    pub action_ids: Vec<String>,
    pub packages: Vec<String>,
    pub command_display: String,
    pub notes: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallOutcome {
    pub ok: bool,
    pub code: String,
    pub message: String,
    pub packages: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallArgs {
    pub action_ids: Vec<String>,
}

/// Whisper dictation: installed means the `base.en` files are on local disk.
fn check_whisper_ready() -> DepCheck {
    check_whisper_ready_in(&crate::paths::stt_models_dir())
}

fn check_whisper_ready_in(root: &Path) -> DepCheck {
    let installed =
        crate::stt::whisper_models::missing_files_in(root, "Xenova/whisper-base.en").is_empty();
    DepCheck {
        id: "whisper_ready".into(),
        label: "Whisper dictation".into(),
        status: DepStatus::Info,
        detail: if installed {
            "Speech model installed on this computer — dictation works fully offline.".into()
        } else {
            "Speech model not installed. Download it once (needs internet one time) or copy the model files in by hand; dictation never downloads by itself.".into()
        },
        install_hint: None,
        blocking: false,
        install_action_id: Some("preload_whisper".into()),
        recommended: false,
        requires_admin: false,
        approx_bytes: Some(78_000_000),
        installed,
    }
}

pub fn run_deps_check() -> DepCheckResult {
    let distro = read_os_release();
    let debian_family = is_debian_family(&distro);
    let pkexec_present = Path::new(PKEXEC).is_file();
    let apt_get_present = Path::new(APT_GET).is_file();
    let can_auto_install = debian_family && pkexec_present && apt_get_present;

    let mut checks = Vec::new();
    checks.push(check_xdg_writable());
    checks.push(check_audio_server(can_auto_install));
    checks.push(check_alsa_lib(can_auto_install));
    checks.push(check_vosk_optional());
    checks.push(check_whisper_ready());
    checks.push(DepCheck {
        id: "installer_support".into(),
        label: "Guided installer".into(),
        status: if can_auto_install {
            DepStatus::Ok
        } else if debian_family {
            DepStatus::Warn
        } else {
            DepStatus::Info
        },
        detail: if can_auto_install {
            "PolicyKit (`pkexec`) and apt are available for one-click package installs.".into()
        } else if !debian_family {
            "Automatic package install is only supported on Mint/Ubuntu/Debian.".into()
        } else if !pkexec_present {
            "pkexec not found — install PolicyKit or use the copyable apt commands.".into()
        } else {
            "apt-get not found — use the copyable install commands manually.".into()
        },
        install_hint: None,
        blocking: false,
        install_action_id: None,
        recommended: false,
        requires_admin: false,
        approx_bytes: None,
        installed: can_auto_install,
    });

    let has_blocking_fail = checks
        .iter()
        .any(|c| c.blocking && c.status == DepStatus::Fail);

    DepCheckResult {
        checks,
        distro_hint: distro,
        has_blocking_fail,
        can_auto_install,
        pkexec_present,
        apt_get_present,
        debian_family,
    }
}

pub fn preview_install(action_ids: &[String]) -> Result<InstallPreview, String> {
    let packages = resolve_packages(action_ids)?;
    if packages.is_empty() {
        return Err("No privileged packages selected.".into());
    }
    let command_display = format!(
        "{pkexec} {apt} update\n{pkexec} {apt} install -y {pkgs}",
        pkexec = PKEXEC,
        apt = APT_GET,
        pkgs = packages.join(" ")
    );
    Ok(InstallPreview {
        action_ids: normalize_privileged_ids(action_ids)?,
        packages,
        command_display,
        notes: vec![
            "DreamCatcher does not receive or store your password.".into(),
            "Install will prompt for your password twice if needed: apt update, then apt install."
                .into(),
            "No project, story, or settings data will be changed.".into(),
        ],
    })
}

fn truncate_output(s: &str, max: usize) -> String {
    let t = s.trim();
    if t.chars().count() <= max {
        t.to_string()
    } else {
        t.chars().take(max).collect::<String>() + "…"
    }
}

fn run_pkexec(args: &[String]) -> Result<std::process::Output, String> {
    eprintln!("[deps] pkexec {:?}", args);
    crate::host_command::host_command(PKEXEC)
        .args(args)
        .output()
        .map_err(|e| format!("Failed to start PolicyKit: {e}"))
}

fn outcome_from_apt_failure(
    step: &str,
    exit: Option<i32>,
    stdout: &str,
    stderr: &str,
    packages: Vec<String>,
) -> InstallOutcome {
    let combined = format!("{stdout}\n{stderr}").to_lowercase();
    let code = classify_apt_error(exit, &combined);
    let tail = truncate_output(
        if stderr.trim().is_empty() {
            stdout
        } else {
            stderr
        },
        400,
    );
    eprintln!(
        "[deps] {step} failed exit={:?} code={code} stderr_tail={}",
        exit, tail
    );
    let message = match code.as_str() {
        "auth_cancelled" => "Authentication cancelled — no packages were installed.".into(),
        "apt_lock" => "Another package manager is using apt. Close it and try again.".into(),
        "network" => {
            format!("Network or repository error during {step}. Details: {tail}")
        }
        "metadata" => {
            format!("Package metadata error during {step}. Details: {tail}")
        }
        _ => format!("{step} failed (exit {exit:?}). {tail}"),
    };
    InstallOutcome {
        ok: false,
        code,
        message,
        packages,
    }
}

pub fn install_packages(action_ids: &[String]) -> InstallOutcome {
    let preview = match preview_install(action_ids) {
        Ok(p) => p,
        Err(message) => {
            return InstallOutcome {
                ok: false,
                code: "invalid_actions".into(),
                message,
                packages: vec![],
            };
        }
    };

    if !is_debian_family(&read_os_release()) {
        return InstallOutcome {
            ok: false,
            code: "unsupported_distro".into(),
            message: "Automatic install is only supported on Linux Mint, Ubuntu, or Debian.".into(),
            packages: preview.packages,
        };
    }
    if !Path::new(PKEXEC).is_file() {
        return InstallOutcome {
            ok: false,
            code: "missing_pkexec".into(),
            message: "PolicyKit helper `/usr/bin/pkexec` was not found.".into(),
            packages: preview.packages,
        };
    }
    if !Path::new(APT_GET).is_file() {
        return InstallOutcome {
            ok: false,
            code: "missing_apt".into(),
            message: "`/usr/bin/apt-get` was not found.".into(),
            packages: preview.packages,
        };
    }

    // Step 1: apt-get update (PolicyKit password prompt)
    let update_args = vec![APT_GET.to_string(), "update".into()];
    let update_output = match run_pkexec(&update_args) {
        Ok(o) => o,
        Err(message) => {
            return InstallOutcome {
                ok: false,
                code: "spawn_failed".into(),
                message,
                packages: preview.packages,
            };
        }
    };
    let update_stdout = String::from_utf8_lossy(&update_output.stdout);
    let update_stderr = String::from_utf8_lossy(&update_output.stderr);
    eprintln!(
        "[deps] apt-get update exit={:?} stdout_len={} stderr_len={}",
        update_output.status.code(),
        update_stdout.len(),
        update_stderr.len()
    );

    if !update_output.status.success() {
        let code = classify_apt_error(
            update_output.status.code(),
            &format!("{update_stdout}\n{update_stderr}").to_lowercase(),
        );
        if code == "auth_cancelled" {
            return outcome_from_apt_failure(
                "apt-get update",
                update_output.status.code(),
                &update_stdout,
                &update_stderr,
                preview.packages,
            );
        }
        // Non-auth update failure: still attempt install; note update warning in logs.
        eprintln!(
            "[deps] apt-get update failed ({code}); continuing to install. stderr={}",
            truncate_output(&update_stderr, 200)
        );
    }

    // Step 2: apt-get install -y (may reuse polkit cache)
    let mut install_args = vec![APT_GET.to_string(), "install".into(), "-y".into()];
    install_args.extend(preview.packages.iter().cloned());

    let output = match run_pkexec(&install_args) {
        Ok(o) => o,
        Err(message) => {
            return InstallOutcome {
                ok: false,
                code: "spawn_failed".into(),
                message,
                packages: preview.packages,
            };
        }
    };

    let stdout = String::from_utf8_lossy(&output.stdout);
    let stderr = String::from_utf8_lossy(&output.stderr);
    eprintln!(
        "[deps] apt-get install exit={:?} stdout_len={} stderr_len={}",
        output.status.code(),
        stdout.len(),
        stderr.len()
    );

    if output.status.success() {
        let mut message = "Packages installed successfully.".to_string();
        if !update_output.status.success() {
            message.push_str(" (apt update had warnings; see logs.)");
        }
        return InstallOutcome {
            ok: true,
            code: "ok".into(),
            message,
            packages: preview.packages,
        };
    }

    outcome_from_apt_failure(
        "apt-get install",
        output.status.code(),
        &stdout,
        &stderr,
        preview.packages,
    )
}

fn classify_apt_error(exit: Option<i32>, combined: &str) -> String {
    if matches!(exit, Some(126) | Some(127))
        || combined.contains("not authorized")
        || combined.contains("dismissed")
        || combined.contains("authentication") && combined.contains("cancel")
        || combined.contains("polkit") && combined.contains("cancel")
        || matches!(exit, Some(126))
    {
        // pkexec returns 126/127 when auth fails/cancelled on many systems
        if matches!(exit, Some(126) | Some(127))
            || combined.contains("cancel")
            || combined.contains("dismiss")
            || combined.contains("not authorized")
        {
            return "auth_cancelled".into();
        }
    }
    if combined.contains("could not get lock")
        || combined.contains("unable to lock")
        || combined.contains("dpkg frontend lock")
    {
        return "apt_lock".into();
    }
    if combined.contains("temporary failure resolving")
        || combined.contains("failed to fetch")
        || combined.contains("network is unreachable")
    {
        return "network".into();
    }
    if combined.contains("unable to locate package")
        || combined.contains("has no installation candidate")
    {
        return "metadata".into();
    }
    "package_failed".into()
}

/// Closed allowlist of privileged install actions. Never accept package names from the UI.
pub fn normalize_privileged_ids(action_ids: &[String]) -> Result<Vec<String>, String> {
    let mut out = Vec::new();
    for id in action_ids {
        match id.as_str() {
            "install_audio_server" | "install_alsa_runtime" | "install_zstd" => {
                if !out.contains(id) {
                    out.push(id.clone());
                }
            }
            "preload_whisper" | "install_vosk" | "request_microphone" => {
                // Non-privileged — ignored for apt preview/install
            }
            other => return Err(format!("Unknown or disallowed install action: {other}")),
        }
    }
    Ok(out)
}

pub fn resolve_packages(action_ids: &[String]) -> Result<Vec<String>, String> {
    let ids = normalize_privileged_ids(action_ids)?;
    let mut packages = Vec::new();
    for id in ids {
        match id.as_str() {
            "install_audio_server" => {
                for p in ["pipewire", "pipewire-pulse", "wireplumber"] {
                    if !packages.iter().any(|x| x == p) {
                        packages.push(p.to_string());
                    }
                }
            }
            "install_alsa_runtime" => {
                let pkg = resolve_alsa_package()?;
                if !packages.contains(&pkg) {
                    packages.push(pkg);
                }
            }
            "install_zstd" => {
                if !packages.iter().any(|x| x == "zstd") {
                    packages.push("zstd".to_string());
                }
            }
            _ => {}
        }
    }
    Ok(packages)
}

pub fn resolve_alsa_package() -> Result<String, String> {
    for candidate in ["libasound2t64", "libasound2"] {
        if apt_cache_has_candidate(candidate) {
            return Ok(candidate.to_string());
        }
    }
    // Fallback for systems without apt-cache in PATH during tests
    if Path::new(APT_CACHE).is_file() {
        Err(
            "Neither libasound2t64 nor libasound2 is available in apt. Run `sudo apt update`."
                .into(),
        )
    } else {
        Ok("libasound2".into())
    }
}

fn apt_cache_has_candidate(pkg: &str) -> bool {
    if !Path::new(APT_CACHE).is_file() {
        return false;
    }
    let output = crate::host_command::host_command(APT_CACHE).args(["policy", pkg]).output();
    match output {
        Ok(o) if o.status.success() => {
            let text = String::from_utf8_lossy(&o.stdout);
            text.lines().any(|l| {
                let t = l.trim();
                t.starts_with("Candidate:")
                    && !t.contains("(none)")
                    && t.split_whitespace().nth(1).is_some_and(|v| v != "(none)")
            })
        }
        _ => false,
    }
}

fn check_xdg_writable() -> DepCheck {
    let dir = paths::stt_models_dir();
    match std::fs::create_dir_all(&dir).and_then(|_| {
        let probe = dir.join(".write_probe");
        std::fs::write(&probe, b"ok")?;
        std::fs::remove_file(&probe)?;
        Ok(())
    }) {
        Ok(()) => DepCheck {
            id: "xdg_writable".into(),
            label: "App data folder".into(),
            status: DepStatus::Ok,
            detail: format!("Writable: {}", dir.display()),
            install_hint: None,
            blocking: true,
            install_action_id: None,
            recommended: true,
            requires_admin: false,
            approx_bytes: None,
            installed: true,
        },
        Err(e) => DepCheck {
            id: "xdg_writable".into(),
            label: "App data folder".into(),
            status: DepStatus::Fail,
            detail: format!("Cannot write {}: {e}", dir.display()),
            install_hint: Some(
                "Fix permissions on ~/.local/share/DreamCatcher (your user must own this folder)."
                    .into(),
            ),
            blocking: true,
            install_action_id: None,
            recommended: true,
            requires_admin: false,
            approx_bytes: None,
            installed: false,
        },
    }
}

fn check_audio_server(can_auto: bool) -> DepCheck {
    let pipewire = command_ok("wpctl", &["status"]).or_else(|| command_ok("pactl", &["info"]));
    match pipewire {
        Some(name) => DepCheck {
            id: "audio_server".into(),
            label: "Audio server".into(),
            status: DepStatus::Ok,
            detail: format!("Detected via `{name}`."),
            install_hint: None,
            blocking: false,
            install_action_id: None,
            recommended: true,
            requires_admin: true,
            approx_bytes: None,
            installed: true,
        },
        None => DepCheck {
            id: "audio_server".into(),
            label: "Audio server".into(),
            status: DepStatus::Warn,
            detail: "PipeWire/PulseAudio not detected. Microphone dictation may fail.".into(),
            install_hint: Some(
                "sudo apt update && sudo apt install -y pipewire pipewire-pulse wireplumber".into(),
            ),
            blocking: false,
            install_action_id: if can_auto {
                Some("install_audio_server".into())
            } else {
                None
            },
            recommended: true,
            requires_admin: true,
            approx_bytes: None,
            installed: false,
        },
    }
}

fn check_alsa_lib(can_auto: bool) -> DepCheck {
    let names = ["libasound.so.2", "libasound.so"];
    for name in names {
        let loaded = unsafe { Library::new(name).is_ok() };
        if loaded {
            return DepCheck {
                id: "alsa_lib".into(),
                label: "ALSA library".into(),
                status: DepStatus::Ok,
                detail: format!("Loaded {name}."),
                install_hint: None,
                blocking: false,
                install_action_id: None,
                recommended: true,
                requires_admin: true,
                approx_bytes: None,
                installed: true,
            };
        }
    }
    let pkg = resolve_alsa_package().unwrap_or_else(|_| "libasound2".into());
    DepCheck {
        id: "alsa_lib".into(),
        label: "ALSA library".into(),
        status: DepStatus::Warn,
        detail: "libasound not found (needed for some native audio paths).".into(),
        install_hint: Some(format!("sudo apt update && sudo apt install -y {pkg}")),
        blocking: false,
        install_action_id: if can_auto {
            Some("install_alsa_runtime".into())
        } else {
            None
        },
        recommended: true,
        requires_admin: true,
        approx_bytes: None,
        installed: false,
    }
}

fn check_vosk_optional() -> DepCheck {
    if vosk_ready() {
        DepCheck {
            id: "vosk_optional".into(),
            label: "Vosk fallback".into(),
            status: DepStatus::Ok,
            detail: "Vosk model and library are installed.".into(),
            install_hint: None,
            blocking: false,
            install_action_id: None,
            recommended: false,
            requires_admin: false,
            approx_bytes: Some(55_000_000),
            installed: true,
        }
    } else {
        DepCheck {
            id: "vosk_optional".into(),
            label: "Vosk fallback".into(),
            status: DepStatus::Info,
            detail: "Optional low-RAM engine (~55 MB). Can install from this dialog.".into(),
            install_hint: None,
            blocking: false,
            install_action_id: Some("install_vosk".into()),
            recommended: false,
            requires_admin: false,
            approx_bytes: Some(55_000_000),
            installed: false,
        }
    }
}

fn command_ok(bin: &str, args: &[&str]) -> Option<String> {
    let status = crate::host_command::host_command(bin).args(args).output().ok()?;
    if status.status.success() {
        Some(bin.to_string())
    } else {
        None
    }
}

fn is_debian_family(distro: &str) -> bool {
    matches!(
        distro,
        "linuxmint" | "ubuntu" | "debian" | "pop" | "elementary" | "zorin"
    ) || distro.contains("mint")
        || distro.contains("ubuntu")
}

fn read_os_release() -> String {
    let Ok(text) = std::fs::read_to_string("/etc/os-release") else {
        return "unknown".into();
    };
    for line in text.lines() {
        if let Some(rest) = line.strip_prefix("ID=") {
            return rest.trim_matches('"').to_lowercase();
        }
    }
    "unknown".into()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn whisper_check_reflects_local_files_only() {
        let dir = std::env::temp_dir().join(format!("dc-wdeps-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        let c = check_whisper_ready_in(&dir);
        assert!(!c.installed);
        assert!(c.detail.contains("never downloads by itself"));
        let m = dir.join("whisper/Xenova/whisper-base.en");
        std::fs::create_dir_all(m.join("onnx")).unwrap();
        for (f, req) in crate::stt::whisper_models::WHISPER_FILES {
            if *req {
                std::fs::write(m.join(f), b"x").unwrap();
            }
        }
        let c = check_whisper_ready_in(&dir);
        assert!(c.installed);
        assert!(c.detail.contains("fully offline"));
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn deps_check_returns_known_ids() {
        let result = run_deps_check();
        let ids: Vec<_> = result.checks.iter().map(|c| c.id.as_str()).collect();
        assert!(ids.contains(&"xdg_writable"));
        assert!(ids.contains(&"audio_server"));
        assert!(ids.contains(&"alsa_lib"));
        assert!(ids.contains(&"whisper_ready"));
        assert!(ids.contains(&"vosk_optional"));
    }

    #[test]
    fn rejects_unknown_action() {
        let err = normalize_privileged_ids(&["rm_rf".into()]).unwrap_err();
        assert!(err.contains("Unknown"));
    }

    #[test]
    fn resolves_audio_server_packages() {
        let pkgs = resolve_packages(&["install_audio_server".into()]).unwrap();
        assert_eq!(pkgs, vec!["pipewire", "pipewire-pulse", "wireplumber"]);
    }

    #[test]
    fn resolves_zstd_package() {
        let pkgs = resolve_packages(&["install_zstd".into()]).unwrap();
        assert_eq!(pkgs, vec!["zstd"]);
    }

    #[test]
    fn preview_matches_resolved_packages() {
        let preview = preview_install(&["install_audio_server".into()]).unwrap();
        assert!(preview.command_display.contains("/usr/bin/pkexec"));
        assert!(preview.command_display.contains("/usr/bin/apt-get"));
        assert!(preview.command_display.contains("update"));
        assert!(preview.command_display.contains("install -y"));
        assert!(preview.command_display.contains("pipewire"));
        assert!(preview
            .notes
            .iter()
            .any(|n| n.contains("apt update") && n.contains("apt install")));
        assert_eq!(
            preview.packages,
            resolve_packages(&["install_audio_server".into()]).unwrap()
        );
    }

    #[test]
    fn ignores_non_privileged_in_preview_list() {
        let err = preview_install(&["preload_whisper".into()]);
        assert!(err.is_err());
    }

    #[test]
    fn classify_auth_cancel() {
        assert_eq!(
            classify_apt_error(Some(126), "not authorized"),
            "auth_cancelled"
        );
    }

    #[test]
    fn classify_lock() {
        assert_eq!(
            classify_apt_error(Some(100), "could not get lock /var/lib/dpkg"),
            "apt_lock"
        );
    }
}
