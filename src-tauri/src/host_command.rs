//! Spawn system tools without the AppImage's bundled library path.
//!
//! The AppImage runtime points `LD_LIBRARY_PATH` (and sometimes `LD_PRELOAD`)
//! at older bundled libraries. A system binary such as `tesseract` then fails
//! to start, which is not the same as "not installed".

use std::ffi::OsStr;
use std::process::Command;

/// Linker variables the AppImage runtime rewrites. Each is restored from
/// `APPIMAGE_ORIGINAL_<NAME>` when that was saved, and cleared otherwise.
const LIB_PATH_VARS: &[&str] = &["LD_LIBRARY_PATH", "LD_PRELOAD", "LD_AUDIT"];

pub fn inside_appimage(env: impl Fn(&str) -> Option<String>) -> bool {
    env("APPIMAGE").is_some() || env("APPDIR").is_some()
}

/// `Some(value)` sets the variable. `None` removes it.
pub fn host_lib_overrides(env: impl Fn(&str) -> Option<String>) -> Vec<(&'static str, Option<String>)> {
    if !inside_appimage(&env) {
        return Vec::new();
    }
    LIB_PATH_VARS
        .iter()
        .map(|var| {
            let key = format!("APPIMAGE_ORIGINAL_{var}");
            let restored = env(&key).filter(|value| !value.is_empty());
            (*var, restored)
        })
        .collect()
}

pub fn host_command<S: AsRef<OsStr>>(program: S) -> Command {
    let mut cmd = Command::new(program);
    for (var, value) in host_lib_overrides(|name| std::env::var(name).ok()) {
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

    fn env_of<'a>(pairs: &'a [(&'a str, &'a str)]) -> impl Fn(&str) -> Option<String> + 'a {
        move |name| {
            pairs
                .iter()
                .find(|(key, _)| *key == name)
                .map(|(_, value)| (*value).to_string())
        }
    }

    #[test]
    fn outside_an_appimage_the_host_environment_is_left_alone() {
        assert!(host_lib_overrides(env_of(&[("LD_LIBRARY_PATH", "/opt/bundled")])).is_empty());
    }

    #[test]
    fn appimage_restores_the_original_library_path() {
        let overrides = host_lib_overrides(env_of(&[
            ("APPIMAGE", "/home/writer/DreamCatcher.AppImage"),
            ("LD_LIBRARY_PATH", "/tmp/AppDir/usr/lib"),
            ("APPIMAGE_ORIGINAL_LD_LIBRARY_PATH", "/usr/lib"),
            ("LD_PRELOAD", "/tmp/AppDir/usr/lib/libssl.so"),
        ]));
        assert!(overrides.contains(&("LD_LIBRARY_PATH", Some("/usr/lib".into()))));
        assert!(overrides.contains(&("LD_PRELOAD", None)));
        assert!(overrides.contains(&("LD_AUDIT", None)));
    }

    #[test]
    fn appimage_clears_a_library_path_that_had_no_original() {
        let overrides = host_lib_overrides(env_of(&[
            ("APPDIR", "/tmp/AppDir"),
            ("LD_LIBRARY_PATH", "/tmp/AppDir/usr/lib"),
            ("APPIMAGE_ORIGINAL_LD_LIBRARY_PATH", ""),
        ]));
        assert!(overrides.contains(&("LD_LIBRARY_PATH", None)));
    }
}
