use crate::secrets;

#[tauri::command]
pub fn secrets_set_key(provider: String, value: String) -> Result<(), String> {
    secrets::set_key(&provider, &value)
}

#[tauri::command]
pub fn secrets_has_key(provider: String) -> Result<bool, String> {
    secrets::has_key(&provider)
}

#[tauri::command]
pub fn secrets_clear_all() -> Result<(), String> {
    secrets::clear_all()
}

#[tauri::command]
pub fn secrets_list_providers() -> Result<Vec<String>, String> {
    secrets::list_providers_with_keys()
}

#[tauri::command]
pub fn secrets_storage_status() -> secrets::StorageStatus {
    secrets::storage_status()
}

#[tauri::command]
pub fn secrets_set_passphrase(passphrase: String) -> Result<(), String> {
    secrets::set_fallback_passphrase(&passphrase)
}

#[tauri::command]
pub fn secrets_unlock(passphrase: String) -> Result<(), String> {
    secrets::unlock_fallback(&passphrase)
}
