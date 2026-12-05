use crate::updates::{self, UpdateCheck};

/// Runs only when the frontend asks. Weekly checks and the button are the
/// only callers, and weekly stays off until the user turns it on.
#[tauri::command]
pub fn updates_check() -> UpdateCheck {
    updates::fetch_and_classify(env!("CARGO_PKG_VERSION"))
}
