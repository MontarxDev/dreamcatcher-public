//! User-level Linux menu entry for the running AppImage.
//!
//! Only these paths under the XDG data home are ever read or written:
//! - `applications/dreamcatcher.desktop`
//! - `icons/hicolor/{32x32,128x128,256x256}/apps/dreamcatcher.png`
//!
//! A desktop file is ours only when it contains [`MANAGED_MARK`]. An icon is
//! ours only when its bytes match the icon we install. Anything else at those
//! paths is left alone.

use std::fs;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
pub const DESKTOP_FILE_NAME: &str = "dreamcatcher.desktop";
pub const ICON_FILE_NAME: &str = "dreamcatcher.png";
/// Freedesktop extension key. Remove and repair refuse files without it.
pub const MANAGED_MARK: &str = "X-DreamCatcher-Managed=true";
/// Observed `WM_CLASS` of the AppImage window (`dreamcatcher-app`), which is
/// also what the Tauri bundler writes. The dock groups on this, not the file name.
pub const STARTUP_WM_CLASS: &str = "dreamcatcher-app";

pub fn mime_xml() -> &'static str {
    "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n\
     <mime-info xmlns=\"http://www.freedesktop.org/standards/shared-mime-info\">\n\
       <mime-type type=\"application/x-dreamcatcher-backup\">\n\
         <comment>DreamCatcher backup</comment>\n\
         <glob pattern=\"*.dcbackup\"/>\n\
       </mime-type>\n\
     </mime-info>\n"
}

fn mime_rel() -> PathBuf {
    PathBuf::from("mime")
        .join("packages")
        .join("dreamcatcher-backup.xml")
}

struct IconAsset {
    size: &'static str,
    bytes: &'static [u8],
}

fn icon_assets() -> &'static [IconAsset] {
    const ICONS: &[IconAsset] = &[
        IconAsset {
            size: "32x32",
            bytes: include_bytes!("../icons/32x32.png"),
        },
        IconAsset {
            size: "128x128",
            bytes: include_bytes!("../icons/128x128.png"),
        },
        IconAsset {
            size: "256x256",
            bytes: include_bytes!("../icons/128x128@2x.png"),
        },
    ];
    ICONS
}

pub fn xdg_data_home() -> PathBuf {
    dirs::data_dir().unwrap_or_else(|| PathBuf::from(".").join(".local").join("share"))
}

fn desktop_rel() -> PathBuf {
    PathBuf::from("applications").join(DESKTOP_FILE_NAME)
}

fn icon_rel(size: &str) -> PathBuf {
    PathBuf::from("icons")
        .join("hicolor")
        .join(size)
        .join("apps")
        .join(ICON_FILE_NAME)
}

fn quote_exec_arg(path: &str) -> Result<String, String> {
    if path.is_empty() || !path.starts_with('/') {
        return Err("The AppImage path has to be absolute.".into());
    }
    if path.chars().any(|c| c.is_control()) {
        return Err("The AppImage path cannot contain control characters.".into());
    }
    let mut out = String::from("\"");
    for c in path.chars() {
        if matches!(c, '\\' | '"' | '`' | '$') {
            out.push('\\');
        }
        out.push(c);
    }
    out.push('"');
    Ok(out)
}

pub fn desktop_file_contents(appimage: &str) -> Result<String, String> {
    let exec = quote_exec_arg(appimage)?;
    Ok(format!(
        "# All rights reserved, Copyright (c) 2026 MontarxDev\n\
         [Desktop Entry]\n\
         Type=Application\n\
         Name=DreamCatcher\n\
         Comment=Local writing assistant\n\
         Exec={exec} %U\n\
         Icon=dreamcatcher\n\
         Terminal=false\n\
         Categories=Office;\n\
         StartupWMClass={STARTUP_WM_CLASS}\n\
         {MANAGED_MARK}\n"
    ))
}

fn parse_exec_path(text: &str) -> Option<String> {
    let rest = text
        .lines()
        .find_map(|line| line.trim().strip_prefix("Exec="))?;
    unquote_exec(rest.trim())
}

fn unquote_exec(rest: &str) -> Option<String> {
    if let Some(inner) = rest.strip_prefix('"') {
        let mut path = String::new();
        let mut chars = inner.chars();
        while let Some(c) = chars.next() {
            if c == '\\' {
                path.push(chars.next()?);
                continue;
            }
            if c == '"' {
                return Some(path);
            }
            path.push(c);
        }
        return None;
    }
    rest.split_whitespace().next().map(str::to_string)
}

pub fn is_managed(text: &str) -> bool {
    text.lines().any(|line| line.trim() == MANAGED_MARK)
}

