//! LM Studio detection (AI setup hub). Read-only except `lmstudio_start_server`,
//! which runs LM Studio's own `lms server start` when the writer clicks the
//! button. Chat goes through the AI proxy (`Provider::LmStudio`, loopback only).
use crate::local_models::{
    lmstudio_app, lmstudio_cli, lmstudio_custom_folder, lmstudio_home, lmstudio_model_dirs,
    ollama_disk_models, ollama_model_dirs, DiskModel, HostDirs, Os,
};
use serde::Serialize;
use std::path::{Path, PathBuf};
use std::time::Duration;

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct LmStudioDiskModel {
    /// "publisher/repo" as LM Studio shows it.
    pub id: String,
    pub file: String,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LmStudioDetect {
    /// `lms` command-line tool (ships with LM Studio), if found.
    pub cli_path: Option<String>,
    /// LM Studio's home folder (~/.lmstudio) exists.
    pub installed: bool,
    /// The LM Studio app (AppImage / .exe), so it can be opened while closed.
    pub app_path: Option<String>,
    /// Models folder chosen inside LM Studio ("downloadsFolder"), if set.
    pub custom_folder: Option<String>,
    pub model_dirs: Vec<String>,
    pub disk_models: Vec<LmStudioDiskModel>,
}

/// GGUF / MLX model files under LM Studio's models folder (publisher/repo/file).
/// Vision projector files (mmproj-*) are not chat models and are skipped.
pub fn scan_model_dir(dir: &Path) -> Vec<LmStudioDiskModel> {
    let mut out = Vec::new();
    let Ok(publishers) = std::fs::read_dir(dir) else {
        return out;
    };
    for p in publishers.flatten() {
        let Ok(repos) = std::fs::read_dir(p.path()) else {
            continue;
        };
        for r in repos.flatten() {
            let Ok(files) = std::fs::read_dir(r.path()) else {
                continue;
            };
            for f in files.flatten() {
                let name = f.file_name().to_string_lossy().to_string();
                let lower = name.to_ascii_lowercase();
                if !(lower.ends_with(".gguf") || lower.ends_with(".safetensors"))
                    || lower.starts_with("mmproj")
                {
                    continue;
                }
                let size_bytes = f.metadata().map(|m| m.len()).unwrap_or(0);
                out.push(LmStudioDiskModel {
                    id: format!(
                        "{}/{}",
                        p.file_name().to_string_lossy(),
                        r.file_name().to_string_lossy()
                    ),
                    file: name,
                    size_bytes,
                });
            }
        }
    }
    out.sort_by(|a, b| a.id.cmp(&b.id).then(a.file.cmp(&b.file)));
    out
}

/// Variables to change so a child process doesn't run on the AppImage's
/// bundled GTK / GStreamer / Python bits (PYTHONHOME, GTK_PATH, GIO modules,
/// PATH entries…). LM Studio's own tools and app must run on the host's.
/// A saved `APPIMAGE_ORIGINAL_<NAME>` wins; list values drop bundled entries;
/// anything else pointing into the AppImage is removed.
pub fn appimage_free_env(vars: &[(String, String)]) -> Vec<(String, Option<String>)> {
    let Some(appdir) = vars
        .iter()
        .find(|(k, _)| k == "APPDIR")
        .map(|(_, v)| v.trim_end_matches('/').to_string())
        .filter(|v| !v.is_empty())
    else {
        return Vec::new();
    };
    let original = |k: &str| {
        let key = format!("APPIMAGE_ORIGINAL_{k}");
        vars.iter().find(|(n, _)| *n == key).map(|(_, v)| v.clone())
    };
    vars.iter()
        .filter(|(_, v)| v.contains(&appdir))
        .map(|(k, v)| {
            if let Some(orig) = original(k) {
                return (k.clone(), Some(orig).filter(|o| !o.is_empty()));
            }
            if k != "APPDIR" && v.contains(':') {
                let kept: Vec<&str> = v
                    .split(':')
                    .filter(|part| !part.is_empty() && !part.contains(&appdir))
                    .collect();
                if !kept.is_empty() {
                    return (k.clone(), Some(kept.join(":")));
                }
            }
            (k.clone(), None)
        })
        .collect()
}

fn find_cli(h: &HostDirs) -> Option<PathBuf> {
    lmstudio_cli(h).or_else(|| {
        let exe = if h.os == Os::Windows {
            "lms.exe"
        } else {
            "lms"
        };
        std::env::var_os("PATH").and_then(|paths| {
            std::env::split_paths(&paths)
                .map(|d| d.join(exe))
                .find(|p| p.is_file())
        })
    })
}

/// Everything about LM Studio on this computer, with or without it running.
/// `models_dir` is the writer's own "Choose models folder…" pick.
pub fn detect_in(h: &HostDirs, models_dir: Option<&Path>) -> LmStudioDetect {
    let dirs = lmstudio_model_dirs(h, models_dir);
    let mut disk_models = Vec::new();
    for d in &dirs {
        for m in scan_model_dir(d) {
            if !disk_models
                .iter()
                .any(|x: &LmStudioDiskModel| x.id == m.id && x.file == m.file)
            {
                disk_models.push(m);
            }
        }
    }
    let lm_home = lmstudio_home(h);
    let app = lmstudio_app(h);
    LmStudioDetect {
        cli_path: find_cli(h).map(|p| p.to_string_lossy().to_string()),
        installed: lm_home.is_dir()
            || h.home.join(".cache").join("lm-studio").is_dir()
            || app.is_some(),
        app_path: app.map(|p| p.to_string_lossy().to_string()),
        custom_folder: lmstudio_custom_folder(h).map(|p| p.to_string_lossy().to_string()),
        model_dirs: dirs
            .iter()
            .map(|d| d.to_string_lossy().to_string())
            .collect(),
        disk_models,
    }
}

fn opt_dir(raw: Option<String>) -> Option<PathBuf> {
    raw.map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .map(PathBuf::from)
}

#[tauri::command]
pub fn lmstudio_detect(models_dir: Option<String>) -> LmStudioDetect {
    match HostDirs::current() {
        Some(h) => detect_in(&h, opt_dir(models_dir).as_deref()),
        None => LmStudioDetect {
            cli_path: None,
            installed: false,
            app_path: None,
            custom_folder: None,
            model_dirs: vec![],
            disk_models: vec![],
        },
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OllamaDiskScan {
    pub model_dirs: Vec<String>,
    pub models: Vec<DiskModel>,
}

/// Ollama models already downloaded, read from disk (Ollama may be off or
/// not installed). `models_dir` is the writer's own folder pick.
pub fn ollama_disk_scan(h: &HostDirs, models_dir: Option<&Path>) -> OllamaDiskScan {
    let dirs = ollama_model_dirs(h, models_dir);
    let mut models: Vec<DiskModel> = Vec::new();
    for d in &dirs {
        for m in ollama_disk_models(d) {
            if !models.iter().any(|x| x.id == m.id) {
                models.push(m);
            }
        }
    }
    OllamaDiskScan {
        model_dirs: dirs
            .iter()
            .map(|d| d.to_string_lossy().to_string())
            .collect(),
        models,
    }
}

#[tauri::command]
pub fn ollama_disk_models_scan(models_dir: Option<String>) -> OllamaDiskScan {
    match HostDirs::current() {
        Some(h) => ollama_disk_scan(&h, opt_dir(models_dir).as_deref()),
        None => OllamaDiskScan {
            model_dirs: vec![],
            models: vec![],
        },
    }
}

/// Command with the host's own environment (no AppImage library/GTK/Python paths).
fn host_env_command(program: &Path) -> std::process::Command {
    let mut cmd = crate::host_command::host_command(program);
    let vars: Vec<(String, String)> = std::env::vars().collect();
    for (k, v) in appimage_free_env(&vars) {
        match v {
            Some(v) => {
                cmd.env(k, v);
            }
            None => {
                cmd.env_remove(k);
            }
        }
    }
    cmd
}

/// Open the LM Studio app (its window) when it's installed but closed.
#[tauri::command]
pub fn lmstudio_open_app() -> LmStudioStartOutcome {
    let Some(h) = HostDirs::current() else {
        return LmStudioStartOutcome {
            ok: false,
            message: "Home folder not found.".into(),
        };
    };
    let Some(app) = lmstudio_app(&h) else {
        return LmStudioStartOutcome {
            ok: false,
            message: "LM Studio's app wasn't found. Open it from your app menu.".into(),
        };
    };
    match host_env_command(&app)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .spawn()
    {
        Ok(mut child) => {
            // Reap it when LM Studio quits (no zombie process left behind).
            std::thread::spawn(move || {
                let _ = child.wait();
            });
            LmStudioStartOutcome {
                ok: true,
                message: format!("Opening LM Studio ({}).", app.display()),
            }
        }
        Err(e) => LmStudioStartOutcome {
            ok: false,
            message: format!("Could not open LM Studio: {e}"),
        },
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LmStudioStartOutcome {
    pub ok: bool,
    pub message: String,
}

/// Run `lms server start` (LM Studio's own CLI). Waits at most ~40 s.
#[tauri::command]
pub async fn lmstudio_start_server() -> LmStudioStartOutcome {
    tauri::async_runtime::spawn_blocking(|| {
        let Some(h) = HostDirs::current() else {
            return LmStudioStartOutcome {
                ok: false,
                message: "Home folder not found.".into(),
            };
        };
        let Some(cli) = find_cli(&h) else {
            return LmStudioStartOutcome {
                ok: false,
                message:
                    "LM Studio's `lms` tool was not found. Open LM Studio once, then try again."
                        .into(),
            };
        };
        // Host environment: no AppImage library / GTK / Python paths, or LM
        // Studio's own tools (and anything they start) can fail to run.
        let mut cmd = host_env_command(&cli);
        let mut child = match cmd
            .args(["server", "start"])
            .stdout(std::process::Stdio::piped())
            .stderr(std::process::Stdio::piped())
            .spawn()
        {
            Ok(c) => c,
            Err(e) => {
                return LmStudioStartOutcome {
                    ok: false,
                    message: format!("Could not run lms: {e}"),
                }
            }
        };
        for _ in 0..80 {
            match child.try_wait() {
                Ok(Some(status)) => {
                    let out = child.wait_with_output().ok();
                    let text = out
                        .map(|o| {
                            format!(
                                "{}{}",
                                String::from_utf8_lossy(&o.stdout),
                                String::from_utf8_lossy(&o.stderr)
                            )
                        })
                        .unwrap_or_default();
                    return LmStudioStartOutcome {
                        ok: status.success(),
                        message: text.trim().chars().take(400).collect(),
                    };
                }
                Ok(None) => std::thread::sleep(Duration::from_millis(500)),
                Err(e) => {
                    return LmStudioStartOutcome {
                        ok: false,
                        message: e.to_string(),
                    }
                }
            }
        }
        // Still running after 40 s: leave it (it may be the server itself).
        LmStudioStartOutcome {
            ok: true,
            message: "LM Studio is starting its server…".into(),
        }
    })
    .await
    .unwrap_or_else(|e| LmStudioStartOutcome {
        ok: false,
        message: format!("task failed: {e}"),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn linux_home(home: &Path) -> HostDirs {
        HostDirs {
            os: Os::Linux,
            home: home.to_path_buf(),
            local_app_data: None,
            ollama_models_env: None,
        }
    }

    /// StormView-shaped PC (Nov 15): LM Studio "Bionic" AppImage closed, one
    /// model in ~/.lmstudio/models, Ollama models on disk but no Ollama app.
    #[test]
    fn detects_everything_with_both_apps_closed() {
        let tmp = std::env::temp_dir().join(format!("dc-lms-closed-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&tmp);
        let lm = tmp.join(".lmstudio");
        let repo = lm.join("models/lmstudio-community/gemma-4-12B-it-QAT-GGUF");
        std::fs::create_dir_all(&repo).unwrap();
        std::fs::write(repo.join("gemma-4-12B-it-QAT-Q4_0.gguf"), b"x").unwrap();
        std::fs::create_dir_all(lm.join("bin")).unwrap();
        std::fs::write(lm.join("bin/lms"), b"#!/bin/sh").unwrap();
        std::fs::create_dir_all(lm.join("apps/bionic")).unwrap();
        let models = lm.join("models");
        std::fs::write(
            lm.join("apps/bionic/settings.json"),
            format!(r#"{{"downloadsFolder":"{}"}}"#, models.display()),
        )
        .unwrap();
        let app = tmp.join("Applications/Bionic-1.1.7-7-x64.AppImage");
        std::fs::create_dir_all(app.parent().unwrap()).unwrap();
        std::fs::write(&app, b"x").unwrap();
        std::fs::create_dir_all(lm.join(".internal")).unwrap();
        std::fs::write(
            lm.join(".internal/app-install-location.json"),
            format!(r#"{{"path":"{}"}}"#, app.display()),
        )
        .unwrap();
        let man = tmp.join(".ollama/models/manifests/registry.ollama.ai/library/gemma4");
        std::fs::create_dir_all(&man).unwrap();
        std::fs::write(man.join("12b"), b"{}").unwrap();

        let h = linux_home(&tmp);
        let d = detect_in(&h, None);
        assert!(d.installed);
        assert_eq!(d.app_path.as_deref(), Some(app.to_string_lossy().as_ref()));
        assert_eq!(
            d.custom_folder.as_deref(),
            Some(models.to_string_lossy().as_ref())
        );
        assert_eq!(d.model_dirs, vec![models.to_string_lossy().to_string()]);
        assert_eq!(d.disk_models.len(), 1);
        assert_eq!(
            d.disk_models[0].id,
            "lmstudio-community/gemma-4-12B-it-QAT-GGUF"
        );
        assert!(d.cli_path.unwrap().ends_with(".lmstudio/bin/lms"));

        let o = ollama_disk_scan(&h, None);
        assert_eq!(o.models.len(), 1);
        assert_eq!(o.models[0].id, "gemma4:12b");
        assert_eq!(
            o.model_dirs,
            vec![tmp.join(".ollama/models").to_string_lossy().to_string()]
        );
        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[test]
    fn finds_gguf_models_and_skips_vision_projectors() {
        let tmp = std::env::temp_dir().join(format!("dc-lms-{}", std::process::id()));
        let repo = tmp.join(".lmstudio/models/lmstudio-community/gemma-4-12B-it-QAT-GGUF");
        std::fs::create_dir_all(&repo).unwrap();
        std::fs::write(repo.join("gemma-4-12B-it-QAT-Q4_0.gguf"), b"x").unwrap();
        std::fs::write(repo.join("mmproj-gemma-4-12B-it-QAT-BF16.gguf"), b"x").unwrap();
        std::fs::write(repo.join("README.md"), b"x").unwrap();
        let d = detect_in(
            &HostDirs {
                os: Os::Linux,
                home: tmp.clone(),
                local_app_data: None,
                ollama_models_env: None,
            },
            None,
        );
        assert!(d.installed);
        assert_eq!(d.disk_models.len(), 1);
        assert_eq!(
            d.disk_models[0].id,
            "lmstudio-community/gemma-4-12B-it-QAT-GGUF"
        );
        assert_eq!(d.disk_models[0].file, "gemma-4-12B-it-QAT-Q4_0.gguf");
        let _ = std::fs::remove_dir_all(&tmp);
    }

    #[test]
    fn child_env_drops_appimage_bundled_paths() {
        let v = |k: &str, val: &str| (k.to_string(), val.to_string());
        let vars = vec![
            v("APPDIR", "/tmp/.mount_x/"),
            v("PYTHONHOME", "/tmp/.mount_x/usr/"),
            v("GTK_PATH", "/tmp/.mount_x//usr/lib/gtk-3.0"),
            v("PATH", "/tmp/.mount_x/usr/bin:/usr/local/bin:/usr/bin"),
            v("XDG_DATA_DIRS", "/tmp/.mount_x/usr/share/:/usr/share"),
            v("LD_LIBRARY_PATH", "/tmp/.mount_x/usr/lib/"),
            v("GIO_MODULE_DIR", "/tmp/.mount_x/usr/lib/gio/modules"),
            v("APPIMAGE_ORIGINAL_GIO_MODULE_DIR", "/usr/lib/gio/modules"),
            v("HOME", "/home/u"),
        ];
        let out = appimage_free_env(&vars);
        let get = |k: &str| out.iter().find(|(n, _)| n == k).map(|(_, v)| v.clone());
        assert_eq!(get("PYTHONHOME"), Some(None));
        assert_eq!(get("GTK_PATH"), Some(None));
        assert_eq!(get("APPDIR"), Some(None));
        assert_eq!(get("LD_LIBRARY_PATH"), Some(None));
        assert_eq!(get("PATH"), Some(Some("/usr/local/bin:/usr/bin".into())));
        assert_eq!(get("XDG_DATA_DIRS"), Some(Some("/usr/share".into())));
        assert_eq!(
            get("GIO_MODULE_DIR"),
            Some(Some("/usr/lib/gio/modules".into()))
        );
        assert_eq!(get("HOME"), None);
        assert!(appimage_free_env(&[v("HOME", "/home/u")]).is_empty());
    }

    #[test]
    fn nothing_installed() {
        let tmp = std::env::temp_dir().join(format!("dc-lms-empty-{}", std::process::id()));
        std::fs::create_dir_all(&tmp).unwrap();
        let d = detect_in(
            &HostDirs {
                os: Os::Linux,
                home: tmp.clone(),
                local_app_data: None,
                ollama_models_env: None,
            },
            None,
        );
        assert!(!d.installed);
        assert!(d.disk_models.is_empty());
        let _ = std::fs::remove_dir_all(&tmp);
    }
}
