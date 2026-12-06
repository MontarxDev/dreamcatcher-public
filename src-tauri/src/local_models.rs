//! Where local AI apps keep their models, on Linux and Windows, found without
//! either app running. Pure path logic: every function takes the folders it
//! looks in, so both operating systems' layouts are unit-tested on any host.
use serde::Serialize;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Os {
    Linux,
    Windows,
}

/// The few host folders the lookups need.
#[derive(Debug, Clone)]
pub struct HostDirs {
    pub os: Os,
    /// Linux `$HOME`, Windows `%USERPROFILE%`.
    pub home: PathBuf,
    /// Windows `%LOCALAPPDATA%` (installed programs). Unused on Linux.
    pub local_app_data: Option<PathBuf>,
    /// `OLLAMA_MODELS`, when set.
    pub ollama_models_env: Option<PathBuf>,
}

impl HostDirs {
    /// This computer's folders.
    pub fn current() -> Option<Self> {
        let os = if cfg!(windows) {
            Os::Windows
        } else {
            Os::Linux
        };
        Some(HostDirs {
            os,
            home: dirs::home_dir()?,
            local_app_data: local_app_data(),
            ollama_models_env: std::env::var_os("OLLAMA_MODELS")
                .map(PathBuf::from)
                .filter(|p| !p.as_os_str().is_empty()),
        })
    }

    fn exe(&self, name: &str) -> String {
        match self.os {
            Os::Windows => format!("{name}.exe"),
            Os::Linux => name.to_string(),
        }
    }
}

#[cfg(windows)]
fn local_app_data() -> Option<PathBuf> {
    std::env::var_os("LOCALAPPDATA").map(PathBuf::from)
}

#[cfg(not(windows))]
fn local_app_data() -> Option<PathBuf> {
    None
}

fn push_unique(list: &mut Vec<PathBuf>, p: PathBuf) {
    if !list.contains(&p) {
        list.push(p);
    }
}

// ── LM Studio ──────────────────────────────────────────────────────────────

/// LM Studio's home: `~/.lmstudio-home-pointer` names it when moved,
/// otherwise `~/.lmstudio` (same on Windows under `%USERPROFILE%`).
pub fn lmstudio_home(h: &HostDirs) -> PathBuf {
    let pointer = h.home.join(".lmstudio-home-pointer");
    if let Ok(text) = std::fs::read_to_string(&pointer) {
        let t = text.trim();
        if !t.is_empty() && Path::new(t).is_dir() {
            return PathBuf::from(t);
        }
    }
    h.home.join(".lmstudio")
}

/// Settings files that may hold LM Studio's "downloadsFolder" (the models
/// folder the user picked in My Models). Newest app layout first.
pub fn lmstudio_settings_files(h: &HostDirs) -> Vec<PathBuf> {
    let lm_home = lmstudio_home(h);
    let mut out = Vec::new();
    if let Ok(apps) = std::fs::read_dir(lm_home.join("apps")) {
        let mut found: Vec<PathBuf> = apps
            .flatten()
            .map(|e| e.path().join("settings.json"))
            .filter(|p| p.is_file())
            .collect();
        found.sort();
        out.extend(found);
    }
    for p in [
        lm_home.join("settings.json"),
        lm_home.join(".internal").join("user-settings.json"),
        h.home
            .join(".cache")
            .join("lm-studio")
            .join("settings.json"),
    ] {
        if p.is_file() {
            push_unique(&mut out, p);
        }
    }
    out
}

/// The custom models folder from LM Studio's own settings, if any.
pub fn lmstudio_custom_folder(h: &HostDirs) -> Option<PathBuf> {
    lmstudio_settings_files(h).into_iter().find_map(|f| {
        let text = std::fs::read_to_string(f).ok()?;
        let v: serde_json::Value = serde_json::from_str(&text).ok()?;
        let s = v.get("downloadsFolder")?.as_str()?.trim().to_string();
        (!s.is_empty()).then(|| PathBuf::from(s))
    })
}

