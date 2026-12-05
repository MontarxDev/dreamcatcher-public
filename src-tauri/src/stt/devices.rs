//! Enumerate host audio input devices via PulseAudio/PipeWire tools.
//! Avoids WebKitGTK getUserMedia (OverconstrainedError on many Linux builds).

use serde::Serialize;
#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct InputDevice {
    pub id: String,
    pub name: String,
    pub is_default: bool,
}

/// List physical input devices.
/// - `Ok(vec)` including empty: audio tooling worked; empty means no mic plugged in.
/// - `Err`: neither pactl nor wpctl could enumerate (service likely missing).
pub fn list_input_devices() -> Result<Vec<InputDevice>, String> {
    let pactl_err = match list_via_pactl() {
        Ok(list) => return Ok(list),
        Err(e) => e,
    };
    match list_via_wpctl() {
        Ok(list) => Ok(list),
        Err(e) => Err(format!(
            "Audio service unavailable ({pactl_err}; also {e}). Install PipeWire: pipewire pipewire-pulse wireplumber"
        )),
    }
}

/// Verify at least one input device exists (dependency-gate mic step).
pub fn probe_mic() -> Result<InputDevice, String> {
    let mut devices = list_input_devices()?;
    if devices.is_empty() {
        return Err(
            "No microphone detected. Plug in a mic or check Settings → Sound. Installing audio packages cannot create a physical microphone."
                .into(),
        );
    }
    if let Some(pos) = devices.iter().position(|d| d.is_default) {
        return Ok(devices.swap_remove(pos));
    }
    devices
        .into_iter()
        .next()
        .ok_or_else(|| "No default microphone available.".into())
}

fn list_via_pactl() -> Result<Vec<InputDevice>, String> {
    let output = crate::host_command::host_command("pactl")
        .args(["list", "short", "sources"])
        .output()
        .map_err(|e| format!("pactl unavailable: {e}"))?;
    if !output.status.success() {
        return Err("pactl list sources failed".into());
    }
    let text = String::from_utf8_lossy(&output.stdout);
    let default_id = default_source_name();
    Ok(parse_pactl_short_sources(&text, default_id.as_deref()))
}

fn default_source_name() -> Option<String> {
    let output = crate::host_command::host_command("pactl")
        .args(["get-default-source"])
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let name = String::from_utf8_lossy(&output.stdout).trim().to_string();
    if name.is_empty() {
        None
    } else {
        Some(name)
    }
}

/// Pure parser for `pactl list short sources` (+ optional default source name).
pub fn parse_pactl_short_sources(text: &str, default_id: Option<&str>) -> Vec<InputDevice> {
    let mut devices = Vec::new();
    for line in text.lines() {
        let parts: Vec<&str> = line.split_whitespace().collect();
        // index name module sample_spec state
        if parts.len() < 2 {
            continue;
        }
        let name = parts[1];
        // Skip monitor sources (playback loopbacks)
        if name.contains(".monitor") {
            continue;
        }
        let pretty = pretty_source_name(name);
        devices.push(InputDevice {
            id: name.to_string(),
            name: pretty,
            is_default: false,
        });
    }
    if let Some(default_id) = default_id {
        for d in &mut devices {
            d.is_default = d.id == default_id;
        }
        if !devices.iter().any(|d| d.is_default) {
            if let Some(first) = devices.first_mut() {
                first.is_default = true;
            }
        }
    } else if let Some(first) = devices.first_mut() {
        first.is_default = true;
    }
    devices
}

pub fn pretty_source_name(id: &str) -> String {
    // alsa_input.usb-Foo_Bar-00.analog-stereo → Foo Bar
    let trimmed = id
        .strip_prefix("alsa_input.")
        .or_else(|| id.strip_prefix("bluez_input."))
        .unwrap_or(id);
    let main = trimmed.split('.').next().unwrap_or(trimmed);
    main.replace('_', " ")
}

