use crate::deps::{
    install_packages, preview_install, run_deps_check, DepCheckResult, InstallArgs, InstallOutcome,
    InstallPreview,
};
use crate::paths::{
    analyze_story_log_path, append_analyze_story_log, append_deps_install_log,
    deps_install_log_path,
};
use serde::Deserialize;

#[tauri::command]
pub fn deps_check() -> DepCheckResult {
    run_deps_check()
}

#[tauri::command]
pub fn deps_install_preview(args: InstallArgs) -> Result<InstallPreview, String> {
    preview_install(&args.action_ids)
}

#[tauri::command]
pub fn deps_install_packages(args: InstallArgs) -> InstallOutcome {
    install_packages(&args.action_ids)
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppendLogArgs {
    pub lines: Vec<String>,
}

#[tauri::command]
pub fn deps_append_log(args: AppendLogArgs) -> Result<String, String> {
    append_deps_install_log(&args.lines)?;
    Ok(deps_install_log_path().display().to_string())
}

#[tauri::command]
pub fn analyze_append_log(args: AppendLogArgs) -> Result<String, String> {
    append_analyze_story_log(&args.lines)?;
    Ok(analyze_story_log_path().display().to_string())
}
