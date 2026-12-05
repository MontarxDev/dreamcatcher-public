//! Host hardware probe for Ollama setup (Linux-first).
//! Reads /proc, optional GPU tools, and home disk free — never invents numbers.

use serde::Serialize;
use std::fs;
use std::path::{Path, PathBuf};
const NVIDIA_SMI: &str = "/usr/bin/nvidia-smi";
const LSPCI: &str = "/usr/bin/lspci";

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum GpuVendor {
    Nvidia,
    Amd,
    Intel,
    Other,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct GpuInfo {
    pub name: String,
    pub vendor: GpuVendor,
    /// Bytes when known (e.g. nvidia-smi); null/None if unknown.
    pub vram_bytes: Option<u64>,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct HardwareProfile {
    pub ram_total_bytes: u64,
    pub ram_available_bytes: u64,
    pub cpu_cores: u32,
    pub cpu_model: Option<String>,
    pub gpus: Vec<GpuInfo>,
    pub disk_home_free_bytes: u64,
    pub disk_home_total_bytes: Option<u64>,
    /// `"amd64" | "arm64" | "other"`
    pub arch: String,
    pub notes: Vec<String>,
}

/// Full host probe. Best-effort; missing tools land in `notes`, not fabricated values.
pub fn probe_hardware() -> HardwareProfile {
    let mut notes = Vec::new();

    let (ram_total_bytes, ram_available_bytes) = match read_meminfo_bytes() {
        Ok(v) => v,
        Err(e) => {
            notes.push(format!("Could not read /proc/meminfo: {e}"));
            (0, 0)
        }
    };

    let cpu_cores = std::thread::available_parallelism()
        .map(|n| n.get() as u32)
        .unwrap_or(1);

    let cpu_model = match read_cpu_model() {
        Ok(m) => m,
        Err(e) => {
            notes.push(format!("Could not read CPU model: {e}"));
            None
        }
    };

    let gpus = probe_gpus(&mut notes);

    let (disk_home_free_bytes, disk_home_total_bytes) = match disk_space_for_home() {
        Ok(v) => v,
        Err(e) => {
            notes.push(format!("Could not measure home disk free space: {e}"));
            (0, None)
        }
    };

    HardwareProfile {
        ram_total_bytes,
        ram_available_bytes,
        cpu_cores,
        cpu_model,
        gpus,
        disk_home_free_bytes,
        disk_home_total_bytes,
        arch: map_arch(std::env::consts::ARCH).to_string(),
        notes,
    }
}

/// Map Rust `std::env::consts::ARCH` → product arch label.
pub fn map_arch(arch: &str) -> &'static str {
    match arch {
        "x86_64" => "amd64",
        "aarch64" => "arm64",
        _ => "other",
    }
}

/// Parse `/proc/meminfo` content → (MemTotal, MemAvailable) in bytes.
/// Values in meminfo are kB (KiB). Missing MemAvailable falls back to MemFree.
pub fn parse_meminfo(content: &str) -> Result<(u64, u64), String> {
    let mut total_kb: Option<u64> = None;
    let mut available_kb: Option<u64> = None;
    let mut free_kb: Option<u64> = None;

    for line in content.lines() {
        if let Some(v) = parse_meminfo_kb_line(line, "MemTotal:") {
            total_kb = Some(v);
        } else if let Some(v) = parse_meminfo_kb_line(line, "MemAvailable:") {
            available_kb = Some(v);
        } else if let Some(v) = parse_meminfo_kb_line(line, "MemFree:") {
            free_kb = Some(v);
        }
    }

    let total = total_kb.ok_or_else(|| "MemTotal not found in meminfo".to_string())?;
    let available = available_kb.or(free_kb).unwrap_or(0);
    Ok((total.saturating_mul(1024), available.saturating_mul(1024)))
}

/// Extract kB integer from a meminfo line given a key prefix (e.g. `"MemTotal:"`).
pub fn parse_meminfo_kb_line(line: &str, key: &str) -> Option<u64> {
    let line = line.trim();
    if !line.starts_with(key) {
        return None;
    }
    // Format: "MemTotal:       32717720 kB"
    let rest = line[key.len()..].trim();
    let num = rest.split_whitespace().next()?;
    num.parse::<u64>().ok()
}

fn read_meminfo_bytes() -> Result<(u64, u64), String> {
    let content =
        fs::read_to_string("/proc/meminfo").map_err(|e| format!("read /proc/meminfo: {e}"))?;
    parse_meminfo(&content)
}

/// Parse model name from `/proc/cpuinfo` content.
pub fn parse_cpu_model(content: &str) -> Option<String> {
    for key in ["model name", "Hardware", "Processor", "cpu model"] {
        for line in content.lines() {
            let line = line.trim();
            if let Some(rest) = line.strip_prefix(key) {
                let rest = rest.trim_start();
                if let Some(val) = rest.strip_prefix(':') {
                    let name = val.trim();
                    if !name.is_empty() {
                        return Some(name.to_string());
                    }
                }
            }
        }
    }
    None
}

fn read_cpu_model() -> Result<Option<String>, String> {
    let content =
        fs::read_to_string("/proc/cpuinfo").map_err(|e| format!("read /proc/cpuinfo: {e}"))?;
    Ok(parse_cpu_model(&content))
}

fn probe_gpus(notes: &mut Vec<String>) -> Vec<GpuInfo> {
    if Path::new(NVIDIA_SMI).is_file() {
        match probe_nvidia_smi() {
            Ok(gpus) if !gpus.is_empty() => return gpus,
            Ok(_) => notes.push("nvidia-smi returned no GPUs".into()),
            Err(e) => notes.push(format!("nvidia-smi failed: {e}")),
        }
    } else {
        notes.push("nvidia-smi not found".into());
    }

    // Best-effort non-NVIDIA / fallback naming via lspci
    match probe_lspci_gpus() {
        Ok(gpus) if !gpus.is_empty() => gpus,
        Ok(_) => {
            notes.push("No VGA/3D display controllers found via lspci".into());
            // sysfs last resort (vendor ids only → generic names)
            match probe_sysfs_gpus() {
                Ok(gpus) => gpus,
                Err(e) => {
                    notes.push(format!("sysfs GPU probe failed: {e}"));
                    Vec::new()
                }
            }
        }
        Err(e) => {
            notes.push(format!("lspci GPU probe failed: {e}"));
            match probe_sysfs_gpus() {
                Ok(gpus) => gpus,
                Err(e2) => {
                    notes.push(format!("sysfs GPU probe failed: {e2}"));
                    Vec::new()
                }
            }
        }
    }
}

/// Parse nvidia-smi CSV: `name, memory.total` (MiB, nounits).
pub fn parse_nvidia_smi_csv(stdout: &str) -> Vec<GpuInfo> {
    let mut out = Vec::new();
    for line in stdout.lines() {
        let line = line.trim();
        if line.is_empty() {
            continue;
        }
        // name may contain commas rarely; split from the right for memory
        let (name, mem_mib) = if let Some((n, m)) = line.rsplit_once(',') {
            (n.trim().to_string(), m.trim().parse::<u64>().ok())
        } else {
            (line.to_string(), None)
        };
        if name.is_empty() {
            continue;
        }
        out.push(GpuInfo {
            name,
            vendor: GpuVendor::Nvidia,
            vram_bytes: mem_mib.map(|m| m.saturating_mul(1024 * 1024)),
        });
    }
    out
}

fn probe_nvidia_smi() -> Result<Vec<GpuInfo>, String> {
    let output = crate::host_command::host_command(NVIDIA_SMI)
        .args([
            "--query-gpu=name,memory.total",
            "--format=csv,noheader,nounits",
        ])
        .output()
        .map_err(|e| format!("spawn nvidia-smi: {e}"))?;
    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(format!(
            "exit {} {}",
            output.status.code().unwrap_or(-1),
            stderr.trim()
        ));
    }
    let stdout = String::from_utf8_lossy(&output.stdout);
    Ok(parse_nvidia_smi_csv(&stdout))
}