/// Model folders to scan, in order: the user's override, LM Studio's own
/// setting, then the defaults. Only folders that exist are returned.
pub fn lmstudio_model_dirs(h: &HostDirs, override_dir: Option<&Path>) -> Vec<PathBuf> {
    let mut out = Vec::new();
    if let Some(o) = override_dir {
        push_unique(&mut out, o.to_path_buf());
    }
    if let Some(c) = lmstudio_custom_folder(h) {
        push_unique(&mut out, c);
    }
    push_unique(&mut out, lmstudio_home(h).join("models"));
    push_unique(
        &mut out,
        h.home.join(".cache").join("lm-studio").join("models"),
    );
    out.retain(|d| d.is_dir());
    out
}

/// The `lms` command-line tool that LM Studio installs for itself.
pub fn lmstudio_cli(h: &HostDirs) -> Option<PathBuf> {
    let p = lmstudio_home(h).join("bin").join(h.exe("lms"));
    p.is_file().then_some(p)
}

fn looks_like_lmstudio_app(name: &str, os: Os) -> bool {
    let n = name.to_ascii_lowercase();
    let is_lm = n.contains("lm-studio")
        || n.contains("lm_studio")
        || n.contains("lmstudio")
        || n.contains("lm studio")
        || n.starts_with("bionic");
    match os {
        Os::Linux => is_lm && n.ends_with(".appimage"),
        Os::Windows => is_lm && n.ends_with(".exe"),
    }
}

/// The LM Studio app itself (so it can be opened while it's closed).
/// LM Studio records where it was last run; otherwise look in the usual spots.
pub fn lmstudio_app(h: &HostDirs) -> Option<PathBuf> {
    let recorded = lmstudio_home(h)
        .join(".internal")
        .join("app-install-location.json");
    if let Ok(text) = std::fs::read_to_string(recorded) {
        if let Ok(v) = serde_json::from_str::<serde_json::Value>(&text) {
            if let Some(p) = v.get("path").and_then(|p| p.as_str()) {
                let p = PathBuf::from(p);
                if p.is_file() {
                    return Some(p);
                }
            }
        }
    }
    match h.os {
        Os::Windows => {
            let base = h.local_app_data.clone()?;
            ["LM Studio", "lm-studio"]
                .iter()
                .map(|d| base.join("Programs").join(d).join("LM Studio.exe"))
                .find(|p| p.is_file())
        }
        Os::Linux => {
            let dirs = [
                h.home.join("Applications"),
                h.home.join("Downloads"),
                h.home.join("Desktop"),
                h.home.join(".local").join("bin"),
                PathBuf::from("/opt"),
            ];
            for d in dirs {
                let Ok(entries) = std::fs::read_dir(&d) else {
                    continue;
                };
                let mut hits: Vec<PathBuf> = entries
                    .flatten()
                    .filter(|e| {
                        looks_like_lmstudio_app(&e.file_name().to_string_lossy(), Os::Linux)
                    })
                    .map(|e| e.path())
                    .filter(|p| p.is_file())
                    .collect();
                hits.sort();
                if let Some(last) = hits.pop() {
                    return Some(last); // newest version sorts last
                }
            }
            None
        }
    }
}

// ── Ollama ─────────────────────────────────────────────────────────────────

/// Ollama model folders: `OLLAMA_MODELS`, the user's override, then defaults
/// (Linux user + system service; Windows `%USERPROFILE%\.ollama\models`).
pub fn ollama_model_dirs(h: &HostDirs, override_dir: Option<&Path>) -> Vec<PathBuf> {
    let mut out = Vec::new();
    if let Some(o) = override_dir {
        push_unique(&mut out, o.to_path_buf());
    }
    if let Some(e) = &h.ollama_models_env {
        push_unique(&mut out, e.clone());
    }
    push_unique(&mut out, h.home.join(".ollama").join("models"));
    if h.os == Os::Linux {
        push_unique(&mut out, PathBuf::from("/usr/share/ollama/.ollama/models"));
        push_unique(&mut out, PathBuf::from("/var/lib/ollama/.ollama/models"));
    }
    out.retain(|d| d.join("manifests").is_dir());
    out
}

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct DiskModel {
    /// Name the app uses: "gemma4:12b", or "publisher/repo" for LM Studio.
    pub id: String,
    pub folder: String,
}

