//! Host mic capture via PipeWire (`pw-record`) or Pulse (`parec`).
//! Audio is written to a disk-backed s16le session file so long recordings
//! (up to 4 hours) stay memory-bounded. Pause skips writes while draining
//! the recorder pipe.

use crate::paths::{cache_dir, stt_sessions_dir};
use base64::{engine::general_purpose::STANDARD as B64, Engine as _};
use once_cell::sync::Lazy;
use parking_lot::Mutex;
use serde::Serialize;
use std::collections::HashMap;
use std::fs::{self, File, OpenOptions};
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;
use std::thread::{self, JoinHandle};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Emitter};

pub const SAMPLE_RATE: u32 = 16_000;
pub const MAX_ACTIVE_SAMPLES: u64 = 4 * 3600 * SAMPLE_RATE as u64; // 4 hours
const MIN_SAMPLES: u64 = 1_600; // 100 ms
/// Max samples returned by a single chunk read (~35 s of f32).
pub const MAX_CHUNK_SAMPLES: u64 = 35 * SAMPLE_RATE as u64;

static ACTIVE: Lazy<Mutex<Option<CaptureSession>>> = Lazy::new(|| Mutex::new(None));
static STOPPED: Lazy<Mutex<HashMap<String, StoppedSession>>> =
    Lazy::new(|| Mutex::new(HashMap::new()));

struct CaptureSession {
    child: Child,
    stop_flag: Arc<AtomicBool>,
    paused: Arc<AtomicBool>,
    level: Arc<Mutex<f32>>,
    sample_count: Arc<AtomicU64>,
    hit_limit: Arc<AtomicBool>,
    session_id: String,
    path: PathBuf,
    reader: Option<JoinHandle<()>>,
}

