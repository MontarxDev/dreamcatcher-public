//! Spawn host tools without the AppImage's bundled libraries or runtime paths.
//!
//! Inside an AppImage, the runtime rewrites `LD_LIBRARY_PATH` / `LD_PRELOAD` /
//! `LD_AUDIT` and exports `APPDIR`-rooted paths (`PYTHONHOME`, `GTK_PATH`,
//! `GIO_MODULE_DIR`, `PATH`, `XDG_DATA_DIRS`, …). Host tools such as
//! `tesseract`, `xdg-open`, `ollama`, or LM Studio's `lms` fail to start if
//! those leak into child processes.

use std::ffi::OsStr;
use std::process::Command;

const LIB_PATH_VARS: &[&str] = &["LD_LIBRARY_PATH", "LD_PRELOAD", "LD_AUDIT"];

pub fn inside_appimage(vars: &[(String, String)]) -> bool {
    vars.iter()
        .any(|(k, v)| (k == "APPIMAGE" || k == "APPDIR") && !v.is_empty())
}

/// Environment overrides to apply before spawning a host process from an AppImage.
/// `Some(value)` sets the variable; `None` removes it.
///
/// Always restores or clears `LIB_PATH_VARS`. When `APPDIR` is set, also scrubs
/// any other variable whose value points into `APPDIR`: a saved
/// `APPIMAGE_ORIGINAL_<NAME>` wins, `:`-separated lists drop bundled entries,
/// and anything else pointing into `APPDIR` is removed.
pub fn host_env_overrides(vars: &[(String, String)]) -> Vec<(String, Option<String>)> {
    if !inside_appimage(vars) {
        return Vec::new();
    }

    let original = |k: &str| {
        let key = format!("APPIMAGE_ORIGINAL_{k}");
        vars.iter()
            .find(|(n, _)| *n == key)
            .map(|(_, v)| v.clone())
    };

    let mut out: Vec<(String, Option<String>)> = LIB_PATH_VARS
        .iter()
        .map(|var| {
            let restored = original(var).filter(|v| !v.is_empty());
            ((*var).to_string(), restored)
        })
        .collect();

    let Some(appdir) = vars
        .iter()
        .find(|(k, _)| k == "APPDIR")
        .map(|(_, v)| v.trim_end_matches('/').to_string())
        .filter(|v| !v.is_empty())
    else {
        return out;
    };

    for (k, v) in vars {
        if !v.contains(&appdir) || LIB_PATH_VARS.contains(&k.as_str()) {
            continue;
        }
        if let Some(orig) = original(k) {
            out.push((k.clone(), Some(orig).filter(|o| !o.is_empty())));
            continue;
        }
        if k != "APPDIR" && v.contains(':') {
            let kept: Vec<&str> = v
                .split(':')
                .filter(|part| !part.is_empty() && !part.contains(&appdir))
                .collect();
            if !kept.is_empty() {
                out.push((k.clone(), Some(kept.join(":"))));
                continue;
            }
        }
        out.push((k.clone(), None));
    }

    out
}