fn write_bytes(path: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::write(path, bytes).map_err(|e| e.to_string())
}

/// `refresh` runs `update-desktop-database` when that tool is on `PATH`.
pub fn install(data_home: &Path, appimage: &str, refresh: bool) -> Result<(), String> {
    let contents = desktop_file_contents(appimage)?;
    let desktop = data_home.join(desktop_rel());
    if desktop.is_file() {
        let existing = fs::read_to_string(&desktop).unwrap_or_default();
        if !existing.is_empty() && !is_managed(&existing) {
            return Err(
                "A menu entry named dreamcatcher.desktop already exists and was not created by DreamCatcher."
                    .into(),
            );
        }
    }
    write_bytes(&desktop, contents.as_bytes())?;
    remove_our_mime_package(data_home);
    for icon in icon_assets() {
        let path = data_home.join(icon_rel(icon.size));
        if path.is_file() {
            let existing = fs::read(&path).unwrap_or_default();
            if existing.as_slice() != icon.bytes {
                continue;
            }
        }
        write_bytes(&path, icon.bytes)?;
    }
    if refresh {
        refresh_desktop_database(data_home);
        refresh_mime_database(data_home);
    }
    Ok(())
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RemoveReport {
    pub removed_desktop: bool,
    pub removed_icons: usize,
    pub left_unmanaged_desktop: bool,
    pub left_foreign_icons: usize,
}

pub fn remove(data_home: &Path, refresh: bool) -> Result<RemoveReport, String> {
    let mut report = RemoveReport {
        removed_desktop: false,
        removed_icons: 0,
        left_unmanaged_desktop: false,
        left_foreign_icons: 0,
    };
    let desktop = data_home.join(desktop_rel());
    if desktop.is_file() {
        let text = fs::read_to_string(&desktop).map_err(|e| e.to_string())?;
        if is_managed(&text) {
            fs::remove_file(&desktop).map_err(|e| e.to_string())?;
            report.removed_desktop = true;
        } else {
            report.left_unmanaged_desktop = true;
        }
    }
    for icon in icon_assets() {
        let path = data_home.join(icon_rel(icon.size));
        if !path.is_file() {
            continue;
        }
        let bytes = fs::read(&path).map_err(|e| e.to_string())?;
        if bytes == icon.bytes {
            fs::remove_file(&path).map_err(|e| e.to_string())?;
            report.removed_icons += 1;
        } else {
            report.left_foreign_icons += 1;
        }
    }
    remove_our_mime_package(data_home);
    if refresh && report.removed_desktop {
        refresh_desktop_database(data_home);
        refresh_mime_database(data_home);
    }
    Ok(report)
}

fn remove_our_mime_package(data_home: &Path) {
    let mime = data_home.join(mime_rel());
    if !mime.is_file() {
        return;
    }
    let bytes = fs::read(&mime).unwrap_or_default();
    if bytes == mime_xml().as_bytes() {
        let _ = fs::remove_file(&mime);
    }
}

pub fn remove_message(report: &RemoveReport) -> String {
    if report.left_unmanaged_desktop {
        return "The menu entry was not created by DreamCatcher, so it was left in place.".into();
    }
    if report.removed_desktop {
        return "Removed DreamCatcher from the app menu.".into();
    }
    "DreamCatcher is not in the app menu.".into()
}

/// Rewrites a managed entry when `APPIMAGE` no longer matches `Exec`.
/// Does not create an entry that was never installed.
pub fn repair_if_moved(data_home: &Path, appimage: &str) -> Result<bool, String> {
    let desktop = data_home.join(desktop_rel());
    if !desktop.is_file() {
        return Ok(false);
    }
    let text = fs::read_to_string(&desktop).map_err(|e| e.to_string())?;
    if !is_managed(&text) {
        return Ok(false);
    }
    if parse_exec_path(&text).as_deref() == Some(appimage) {
        return Ok(false);
    }
    let contents = desktop_file_contents(appimage)?;
    write_bytes(&desktop, contents.as_bytes())?;
    remove_our_mime_package(data_home);
    Ok(true)
}

pub fn repair_launch_entry() -> bool {
    let Ok(path) = std::env::var("APPIMAGE") else {
        return false;
    };
    if path.is_empty() {
        return false;
    }
    let home = xdg_data_home();
    match repair_if_moved(&home, &path) {
        Ok(true) => {
            refresh_desktop_database(&home);
            true
        }
        _ => false,
    }
}

#[derive(Debug, Clone, serde::Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct DesktopStatus {
    pub appimage: Option<String>,
    pub installed: bool,
    pub exec_matches: bool,
}

