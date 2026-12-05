use crate::desktop_entry::{self, DesktopStatus};

#[tauri::command]
pub fn desktop_status() -> DesktopStatus {
    let appimage = std::env::var("APPIMAGE")
        .ok()
        .filter(|path| !path.is_empty());
    desktop_entry::status(
        desktop_entry::xdg_data_home().as_path(),
        appimage.as_deref(),
    )
}

#[tauri::command]
pub fn desktop_install() -> Result<String, String> {
    let path = std::env::var("APPIMAGE")
        .ok()
        .filter(|path| !path.is_empty())
        .ok_or_else(|| "Open the DreamCatcher AppImage to add it to the menu.".to_string())?;
    desktop_entry::install(&desktop_entry::xdg_data_home(), &path, true)?;
    Ok("DreamCatcher is in the app menu.".into())
}

#[tauri::command]
pub fn desktop_remove() -> Result<String, String> {
    let report = desktop_entry::remove(&desktop_entry::xdg_data_home(), true)?;
    Ok(desktop_entry::remove_message(&report))
}

/// OS and CPU only. No hostname, user, or paths.
#[tauri::command]
pub fn host_label() -> String {
    format!("{} {}", std::env::consts::OS, std::env::consts::ARCH)
}