/// Classify vendor from an lspci-style description string.
pub fn classify_gpu_vendor(desc: &str) -> GpuVendor {
    let lower = desc.to_ascii_lowercase();
    if lower.contains("nvidia") || lower.contains("geforce") || lower.contains("quadro") {
        GpuVendor::Nvidia
    } else if lower.contains("amd")
        || lower.contains("ati ")
        || lower.contains("radeon")
        || lower.contains("advanced micro devices")
    {
        GpuVendor::Amd
    } else if lower.contains("intel") {
        GpuVendor::Intel
    } else {
        GpuVendor::Other
    }
}

/// Parse `lspci` / `lspci -nn` lines that look like display controllers.
pub fn parse_lspci_display_lines(stdout: &str) -> Vec<GpuInfo> {
    let mut out = Vec::new();
    for line in stdout.lines() {
        let line = line.trim();
        if line.is_empty() {
            continue;
        }
        let lower = line.to_ascii_lowercase();
        let is_display = lower.contains("vga compatible controller")
            || lower.contains("3d controller")
            || lower.contains("display controller");
        if !is_display {
            continue;
        }
        // "01:00.0 VGA compatible controller: NVIDIA Corporation GA102 [GeForce RTX 3080] (rev a1)"
        let name = if let Some(idx) = line.find(": ") {
            // First ": " is after bus id often "01:00.0 VGA...: NVIDIA..."
            // Prefer text after the controller type colon.
            if let Some(rest) = line.splitn(3, ':').nth(2) {
                rest.trim().to_string()
            } else {
                line[idx + 2..].trim().to_string()
            }
        } else {
            line.to_string()
        };
        let name = name
            .trim()
            .trim_end_matches(|c: char| c == ')' || c.is_ascii_whitespace())
            .to_string();
        // Strip trailing " (rev xx)" if present
        let name = if let Some(pos) = name.rfind(" (rev ") {
            name[..pos].trim().to_string()
        } else {
            name
        };
        if name.is_empty() {
            continue;
        }
        out.push(GpuInfo {
            vendor: classify_gpu_vendor(&name),
            name,
            vram_bytes: None,
        });
    }
    out
}