pub fn status(data_home: &Path, appimage: Option<&str>) -> DesktopStatus {
    let desktop = data_home.join(desktop_rel());
    let text = fs::read_to_string(&desktop).unwrap_or_default();
    let installed = desktop.is_file() && is_managed(&text);
    let exec_matches =
        installed && appimage.is_some_and(|path| parse_exec_path(&text).as_deref() == Some(path));
    DesktopStatus {
        appimage: appimage.map(str::to_string),
        installed,
        exec_matches,
    }
}

fn refresh_desktop_database(data_home: &Path) {
    let dir = data_home.join("applications");
    match crate::host_command::host_command("update-desktop-database").arg(&dir).status() {
        Err(err) if err.kind() == ErrorKind::NotFound => {}
        _ => {}
    }
}

fn refresh_mime_database(data_home: &Path) {
    let dir = data_home.join("mime");
    match crate::host_command::host_command("update-mime-database").arg(&dir).status() {
        Err(err) if err.kind() == ErrorKind::NotFound => {}
        _ => {}
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    static N: AtomicU64 = AtomicU64::new(0);

    fn temp_home() -> PathBuf {
        let id = N.fetch_add(1, Ordering::Relaxed);
        let path = std::env::temp_dir().join(format!("dc-desktop-{}-{id}", std::process::id()));
        let _ = fs::remove_dir_all(&path);
        fs::create_dir_all(&path).unwrap();
        path
    }

    fn appimage(name: &str) -> String {
        format!("/opt/apps/{name}")
    }

    #[test]
    fn install_writes_only_the_managed_entry_and_matching_icons() {
        let home = temp_home();
        let decoy_desktop = home.join("applications").join("other.desktop");
        let decoy_icon = home.join("icons/hicolor/32x32/apps/other.png");
        fs::create_dir_all(decoy_desktop.parent().unwrap()).unwrap();
        fs::create_dir_all(decoy_icon.parent().unwrap()).unwrap();
        fs::write(&decoy_desktop, "Not ours\n").unwrap();
        fs::write(&decoy_icon, b"foreign").unwrap();

        let path = appimage("Dream Catcher.AppImage");
        install(&home, &path, false).unwrap();

        let desktop = fs::read_to_string(home.join(desktop_rel())).unwrap();
        assert!(is_managed(&desktop));
        assert!(desktop.contains(&format!("StartupWMClass={STARTUP_WM_CLASS}")));
        assert!(desktop.contains("Icon=dreamcatcher"));
        assert!(desktop.contains("All rights reserved, Copyright (c) 2026 MontarxDev"));
        assert!(include_str!("../DreamCatcher.desktop")
            .starts_with("# All rights reserved, Copyright (c) 2026 MontarxDev\n"));
        assert_eq!(parse_exec_path(&desktop).as_deref(), Some(path.as_str()));
        assert!(desktop.contains("%U"));
        assert!(!desktop.contains("MimeType="));
        assert!(!desktop.contains("dcbackup"));
        assert!(!home.join(mime_rel()).exists());

        for icon in icon_assets() {
            let bytes = fs::read(home.join(icon_rel(icon.size))).unwrap();
            assert_eq!(bytes, icon.bytes);
        }
        assert_eq!(fs::read_to_string(&decoy_desktop).unwrap(), "Not ours\n");
        assert_eq!(fs::read(&decoy_icon).unwrap(), b"foreign");

        let mut files = Vec::new();
        walk(&home, &mut files);
        files.sort();
        let mut expected = vec![
            home.join("applications").join("other.desktop"),
            home.join(desktop_rel()),
            home.join("icons/hicolor/32x32/apps/other.png"),
        ];
        for icon in icon_assets() {
            expected.push(home.join(icon_rel(icon.size)));
        }
        expected.sort();
        assert_eq!(files, expected);
        let _ = fs::remove_dir_all(&home);
    }

    #[test]
    fn install_refuses_to_replace_a_foreign_desktop_file_or_icon() {
        let home = temp_home();
        let desktop = home.join(desktop_rel());
        fs::create_dir_all(desktop.parent().unwrap()).unwrap();
        fs::write(&desktop, "[Desktop Entry]\nName=Someone Else\n").unwrap();
        let foreign_icon = home.join(icon_rel("32x32"));
        fs::create_dir_all(foreign_icon.parent().unwrap()).unwrap();
        fs::write(&foreign_icon, b"keep-me").unwrap();

        let err = install(&home, &appimage("DreamCatcher.AppImage"), false).unwrap_err();
        assert!(err.contains("not created by DreamCatcher"));
        assert!(fs::read_to_string(&desktop)
            .unwrap()
            .contains("Someone Else"));
        assert_eq!(fs::read(&foreign_icon).unwrap(), b"keep-me");
        let _ = fs::remove_dir_all(&home);
    }

    #[test]
    fn remove_deletes_only_files_dreamcatcher_created() {
        let home = temp_home();
        let path = appimage("DreamCatcher.AppImage");
        install(&home, &path, false).unwrap();
        let foreign = home.join(icon_rel("128x128"));
        fs::write(&foreign, b"user-icon").unwrap();
        let other = home.join("applications").join("notes.desktop");
        fs::write(&other, "keep\n").unwrap();

        let report = remove(&home, false).unwrap();
        assert!(report.removed_desktop);
        assert_eq!(report.removed_icons, 2);
        assert_eq!(report.left_foreign_icons, 1);
        assert!(!home.join(desktop_rel()).exists());
        assert!(!home.join(mime_rel()).exists());
        assert!(!home.join(icon_rel("32x32")).exists());
        assert!(!home.join(icon_rel("256x256")).exists());
        assert_eq!(fs::read(&foreign).unwrap(), b"user-icon");
        assert_eq!(fs::read_to_string(&other).unwrap(), "keep\n");
        assert_eq!(
            remove_message(&report),
            "Removed DreamCatcher from the app menu."
        );
        let _ = fs::remove_dir_all(&home);
    }

    #[test]
    fn remove_leaves_an_unmanaged_desktop_file() {
        let home = temp_home();
        let desktop = home.join(desktop_rel());
        fs::create_dir_all(desktop.parent().unwrap()).unwrap();
        fs::write(&desktop, "[Desktop Entry]\nName=Mine\n").unwrap();
        let report = remove(&home, false).unwrap();
        assert!(report.left_unmanaged_desktop);
        assert!(!report.removed_desktop);
        assert!(desktop.is_file());
        assert!(remove_message(&report).contains("left in place"));
        let _ = fs::remove_dir_all(&home);
    }

    #[test]
    fn remove_when_nothing_is_installed_does_not_create_files() {
        let home = temp_home();
        let report = remove(&home, false).unwrap();
        assert!(!report.removed_desktop);
        assert_eq!(
            remove_message(&report),
            "DreamCatcher is not in the app menu."
        );
        let mut files = Vec::new();
        walk(&home, &mut files);
        assert!(files.is_empty());
        let _ = fs::remove_dir_all(&home);
    }

    #[test]
    fn repair_updates_a_moved_appimage_and_ignores_other_files() {
        let home = temp_home();
        let old = appimage("old/DreamCatcher.AppImage");
        let new = appimage("new/DreamCatcher.AppImage");
        install(&home, &old, false).unwrap();
        let other = home.join("applications").join("other.desktop");
        fs::write(&other, "Exec=/bin/true\n").unwrap();

        assert!(repair_if_moved(&home, &new).unwrap());
        let desktop = fs::read_to_string(home.join(desktop_rel())).unwrap();
        assert_eq!(parse_exec_path(&desktop).as_deref(), Some(new.as_str()));
        assert!(is_managed(&desktop));
        assert_eq!(fs::read_to_string(&other).unwrap(), "Exec=/bin/true\n");
        assert!(!repair_if_moved(&home, &new).unwrap());
        let _ = fs::remove_dir_all(&home);
    }

    #[test]
    fn repair_does_not_create_or_touch_an_unmanaged_entry() {
        let home = temp_home();
        assert!(!repair_if_moved(&home, &appimage("DreamCatcher.AppImage")).unwrap());
        assert!(!home.join(desktop_rel()).exists());

        let desktop = home.join(desktop_rel());
        fs::create_dir_all(desktop.parent().unwrap()).unwrap();
        fs::write(&desktop, "Exec=\"/bin/old\"\n").unwrap();
        assert!(!repair_if_moved(&home, &appimage("DreamCatcher.AppImage")).unwrap());
        assert_eq!(fs::read_to_string(&desktop).unwrap(), "Exec=\"/bin/old\"\n");
        let _ = fs::remove_dir_all(&home);
    }

    #[test]
    fn rejects_a_path_with_a_newline() {
        let err = desktop_file_contents("/tmp/bad\nname.AppImage").unwrap_err();
        assert!(err.contains("control characters"));
    }

    fn walk(dir: &Path, out: &mut Vec<PathBuf>) {
        let Ok(entries) = fs::read_dir(dir) else {
            return;
        };
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_dir() {
                walk(&path, out);
            } else {
                out.push(path);
            }
        }
    }
}
