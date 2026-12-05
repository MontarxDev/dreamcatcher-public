use crate::hardware::{probe_hardware, HardwareProfile};

#[tauri::command]
pub fn hardware_probe() -> HardwareProfile {
    probe_hardware()
}
