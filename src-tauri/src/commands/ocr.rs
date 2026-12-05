#[tauri::command]
pub fn ocr_available() -> bool {
    crate::ocr::ocr_available()
}

#[tauri::command]
pub fn ocr_cancel() {
    crate::ocr::ocr_cancel();
}

#[tauri::command]
pub fn ocr_png(png: Vec<u8>, language: String) -> Result<String, String> {
    crate::ocr::ocr_png(&png, &language)
}