fn probe_lspci_gpus() -> Result<Vec<GpuInfo>, String> {
    if !Path::new(LSPCI).is_file() {
        return Err("lspci not found".into());
    }
    let output = crate::host_command::host_command(LSPCI)
        .output()
        .map_err(|e| format!("spawn lspci: {e}"))?;
    if !output.status.success() {
        return Err(format!("lspci exit {}", output.status.code().unwrap_or(-1)));
    }
    let stdout = String::from_utf8_lossy(&output.stdout);
    Ok(parse_lspci_display_lines(&stdout))
}

fn probe_sysfs_gpus() -> Result<Vec<GpuInfo>, String> {
    let drm = Path::new("/sys/class/drm");
    if !drm.is_dir() {
        return Err("/sys/class/drm missing".into());
    }
    let mut out = Vec::new();
    let entries = fs::read_dir(drm).map_err(|e| format!("read drm: {e}"))?;
    for entry in entries.flatten() {
        let name = entry.file_name().to_string_lossy().into_owned();
        // Only top-level cards: card0, card1 — not card0-DP-1
        if !name.starts_with("card") || name.contains('-') {
            continue;
        }
        let vendor_path = entry.path().join("device/vendor");
        let vendor_hex = fs::read_to_string(&vendor_path)
            .unwrap_or_default()
            .trim()
            .to_ascii_lowercase();
        let vendor = match vendor_hex.as_str() {
            "0x10de" => GpuVendor::Nvidia,
            "0x1002" | "0x1022" => GpuVendor::Amd,
            "0x8086" => GpuVendor::Intel,
            other if !other.is_empty() => GpuVendor::Other,
            _ => continue,
        };
        let display_name = match vendor {
            GpuVendor::Nvidia => format!("NVIDIA GPU ({name})"),
            GpuVendor::Amd => format!("AMD GPU ({name})"),
            GpuVendor::Intel => format!("Intel GPU ({name})"),
            GpuVendor::Other => format!("GPU ({name}, vendor {vendor_hex})"),
        };
        out.push(GpuInfo {
            name: display_name,
            vendor,
            vram_bytes: None,
        });
    }
    Ok(out)
}

fn disk_space_for_home() -> Result<(u64, Option<u64>), String> {
    let home: PathBuf = dirs::home_dir().ok_or_else(|| "home directory not found".to_string())?;
    disk_space_at(&home)
}