fn list_via_wpctl() -> Result<Vec<InputDevice>, String> {
    let output = crate::host_command::host_command("wpctl")
        .args(["status"])
        .output()
        .map_err(|e| format!("wpctl unavailable: {e}"))?;
    if !output.status.success() {
        return Err("wpctl status failed".into());
    }
    let text = String::from_utf8_lossy(&output.stdout);
    Ok(parse_wpctl_sources(&text))
}

/// Pure parser for the Sources: section of `wpctl status`.
pub fn parse_wpctl_sources(text: &str) -> Vec<InputDevice> {
    let mut in_sources = false;
    let mut devices = Vec::new();
    for line in text.lines() {
        let t = strip_wpctl_tree(line);
        if t.starts_with("Sources:") {
            in_sources = true;
            continue;
        }
        if in_sources
            && (t.starts_with("Filters:")
                || t.starts_with("Sinks:")
                || t.starts_with("Streams:")
                || t.starts_with("Video")
                || t.starts_with("Devices:"))
        {
            break;
        }
        if !in_sources {
            continue;
        }
        // "* 48. Built-in Audio Analog Stereo" or "48. Built-in…"
        let star = t.starts_with('*');
        let rest = t.trim_start_matches('*').trim();
        let Some((id_part, name_part)) = rest.split_once('.') else {
            continue;
        };
        let id = id_part.trim().to_string();
        if !id.chars().all(|c| c.is_ascii_digit()) {
            continue;
        }
        let name = name_part.trim().to_string();
        if name.is_empty() {
            continue;
        }
        devices.push(InputDevice {
            id,
            name,
            is_default: star,
        });
    }
    if !devices.is_empty() && !devices.iter().any(|d| d.is_default) {
        devices[0].is_default = true;
    }
    devices
}

fn strip_wpctl_tree(line: &str) -> String {
    line.chars()
        .filter(|c| {
            !matches!(
                *c,
                '│' | '├' | '└' | '─' | '┌' | '┐' | '┘' | '┴' | '┬' | '┼'
            )
        })
        .collect::<String>()
        .trim()
        .to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pretty_name_strips_alsa_prefix() {
        let n = pretty_source_name("alsa_input.usb-Generic_Mic-00.analog-stereo");
        assert!(n.contains("Generic") || n.contains("usb"));
    }

    #[test]
    fn pactl_parses_multiple_skips_monitors_marks_default() {
        let text = "\
1\talsa_output.pci-0000.analog-stereo.monitor\tmodule-alsa-card.c\ts16le 2ch 48000Hz\tSUSPENDED
2\talsa_input.usb-Generic_Mic-00.analog-stereo\tmodule-alsa-card.c\ts16le 1ch 48000Hz\tRUNNING
3\talsa_input.pci-0000_00_1f.3.analog-stereo\tmodule-alsa-card.c\ts16le 2ch 44100Hz\tSUSPENDED
";
        let devices =
            parse_pactl_short_sources(text, Some("alsa_input.pci-0000_00_1f.3.analog-stereo"));
        assert_eq!(devices.len(), 2);
        assert!(!devices.iter().any(|d| d.id.contains("monitor")));
        let def = devices.iter().find(|d| d.is_default).unwrap();
        assert_eq!(def.id, "alsa_input.pci-0000_00_1f.3.analog-stereo");
    }

    #[test]
    fn pactl_empty_when_only_monitors() {
        let text =
            "1\talsa_output.pci.analog-stereo.monitor\tmodule\ts16le 2ch 48000Hz\tSUSPENDED\n";
        let devices = parse_pactl_short_sources(text, None);
        assert!(devices.is_empty());
    }

    #[test]
    fn wpctl_parses_sources_with_star_default() {
        let text = "\
Audio
 ├─ Devices:
 │      40. Soft...
 ├─ Sinks:
 │  *   51. Speakers
 ├─ Sources:
 │      48. Built-in Mic
 │  *   49. USB Headset
 ├─ Filters:
 └─ Streams:
";
        let devices = parse_wpctl_sources(text);
        assert_eq!(devices.len(), 2);
        assert_eq!(devices[1].id, "49");
        assert!(devices[1].is_default);
        assert!(!devices[0].is_default);
    }
}