pub fn host_command<S: AsRef<OsStr>>(program: S) -> Command {
    let mut cmd = Command::new(program);
    let vars: Vec<(String, String)> = std::env::vars().collect();
    for (var, value) in host_env_overrides(&vars) {
        match value {
            Some(value) => {
                cmd.env(var, value);
            }
            None => {
                cmd.env_remove(var);
            }
        }
    }
    cmd
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::{Path, PathBuf};

    fn env_of(pairs: &[(&str, &str)]) -> Vec<(String, String)> {
        pairs
            .iter()
            .map(|(k, v)| ((*k).to_string(), (*v).to_string()))
            .collect()
    }

    fn lookup(overrides: &[(String, Option<String>)], key: &str) -> Option<Option<String>> {
        overrides
            .iter()
            .find(|(k, _)| k == key)
            .map(|(_, v)| v.clone())
    }

    #[test]
    fn outside_an_appimage_the_host_environment_is_left_alone() {
        assert!(host_env_overrides(&env_of(&[
            ("LD_LIBRARY_PATH", "/opt/bundled"),
            ("HOME", "/home/u"),
        ]))
        .is_empty());
    }

    #[test]
    fn appimage_restores_the_original_library_path() {
        let overrides = host_env_overrides(&env_of(&[
            ("APPIMAGE", "/home/writer/DreamCatcher.AppImage"),
            ("LD_LIBRARY_PATH", "/tmp/AppDir/usr/lib"),
            ("APPIMAGE_ORIGINAL_LD_LIBRARY_PATH", "/usr/lib"),
            ("LD_PRELOAD", "/tmp/AppDir/usr/lib/libssl.so"),
        ]));
        assert_eq!(
            lookup(&overrides, "LD_LIBRARY_PATH"),
            Some(Some("/usr/lib".into()))
        );
        assert_eq!(lookup(&overrides, "LD_PRELOAD"), Some(None));
        assert_eq!(lookup(&overrides, "LD_AUDIT"), Some(None));
    }

    #[test]
    fn appimage_clears_a_library_path_that_had_no_original() {
        let overrides = host_env_overrides(&env_of(&[
            ("APPDIR", "/tmp/AppDir"),
            ("LD_LIBRARY_PATH", "/tmp/AppDir/usr/lib"),
            ("APPIMAGE_ORIGINAL_LD_LIBRARY_PATH", ""),
        ]));
        assert_eq!(lookup(&overrides, "LD_LIBRARY_PATH"), Some(None));
    }

    #[test]
    fn appimage_drops_bundled_runtime_paths_for_every_host_command() {
        let overrides = host_env_overrides(&env_of(&[
            ("APPDIR", "/tmp/.mount_x/"),
            ("PYTHONHOME", "/tmp/.mount_x/usr/"),
            ("GTK_PATH", "/tmp/.mount_x//usr/lib/gtk-3.0"),
            ("PATH", "/tmp/.mount_x/usr/bin:/usr/local/bin:/usr/bin"),
            ("XDG_DATA_DIRS", "/tmp/.mount_x/usr/share/:/usr/share"),
            ("LD_LIBRARY_PATH", "/tmp/.mount_x/usr/lib/"),
            ("GIO_MODULE_DIR", "/tmp/.mount_x/usr/lib/gio/modules"),
            ("APPIMAGE_ORIGINAL_GIO_MODULE_DIR", "/usr/lib/gio/modules"),
            ("HOME", "/home/u"),
        ]));
        assert_eq!(lookup(&overrides, "PYTHONHOME"), Some(None));
        assert_eq!(lookup(&overrides, "GTK_PATH"), Some(None));
        assert_eq!(lookup(&overrides, "APPDIR"), Some(None));
        assert_eq!(lookup(&overrides, "LD_LIBRARY_PATH"), Some(None));
        assert_eq!(
            lookup(&overrides, "PATH"),
            Some(Some("/usr/local/bin:/usr/bin".into()))
        );
        assert_eq!(
            lookup(&overrides, "XDG_DATA_DIRS"),
            Some(Some("/usr/share".into()))
        );
        assert_eq!(
            lookup(&overrides, "GIO_MODULE_DIR"),
            Some(Some("/usr/lib/gio/modules".into()))
        );
        assert_eq!(lookup(&overrides, "HOME"), None);
    }

    fn walk_rs(dir: &Path, out: &mut Vec<PathBuf>) {
        let Ok(entries) = std::fs::read_dir(dir) else {
            return;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                walk_rs(&path, out);
            } else if path.extension().and_then(|e| e.to_str()) == Some("rs") {
                out.push(path);
            }
        }
    }

    /// Guard: production Rust code must spawn subprocesses through
    /// `crate::host_command::host_command` so AppImage bundled library/GTK/
    /// Python/PATH variables never leak into child tools (regression: PR #151/#152).
    #[test]
    fn production_code_uses_host_command_instead_of_command_new() {
        let src_root = Path::new(env!("CARGO_MANIFEST_DIR")).join("src");
        let mut files = Vec::new();
        walk_rs(&src_root, &mut files);
        files.sort();
        assert!(files.len() > 10, "expected Rust source files under src/");

        let mut hits = Vec::new();
        for file in files {
            let rel = file
                .strip_prefix(&src_root)
                .unwrap_or(&file)
                .to_string_lossy()
                .to_string();
            if rel == "host_command.rs" {
                continue;
            }
            let content = std::fs::read_to_string(&file).unwrap();
            for (idx, line) in content.lines().enumerate() {
                let trimmed = line.trim();
                // Stop scanning at the inline unit-test module.
                if trimmed == "#[cfg(test)]" {
                    break;
                }
                let code = trimmed.split("//").next().unwrap_or("");
                if code.contains("Command::new(") {
                    hits.push(format!("src/{rel}:{}: {trimmed}", idx + 1));
                }
            }
        }

        assert!(
            hits.is_empty(),
            "Direct Command::new() found outside host_command.rs:\n{}\n\
             Use crate::host_command::host_command(...) so AppImage paths never leak into child processes.",
            hits.join("\n")
        );
    }
}