/// Free and total bytes via `statvfs` on `path` (Unix).
pub fn disk_space_at(path: &Path) -> Result<(u64, Option<u64>), String> {
    #[cfg(unix)]
    {
        use std::ffi::CString;
        use std::mem::MaybeUninit;
        use std::os::unix::ffi::OsStrExt;

        let c_path = CString::new(path.as_os_str().as_bytes())
            .map_err(|e| format!("path to CString: {e}"))?;
        let mut stat = MaybeUninit::<libc::statvfs>::uninit();
        let rc = unsafe { libc::statvfs(c_path.as_ptr(), stat.as_mut_ptr()) };
        if rc != 0 {
            return Err(format!(
                "statvfs({}): {}",
                path.display(),
                std::io::Error::last_os_error()
            ));
        }
        let stat = unsafe { stat.assume_init() };
        // Prefer fragment size (f_frsize) when non-zero
        let block = if stat.f_frsize > 0 {
            stat.f_frsize as u64
        } else {
            stat.f_bsize as u64
        };
        let free = (stat.f_bavail as u64).saturating_mul(block);
        let total = (stat.f_blocks as u64).saturating_mul(block);
        Ok((free, Some(total)))
    }
    #[cfg(not(unix))]
    {
        let _ = path;
        Err("disk probe only supported on Unix".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn map_arch_known() {
        assert_eq!(map_arch("x86_64"), "amd64");
        assert_eq!(map_arch("aarch64"), "arm64");
        assert_eq!(map_arch("riscv64"), "other");
    }

    #[test]
    fn parse_meminfo_kb_line_basic() {
        assert_eq!(
            parse_meminfo_kb_line("MemTotal:       32717720 kB", "MemTotal:"),
            Some(32_717_720)
        );
        assert_eq!(
            parse_meminfo_kb_line("MemAvailable:   28084808 kB", "MemAvailable:"),
            Some(28_084_808)
        );
        assert_eq!(
            parse_meminfo_kb_line("MemFree:        100 kB", "MemTotal:"),
            None
        );
    }

    #[test]
    fn parse_meminfo_total_and_available() {
        let sample = "\
MemTotal:       16384000 kB
MemFree:         2048000 kB
MemAvailable:    8192000 kB
Buffers:          512000 kB
";
        let (total, avail) = parse_meminfo(sample).unwrap();
        assert_eq!(total, 16_384_000 * 1024);
        assert_eq!(avail, 8_192_000 * 1024);
    }

    #[test]
    fn parse_meminfo_falls_back_to_free() {
        let sample = "\
MemTotal:       1000 kB
MemFree:         400 kB
";
        let (total, avail) = parse_meminfo(sample).unwrap();
        assert_eq!(total, 1000 * 1024);
        assert_eq!(avail, 400 * 1024);
    }

    #[test]
    fn parse_meminfo_requires_total() {
        let err = parse_meminfo("MemFree: 1 kB").unwrap_err();
        assert!(err.contains("MemTotal"));
    }

    #[test]
    fn parse_cpu_model_x86() {
        let sample = "\
processor\t: 0
vendor_id\t: GenuineIntel
model name\t: Intel(R) Core(TM) i9-10900KF CPU @ 3.70GHz
stepping\t: 5
";
        assert_eq!(
            parse_cpu_model(sample).as_deref(),
            Some("Intel(R) Core(TM) i9-10900KF CPU @ 3.70GHz")
        );
    }

    #[test]
    fn parse_nvidia_smi_csv_line() {
        let gpus = parse_nvidia_smi_csv("NVIDIA GeForce RTX 3080, 10240\n");
        assert_eq!(gpus.len(), 1);
        assert_eq!(gpus[0].name, "NVIDIA GeForce RTX 3080");
        assert_eq!(gpus[0].vendor, GpuVendor::Nvidia);
        assert_eq!(gpus[0].vram_bytes, Some(10240 * 1024 * 1024));
    }

    #[test]
    fn classify_gpu_vendor_names() {
        assert_eq!(
            classify_gpu_vendor("NVIDIA Corporation GA102"),
            GpuVendor::Nvidia
        );
        assert_eq!(
            classify_gpu_vendor("Advanced Micro Devices, Inc. [AMD/ATI] Navi"),
            GpuVendor::Amd
        );
        assert_eq!(
            classify_gpu_vendor("Intel Corporation UHD Graphics"),
            GpuVendor::Intel
        );
        assert_eq!(classify_gpu_vendor("Unknown Widget"), GpuVendor::Other);
    }

    #[test]
    fn parse_lspci_vga_line() {
        let sample = "01:00.0 VGA compatible controller: NVIDIA Corporation GA102 [GeForce RTX 3080] (rev a1)\n";
        let gpus = parse_lspci_display_lines(sample);
        assert_eq!(gpus.len(), 1);
        assert!(gpus[0].name.contains("NVIDIA"));
        assert!(gpus[0].name.contains("3080"));
        assert_eq!(gpus[0].vendor, GpuVendor::Nvidia);
        assert_eq!(gpus[0].vram_bytes, None);
    }

    #[test]
    fn probe_hardware_smoke_on_linux() {
        let p = probe_hardware();
        // On a real Linux host we expect non-zero RAM from /proc
        #[cfg(target_os = "linux")]
        {
            assert!(p.ram_total_bytes > 0, "expected MemTotal > 0");
            assert!(p.cpu_cores >= 1);
            assert!(
                p.arch == "amd64" || p.arch == "arm64" || p.arch == "other",
                "arch={}",
                p.arch
            );
        }
        // Serialization shape check
        let json = serde_json::to_value(&p).unwrap();
        assert!(json.get("ramTotalBytes").is_some());
        assert!(json.get("ramAvailableBytes").is_some());
        assert!(json.get("cpuCores").is_some());
        assert!(json.get("diskHomeFreeBytes").is_some());
        assert!(json.get("notes").is_some());
    }
}