struct StoppedSession {
    path: PathBuf,
    sample_count: u64,
    sample_rate: u32,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct LevelEvent {
    level: f32,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct LimitEvent {
    session_id: String,
    duration_ms: u64,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CaptureSessionInfo {
    pub session_id: String,
    pub sample_rate: u32,
    pub channels: u32,
    pub format: String,
    pub sample_count: u64,
    pub duration_ms: u64,
    pub bytes: u64,
}

fn new_session_id() -> String {
    let t = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default();
    format!("s{:x}{:x}", t.as_secs(), t.subsec_nanos())
}

fn validate_session_id(id: &str) -> Result<(), String> {
    if id.is_empty()
        || id.len() > 64
        || !id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
    {
        return Err("Invalid session id.".into());
    }
    Ok(())
}

fn session_pcm_path(session_id: &str) -> Result<PathBuf, String> {
    validate_session_id(session_id)?;
    let dir = stt_sessions_dir();
    fs::create_dir_all(&dir).map_err(|e| format!("Cannot create STT session dir: {e}"))?;
    let path = dir.join(format!("{session_id}.pcm"));
    // Ensure resolved path stays under sessions dir
    let canon_dir = dir.canonicalize().unwrap_or(dir);
    if let Ok(parent) = path.parent().unwrap_or(Path::new(".")).canonicalize() {
        if !parent.starts_with(&canon_dir) {
            return Err("Invalid session path.".into());
        }
    }
    Ok(path)
}

pub fn capture_start(app: AppHandle, device_id: Option<String>) -> Result<(), String> {
    let mut guard = ACTIVE.lock();
    if guard.is_some() {
        return Err("A recording session is already active.".into());
    }

    let session_id = new_session_id();
    let path = session_pcm_path(&session_id)?;
    let file = OpenOptions::new()
        .create(true)
        .write(true)
        .truncate(true)
        .open(&path)
        .map_err(|e| format!("Cannot open session file: {e}"))?;

    let (mut child, _sample_rate) = spawn_recorder(device_id.as_deref())?;
    let mut stdout = child
        .stdout
        .take()
        .ok_or_else(|| "Recorder produced no stdout.".to_string())?;

    let stop_flag = Arc::new(AtomicBool::new(false));
    let paused = Arc::new(AtomicBool::new(false));
    let level = Arc::new(Mutex::new(0.0_f32));
    let sample_count = Arc::new(AtomicU64::new(0));
    let hit_limit = Arc::new(AtomicBool::new(false));
    let file = Arc::new(Mutex::new(file));

    let stop_r = stop_flag.clone();
    let paused_r = paused.clone();
    let level_r = level.clone();
    let count_r = sample_count.clone();
    let limit_r = hit_limit.clone();
    let file_r = file.clone();
    let app_r = app.clone();
    let sid_r = session_id.clone();

    let reader = thread::spawn(move || {
        let mut buf = [0u8; 4096];
        let mut pending = Vec::<u8>::new();
        let mut bytes_since_flush = 0usize;
        while !stop_r.load(Ordering::Relaxed) {
            match stdout.read(&mut buf) {
                Ok(0) => break,
                Ok(n) => {
                    pending.extend_from_slice(&buf[..n]);
                    let usable = pending.len() - (pending.len() % 2);
                    if usable == 0 {
                        continue;
                    }
                    let chunk: Vec<u8> = pending.drain(..usable).collect();
                    if paused_r.load(Ordering::Relaxed) || limit_r.load(Ordering::Relaxed) {
                        continue;
                    }

                    let n_samples = (chunk.len() / 2) as u64;
                    let prev = count_r.load(Ordering::Relaxed);
                    if prev >= MAX_ACTIVE_SAMPLES {
                        limit_r.store(true, Ordering::Relaxed);
                        let _ = app_r.emit(
                            "stt://limit",
                            LimitEvent {
                                session_id: sid_r.clone(),
                                duration_ms: duration_ms(prev),
                            },
                        );
                        continue;
                    }
                    let take = n_samples.min(MAX_ACTIVE_SAMPLES - prev);
                    let take_bytes = (take as usize) * 2;
                    let write_slice = &chunk[..take_bytes];

                    let mut sum_sq = 0.0_f32;
                    for pair in write_slice.chunks_exact(2) {
                        let s = i16::from_le_bytes([pair[0], pair[1]]);
                        let f = (s as f32) / 32768.0;
                        sum_sq += f * f;
                    }
                    let rms = if take > 0 {
                        (sum_sq / take as f32).sqrt()
                    } else {
                        0.0
                    };
                    *level_r.lock() = rms;

                    {
                        let mut guard = file_r.lock();
                        if guard.write_all(write_slice).is_ok() {
                            bytes_since_flush += write_slice.len();
                            count_r.fetch_add(take, Ordering::Relaxed);
                            if bytes_since_flush >= 256 * 1024 {
                                let _ = guard.flush();
                                bytes_since_flush = 0;
                            }
                        }
                    }

                    let _ = app_r.emit("stt://level", LevelEvent { level: rms });

                    let now = count_r.load(Ordering::Relaxed);
                    if now >= MAX_ACTIVE_SAMPLES && !limit_r.swap(true, Ordering::Relaxed) {
                        let _ = app_r.emit(
                            "stt://limit",
                            LimitEvent {
                                session_id: sid_r.clone(),
                                duration_ms: duration_ms(now),
                            },
                        );
                    }
                }
                Err(_) => break,
            }
        }
        let _ = file_r.lock().flush();
    });

    *guard = Some(CaptureSession {
        child,
        stop_flag,
        paused,
        level,
        sample_count,
        hit_limit,
        session_id,
        path,
        reader: Some(reader),
    });
    Ok(())
}

fn duration_ms(samples: u64) -> u64 {
    samples.saturating_mul(1000) / SAMPLE_RATE as u64
}

pub fn capture_level() -> f32 {
    ACTIVE
        .lock()
        .as_ref()
        .map(|s| *s.level.lock())
        .unwrap_or(0.0)
}

pub fn capture_pause() -> Result<(), String> {
    let guard = ACTIVE.lock();
    let session = guard
        .as_ref()
        .ok_or_else(|| "No active recording session.".to_string())?;
    session.paused.store(true, Ordering::Relaxed);
    *session.level.lock() = 0.0;
    Ok(())
}

pub fn capture_resume() -> Result<(), String> {
    let guard = ACTIVE.lock();
    let session = guard
        .as_ref()
        .ok_or_else(|| "No active recording session.".to_string())?;
    if session.hit_limit.load(Ordering::Relaxed) {
        return Err("Recording reached the 4-hour limit.".into());
    }
    session.paused.store(false, Ordering::Relaxed);
    Ok(())
}

pub fn capture_is_paused() -> bool {
    ACTIVE
        .lock()
        .as_ref()
        .map(|s| s.paused.load(Ordering::Relaxed))
        .unwrap_or(false)
}

fn tear_down(mut session: CaptureSession) {
    session.stop_flag.store(true, Ordering::Relaxed);
    let _ = session.child.kill();
    let _ = session.child.wait();
    if let Some(h) = session.reader.take() {
        let _ = h.join();
    }
}

pub fn capture_stop() -> Result<CaptureSessionInfo, String> {
    let mut guard = ACTIVE.lock();
    let session = guard
        .take()
        .ok_or_else(|| "No active recording session.".to_string())?;
    let session_id = session.session_id.clone();
    let path = session.path.clone();
    let sample_count = session.sample_count.load(Ordering::Relaxed);
    tear_down(session);

    if sample_count < MIN_SAMPLES {
        let _ = fs::remove_file(&path);
        return Err("Recording too short. Hold the mic a bit longer.".into());
    }

    let bytes = fs::metadata(&path)
        .map(|m| m.len())
        .unwrap_or(sample_count * 2);
    STOPPED.lock().insert(
        session_id.clone(),
        StoppedSession {
            path,
            sample_count,
            sample_rate: SAMPLE_RATE,
        },
    );

    Ok(CaptureSessionInfo {
        session_id,
        sample_rate: SAMPLE_RATE,
        channels: 1,
        format: "s16le".into(),
        sample_count,
        duration_ms: duration_ms(sample_count),
        bytes,
    })
}

pub fn capture_cancel() {
    let mut guard = ACTIVE.lock();
    if let Some(session) = guard.take() {
        let path = session.path.clone();
        tear_down(session);
        let _ = fs::remove_file(path);
    }
}

/// Read a bounded slice of the stopped session as base64 float32 LE @ 16 kHz.
pub fn session_read_chunk(
    session_id: &str,
    offset_samples: u64,
    length_samples: u64,
) -> Result<String, String> {
    validate_session_id(session_id)?;
    if length_samples == 0 || length_samples > MAX_CHUNK_SAMPLES {
        return Err(format!(
            "Chunk length must be 1..={MAX_CHUNK_SAMPLES} samples."
        ));
    }
    let stopped = STOPPED.lock();
    let session = stopped
        .get(session_id)
        .ok_or_else(|| "Unknown or expired STT session.".to_string())?;
    if offset_samples >= session.sample_count {
        return Ok(B64.encode([]));
    }
    let available = session.sample_count - offset_samples;
    let take = length_samples.min(available);
    let byte_offset = offset_samples * 2;
    let byte_len = (take as usize) * 2;

    let mut file = File::open(&session.path).map_err(|e| format!("Cannot open session: {e}"))?;
    file.seek(SeekFrom::Start(byte_offset))
        .map_err(|e| format!("Seek failed: {e}"))?;
    let mut s16 = vec![0u8; byte_len];
    file.read_exact(&mut s16)
        .map_err(|e| format!("Read failed: {e}"))?;

    let mut f32_bytes = Vec::with_capacity(take as usize * 4);
    for pair in s16.chunks_exact(2) {
        let s = i16::from_le_bytes([pair[0], pair[1]]);
        let f = (s as f32) / 32768.0;
        f32_bytes.extend_from_slice(&f.to_le_bytes());
    }
    Ok(B64.encode(f32_bytes))
}

pub fn session_info(session_id: &str) -> Result<CaptureSessionInfo, String> {
    validate_session_id(session_id)?;
    let stopped = STOPPED.lock();
    let session = stopped
        .get(session_id)
        .ok_or_else(|| "Unknown or expired STT session.".to_string())?;
    let bytes = fs::metadata(&session.path)
        .map(|m| m.len())
        .unwrap_or(session.sample_count * 2);
    Ok(CaptureSessionInfo {
        session_id: session_id.into(),
        sample_rate: session.sample_rate,
        channels: 1,
        format: "s16le".into(),
        sample_count: session.sample_count,
        duration_ms: duration_ms(session.sample_count),
        bytes,
    })
}

pub fn session_cleanup(session_id: &str) -> Result<(), String> {
    validate_session_id(session_id)?;
    if let Some(session) = STOPPED.lock().remove(session_id) {
        let _ = fs::remove_file(session.path);
    }
    Ok(())
}

/// Remove orphaned session files older than ~24h and any not in STOPPED.
pub fn cleanup_stale_sessions() -> Result<usize, String> {
    let dir = stt_sessions_dir();
    if !dir.exists() {
        return Ok(0);
    }
    let live: std::collections::HashSet<PathBuf> =
        STOPPED.lock().values().map(|s| s.path.clone()).collect();
    let now = SystemTime::now();
    let mut removed = 0usize;
    for entry in fs::read_dir(&dir).map_err(|e| e.to_string())? {
        let entry = entry.map_err(|e| e.to_string())?;
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("pcm") {
            continue;
        }
        if live.contains(&path) {
            continue;
        }
        let stale = entry
            .metadata()
            .ok()
            .and_then(|m| m.modified().ok())
            .and_then(|t| now.duration_since(t).ok())
            .map(|d| d.as_secs() > 24 * 3600)
            .unwrap_or(true);
        if stale {
            let _ = fs::remove_file(&path);
            removed += 1;
        }
    }
    Ok(removed)
}

/// Write a debug WAV from a stopped session (does not load the whole file into f32).
pub fn session_save_debug_wav(session_id: &str) -> Result<String, String> {
    validate_session_id(session_id)?;
    let stopped = STOPPED.lock();
    let session = stopped
        .get(session_id)
        .ok_or_else(|| "Unknown or expired STT session.".to_string())?;
    let out = cache_dir().join("stt").join("last.wav");
    if let Some(parent) = out.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let mut src = File::open(&session.path).map_err(|e| e.to_string())?;
    let spec = hound::WavSpec {
        channels: 1,
        sample_rate: SAMPLE_RATE,
        bits_per_sample: 16,
        sample_format: hound::SampleFormat::Int,
    };
    let mut writer = hound::WavWriter::create(&out, spec).map_err(|e| e.to_string())?;
    let mut buf = [0u8; 8192];
    loop {
        let n = src.read(&mut buf).map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        let usable = n - (n % 2);
        for pair in buf[..usable].chunks_exact(2) {
            let s = i16::from_le_bytes([pair[0], pair[1]]);
            writer.write_sample(s).map_err(|e| e.to_string())?;
        }
    }
    writer.finalize().map_err(|e| e.to_string())?;
    Ok(out.display().to_string())
}

/// Stream a stopped session into Vosk without loading the whole file into JS.
pub fn session_transcribe_vosk(session_id: &str) -> Result<String, String> {
    validate_session_id(session_id)?;
    let path = {
        let stopped = STOPPED.lock();
        let session = stopped
            .get(session_id)
            .ok_or_else(|| "Unknown or expired STT session.".to_string())?;
        session.path.clone()
    };
    let mut file = File::open(&path).map_err(|e| format!("Cannot open session: {e}"))?;
    let mut pcm = Vec::new();
    let mut buf = [0u8; 8192];
    loop {
        let n = file.read(&mut buf).map_err(|e| e.to_string())?;
        if n == 0 {
            break;
        }
        let usable = n - (n % 2);
        for pair in buf[..usable].chunks_exact(2) {
            pcm.push(i16::from_le_bytes([pair[0], pair[1]]));
        }
        // Soft guard: Vosk full-buffer path caps at ~30 minutes to avoid OOM
        if pcm.len() as u64 > 30 * 60 * SAMPLE_RATE as u64 {
            return Err(
                "Vosk recordings are limited to 30 minutes. Switch Engine to Whisper for longer dictation."
                    .into(),
            );
        }
    }
    crate::stt::vosk_engine::transcribe_vosk_i16(&pcm)
}

fn spawn_recorder(device_id: Option<&str>) -> Result<(Child, u32), String> {
    if which("pw-record") {
        let mut cmd = crate::host_command::host_command("pw-record");
        cmd.args(["--rate=16000", "--channels=1", "--format=s16", "-"]);
        if let Some(id) = device_id {
            if !id.is_empty() {
                cmd.arg(format!("--target={id}"));
            }
        }
        cmd.stdout(Stdio::piped()).stderr(Stdio::null());
        match cmd.spawn() {
            Ok(child) => return Ok((child, SAMPLE_RATE)),
            Err(e) => {
                eprintln!("[stt] pw-record spawn failed: {e}; trying parec");
            }
        }
    }

    if which("parec") {
        let mut cmd = crate::host_command::host_command("parec");
        cmd.args(["--rate=16000", "--channels=1", "--format=s16le", "--raw"]);
        if let Some(id) = device_id {
            if !id.is_empty() {
                cmd.args(["--device", id]);
            }
        }
        cmd.stdout(Stdio::piped()).stderr(Stdio::null());
        let child = cmd
            .spawn()
            .map_err(|e| format!("Failed to start parec: {e}"))?;
        return Ok((child, SAMPLE_RATE));
    }

    Err("Neither pw-record nor parec found. Install PipeWire/Pulse tools (pipewire-pulse).".into())
}

fn which(bin: &str) -> bool {
    crate::host_command::host_command("which")
        .arg(bin)
        .output()
        .map(|o| o.status.success())
        .unwrap_or(false)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    #[test]
    fn validate_session_id_rejects_path_traversal() {
        assert!(validate_session_id("../evil").is_err());
        assert!(validate_session_id("sabc123").is_ok());
    }

    #[test]
    fn duration_ms_math() {
        assert_eq!(duration_ms(16_000), 1000);
        assert_eq!(duration_ms(0), 0);
    }

    #[test]
    fn session_chunk_roundtrip() {
        let id = "stestchunk1";
        let path = std::env::temp_dir().join(format!("{id}.pcm"));
        let mut f = File::create(&path).expect("create");
        // 0.5, -0.25 as s16
        let a = (0.5_f32 * 32767.0) as i16;
        let b = (-0.25_f32 * 32768.0) as i16;
        f.write_all(&a.to_le_bytes()).unwrap();
        f.write_all(&b.to_le_bytes()).unwrap();
        f.flush().unwrap();
        STOPPED.lock().insert(
            id.into(),
            StoppedSession {
                path: path.clone(),
                sample_count: 2,
                sample_rate: SAMPLE_RATE,
            },
        );
        let b64 = session_read_chunk(id, 0, 2).expect("read");
        let bytes = B64.decode(b64).unwrap();
        assert_eq!(bytes.len(), 8);
        let f0 = f32::from_le_bytes(bytes[0..4].try_into().unwrap());
        let f1 = f32::from_le_bytes(bytes[4..8].try_into().unwrap());
        assert!((f0 - 0.5).abs() < 0.01);
        assert!((f1 + 0.25).abs() < 0.01);
        session_cleanup(id).unwrap();
    }

    #[test]
    fn max_chunk_guard() {
        let id = "stestchunk2";
        let path = std::env::temp_dir().join(format!("{id}.pcm"));
        File::create(&path).unwrap();
        STOPPED.lock().insert(
            id.into(),
            StoppedSession {
                path,
                sample_count: 100,
                sample_rate: SAMPLE_RATE,
            },
        );
        assert!(session_read_chunk(id, 0, MAX_CHUNK_SAMPLES + 1).is_err());
        session_cleanup(id).unwrap();
    }
}