/// Installed Ollama models, read from `manifests/<host>/<namespace>/<model>/<tag>`.
/// Library models drop the default host and "library/" prefix, like `ollama list`.
pub fn ollama_disk_models(dir: &Path) -> Vec<DiskModel> {
    let mut out = Vec::new();
    let manifests = dir.join("manifests");
    let Ok(hosts) = std::fs::read_dir(&manifests) else {
        return out;
    };
    for host in hosts.flatten() {
        let host_name = host.file_name().to_string_lossy().to_string();
        let Ok(namespaces) = std::fs::read_dir(host.path()) else {
            continue;
        };
        for ns in namespaces.flatten() {
            let ns_name = ns.file_name().to_string_lossy().to_string();
            let Ok(models) = std::fs::read_dir(ns.path()) else {
                continue;
            };
            for m in models.flatten() {
                let model = m.file_name().to_string_lossy().to_string();
                let Ok(tags) = std::fs::read_dir(m.path()) else {
                    continue;
                };
                for t in tags.flatten() {
                    if !t.path().is_file() {
                        continue;
                    }
                    let tag = t.file_name().to_string_lossy().to_string();
                    let base = if host_name == "registry.ollama.ai" {
                        if ns_name == "library" {
                            model.clone()
                        } else {
                            format!("{ns_name}/{model}")
                        }
                    } else {
                        format!("{host_name}/{ns_name}/{model}")
                    };
                    out.push(DiskModel {
                        id: format!("{base}:{tag}"),
                        folder: dir.to_string_lossy().to_string(),
                    });
                }
            }
        }
    }
    out.sort_by(|a, b| a.id.cmp(&b.id));
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn tmp(name: &str) -> PathBuf {
        let p = std::env::temp_dir().join(format!("dc-lm-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&p);
        fs::create_dir_all(&p).unwrap();
        p
    }

    fn touch(p: &Path) {
        fs::create_dir_all(p.parent().unwrap()).unwrap();
        fs::write(p, b"x").unwrap();
    }

    fn linux(home: &Path) -> HostDirs {
        HostDirs {
            os: Os::Linux,
            home: home.into(),
            local_app_data: None,
            ollama_models_env: None,
        }
    }

    #[test]
    fn linux_bionic_layout_like_the_test_machine() {
        let home = tmp("linux");
        let lm = home.join(".lmstudio");
        touch(&lm.join(
            "models/lmstudio-community/gemma-4-12B-it-QAT-GGUF/gemma-4-12B-it-QAT-Q4_0.gguf",
        ));
        touch(&lm.join("bin/lms"));
        let app = home.join("Applications/Bionic-1.1.7-7-x64.AppImage");
        touch(&app);
        fs::create_dir_all(lm.join("apps/bionic")).unwrap();
        fs::write(
            lm.join("apps/bionic/settings.json"),
            format!(r#"{{"downloadsFolder":"{}"}}"#, lm.join("models").display()),
        )
        .unwrap();
        fs::create_dir_all(lm.join(".internal")).unwrap();
        fs::write(
            lm.join(".internal/app-install-location.json"),
            format!(r#"{{"path":"{}"}}"#, app.display()),
        )
        .unwrap();
        let h = linux(&home);
        assert_eq!(lmstudio_custom_folder(&h), Some(lm.join("models")));
        assert_eq!(lmstudio_model_dirs(&h, None), vec![lm.join("models")]);
        assert_eq!(lmstudio_cli(&h), Some(lm.join("bin/lms")));
        assert_eq!(lmstudio_app(&h), Some(app));
        let _ = fs::remove_dir_all(&home);
    }

    #[test]
    fn custom_models_folder_and_override_come_first() {
        let home = tmp("custom");
        let custom = home.join("big-disk/llms");
        fs::create_dir_all(&custom).unwrap();
        fs::create_dir_all(home.join(".lmstudio/models")).unwrap();
        fs::create_dir_all(home.join(".cache/lm-studio")).unwrap();
        fs::write(
            home.join(".cache/lm-studio/settings.json"),
            format!(r#"{{"downloadsFolder":"{}"}}"#, custom.display()),
        )
        .unwrap();
        let mine = home.join("mine");
        fs::create_dir_all(&mine).unwrap();
        let h = linux(&home);
        assert_eq!(
            lmstudio_model_dirs(&h, Some(&mine)),
            vec![mine.clone(), custom.clone(), home.join(".lmstudio/models")]
        );
        // A folder that doesn't exist is skipped.
        assert_eq!(lmstudio_model_dirs(&h, Some(&home.join("gone")))[0], custom);
        let _ = fs::remove_dir_all(&home);
    }

    #[test]
    fn home_pointer_moves_lmstudio_home() {
        let home = tmp("pointer");
        let moved = home.join("elsewhere/.lmstudio");
        touch(&moved.join("bin/lms"));
        fs::write(
            home.join(".lmstudio-home-pointer"),
            moved.display().to_string(),
        )
        .unwrap();
        let h = linux(&home);
        assert_eq!(lmstudio_home(&h), moved);
        assert_eq!(lmstudio_cli(&h), Some(moved.join("bin/lms")));
        let _ = fs::remove_dir_all(&home);
    }

    #[test]
    fn linux_appimage_found_in_downloads_when_not_recorded() {
        let home = tmp("dl");
        touch(&home.join("Downloads/LM-Studio-0.3.30-1-x64.AppImage"));
        touch(&home.join("Downloads/LM-Studio-0.3.31-2-x64.AppImage"));
        touch(&home.join("Downloads/notes.txt"));
        assert_eq!(
            lmstudio_app(&linux(&home)),
            Some(home.join("Downloads/LM-Studio-0.3.31-2-x64.AppImage"))
        );
        let _ = fs::remove_dir_all(&home);
    }

    #[test]
    fn windows_layout() {
        let root = tmp("win");
        let profile = root.join("Users/Davis");
        let local = profile.join("AppData/Local");
        touch(&profile.join(".lmstudio/bin/lms.exe"));
        touch(&profile.join(".lmstudio/models/bartowski/Qwen3-8B-GGUF/Qwen3-8B-Q4_K_M.gguf"));
        touch(&local.join("Programs/LM Studio/LM Studio.exe"));
        touch(&profile.join(".ollama/models/manifests/registry.ollama.ai/library/gemma4/12b"));
        let h = HostDirs {
            os: Os::Windows,
            home: profile.clone(),
            local_app_data: Some(local.clone()),
            ollama_models_env: None,
        };
        assert_eq!(
            lmstudio_cli(&h),
            Some(profile.join(".lmstudio/bin/lms.exe"))
        );
        assert_eq!(
            lmstudio_app(&h),
            Some(local.join("Programs/LM Studio/LM Studio.exe"))
        );
        assert_eq!(
            lmstudio_model_dirs(&h, None),
            vec![profile.join(".lmstudio/models")]
        );
        let od = ollama_model_dirs(&h, None);
        assert_eq!(od, vec![profile.join(".ollama/models")]);
        assert_eq!(ollama_disk_models(&od[0])[0].id, "gemma4:12b");
        // Linux-only system folders never appear on Windows.
        assert!(!looks_like_lmstudio_app("LM-Studio.AppImage", Os::Windows));
        let _ = fs::remove_dir_all(&root);
    }

    #[test]
    fn ollama_models_from_manifests_without_ollama_running() {
        let home = tmp("ollama");
        let m = home.join(".ollama/models/manifests");
        touch(&m.join("registry.ollama.ai/library/gemma4/12b"));
        touch(&m.join("registry.ollama.ai/library/nomic-embed-text/latest"));
        touch(&m.join("registry.ollama.ai/someone/storyteller/q4"));
        touch(&m.join("hf.co/bartowski/Qwen3-8B-GGUF/Q4_K_M"));
        let ids: Vec<String> = ollama_disk_models(&home.join(".ollama/models"))
            .into_iter()
            .map(|d| d.id)
            .collect();
        assert_eq!(
            ids,
            vec![
                "gemma4:12b",
                "hf.co/bartowski/Qwen3-8B-GGUF:Q4_K_M",
                "nomic-embed-text:latest",
                "someone/storyteller:q4"
            ]
        );
        let _ = fs::remove_dir_all(&home);
    }

    #[test]
    fn ollama_env_and_override_folders() {
        let home = tmp("oenv");
        let env_dir = home.join("models-env");
        let over = home.join("models-mine");
        fs::create_dir_all(env_dir.join("manifests")).unwrap();
        fs::create_dir_all(over.join("manifests")).unwrap();
        let mut h = linux(&home);
        h.ollama_models_env = Some(env_dir.clone());
        let dirs = ollama_model_dirs(&h, Some(&over));
        assert_eq!(&dirs[..2], &[over, env_dir]);
        let _ = fs::remove_dir_all(&home);
    }
}
