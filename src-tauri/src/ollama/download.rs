//! Resumable download for the Ollama tarball.
//!
//! The partial file is kept between attempts (and between app launches) and
//! the next attempt asks the server for the rest with an HTTP `Range` header,
//! so "Try again" picks up where the last try stopped instead of starting over.
//! A small JSON note next to the partial file records which release it belongs
//! to and the full size; a partial file from a different release is discarded.

use serde::{Deserialize, Serialize};
use std::fs::{File, OpenOptions};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::time::Duration;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DownloadMeta {
    /// Release tag (e.g. `v0.40.17`), or `latest` when the tag could not be resolved.
    pub tag: String,
    pub total: u64,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum DownloadEvent {
    Progress { received: u64, total: u64 },
    /// Starting (or restarting) the transfer at `from` bytes.
    Resuming { from: u64, attempt: u32, max_attempts: u32 },
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum DownloadError {
    Cancelled { kept_bytes: u64 },
    Network { detail: String, kept_bytes: u64 },
    Http { status: u16 },
    DiskFull,
    Io(String),
}

impl DownloadError {
    pub fn code(&self) -> &'static str {
        match self {
            DownloadError::Cancelled { .. } => "cancelled",
            DownloadError::Network { .. } => "network",
            DownloadError::Http { .. } => "network",
            DownloadError::DiskFull => "disk_full",
            DownloadError::Io(_) => "download_failed",
        }
    }

    /// Plain-language message for the setup screen.
    pub fn message(&self) -> String {
        match self {
            DownloadError::Cancelled { kept_bytes } => format!(
                "Download paused. {} is saved — press Install again to continue from there.",
                human_bytes(*kept_bytes)
            ),
            DownloadError::Network { detail, kept_bytes } => format!(
                "The internet connection dropped during the download ({detail}). \
                 {} is saved — press Try again to continue from there.",
                human_bytes(*kept_bytes)
            ),
            DownloadError::Http { status } => format!(
                "The download server answered with error {status}. Please try again later."
            ),
            DownloadError::DiskFull => {
                "The disk is full, so the download could not be saved. Free up some space and press Try again.".into()
            }
            DownloadError::Io(e) => format!("Could not save the download: {e}"),
        }
    }
}

pub fn human_bytes(n: u64) -> String {
    if n >= 1_000_000_000 {
        format!("{:.2} GB", n as f64 / 1_000_000_000.0)
    } else if n >= 1_000_000 {
        format!("{} MB", n / 1_000_000)
    } else if n >= 1000 {
        format!("{} KB", n / 1000)
    } else {
        format!("{n} bytes")
    }
}

pub fn partial_path(dest: &Path) -> PathBuf {
    with_suffix(dest, ".partial")
}

pub fn partial_meta_path(dest: &Path) -> PathBuf {
    with_suffix(dest, ".partial.json")
}

pub fn done_meta_path(dest: &Path) -> PathBuf {
    with_suffix(dest, ".json")
}

fn with_suffix(p: &Path, suffix: &str) -> PathBuf {
    let mut s = p.as_os_str().to_owned();
    s.push(suffix);
    PathBuf::from(s)
}

fn read_meta(p: &Path) -> Option<DownloadMeta> {
    serde_json::from_str(&std::fs::read_to_string(p).ok()?).ok()
}

fn write_meta(p: &Path, m: &DownloadMeta) -> Result<(), DownloadError> {
    std::fs::write(p, serde_json::to_vec(m).unwrap_or_default()).map_err(io_err)
}

fn io_err(e: std::io::Error) -> DownloadError {
    if e.raw_os_error() == Some(libc::ENOSPC) {
        DownloadError::DiskFull
    } else {
        DownloadError::Io(e.to_string())
    }
}

fn file_len(p: &Path) -> u64 {
    std::fs::metadata(p).map(|m| m.len()).unwrap_or(0)
}

/// Remove the partial file and its note (used when they belong to another release).
pub fn discard_partial(dest: &Path) {
    let _ = std::fs::remove_file(partial_path(dest));
    let _ = std::fs::remove_file(partial_meta_path(dest));
}

/// Remove a finished download and its note.
pub fn discard_done(dest: &Path) {
    let _ = std::fs::remove_file(dest);
    let _ = std::fs::remove_file(done_meta_path(dest));
}

/// Bytes already on disk for this release (finished or partial).
pub fn saved_bytes(dest: &Path, tag: &str) -> u64 {
    if let Some(m) = read_meta(&done_meta_path(dest)) {
        if m.tag == tag && file_len(dest) == m.total {
            return m.total;
        }
    }
    match read_meta(&partial_meta_path(dest)) {
        Some(m) if m.tag == tag => file_len(&partial_path(dest)),
        _ => 0,
    }
}

/// `bytes a-b/total` → (a, total)
pub fn parse_content_range(v: &str) -> Option<(u64, u64)> {
    let rest = v.trim().strip_prefix("bytes ")?;
    let (range, total) = rest.split_once('/')?;
    let (start, _end) = range.split_once('-')?;
    Some((start.trim().parse().ok()?, total.trim().parse().ok()?))
}

pub struct DownloadOptions<'a> {
    pub url: &'a str,
    pub dest: &'a Path,
    pub tag: &'a str,
    pub max_attempts: u32,
    pub backoff: Duration,
    pub read_timeout: Duration,
}

fn agent(read_timeout: Duration) -> ureq::Agent {
    // No overall timeout: a 1.5 GB file on a slow line can take a long time.
    // Only a stalled connection (no bytes for `read_timeout`) counts as a failure.
    ureq::AgentBuilder::new()
        .timeout_connect(Duration::from_secs(30))
        .timeout_read(read_timeout)
        .build()
}

/// Download `url` to `dest`, resuming from any saved partial file.
/// Returns the final size. On failure the partial file is kept.
pub fn download_resumable(
    opts: &DownloadOptions,
    cancel: &dyn Fn() -> bool,
    on_event: &mut dyn FnMut(DownloadEvent),
) -> Result<u64, DownloadError> {
    let dest = opts.dest;
    let part = partial_path(dest);
    let part_meta = partial_meta_path(dest);

    // Already finished for this release?
    if let Some(m) = read_meta(&done_meta_path(dest)) {
        if m.tag == opts.tag && file_len(dest) == m.total && m.total > 0 {
            on_event(DownloadEvent::Progress { received: m.total, total: m.total });
            return Ok(m.total);
        }
    }
    discard_done(dest);

    let mut meta = read_meta(&part_meta);
    if meta.as_ref().is_some_and(|m| m.tag != opts.tag) || (meta.is_none() && part.exists()) {
        discard_partial(dest);
        meta = None;
    }

    let agent = agent(opts.read_timeout);
    let max_attempts = opts.max_attempts.max(1);
    let mut attempt = 0u32;
    let mut last_err = String::new();

    while attempt < max_attempts {
        attempt += 1;
        if cancel() {
            return Err(DownloadError::Cancelled { kept_bytes: file_len(&part) });
        }
        let mut offset = file_len(&part);
        if let Some(m) = &meta {
            if offset > m.total {
                discard_partial(dest);
                meta = None;
                offset = 0;
            } else if offset == m.total && m.total > 0 {
                return finish(dest, m);
            }
        }
        on_event(DownloadEvent::Resuming { from: offset, attempt, max_attempts });

        let mut req = agent.get(opts.url);
        if offset > 0 {
            req = req.set("Range", &format!("bytes={offset}-"));
        }
        let resp = match req.call() {
            Ok(r) => r,
            Err(ureq::Error::Status(416, _)) => {
                // Asked for bytes past the end: either already complete or the file changed.
                if let Some(m) = &meta {
                    if offset == m.total && m.total > 0 {
                        return finish(dest, m);
                    }
                }
                discard_partial(dest);
                meta = None;
                continue;
            }
            Err(ureq::Error::Status(code, _)) => {
                if code >= 500 && attempt < max_attempts {
                    last_err = format!("server error {code}");
                    sleep_cancellable(opts.backoff * attempt, cancel);
                    continue;
                }
                return Err(DownloadError::Http { status: code });
            }
            Err(e) => {
                last_err = short_err(&e.to_string());
                if attempt < max_attempts {
                    sleep_cancellable(opts.backoff * attempt, cancel);
                }
                continue;
            }
        };

        let status = resp.status();
        let (mut file, total) = if status == 206 {
            let Some((start, total)) = resp.header("Content-Range").and_then(parse_content_range)
            else {
                discard_partial(dest);
                meta = None;
                continue;
            };
            if start != offset || meta.as_ref().is_some_and(|m| m.total != total) {
                // Server sent a different piece or the file changed size: start clean.
                discard_partial(dest);
                meta = None;
                continue;
            }
            let f = OpenOptions::new().append(true).open(&part).map_err(io_err)?;
            (f, total)
        } else {
            // 200: server ignored the Range header — start from zero.
            let total = resp
                .header("Content-Length")
                .and_then(|v| v.parse::<u64>().ok())
                .unwrap_or(0);
            offset = 0;
            let f = File::create(&part).map_err(io_err)?;
            (f, total)
        };
        let m = DownloadMeta { tag: opts.tag.to_string(), total };
        write_meta(&part_meta, &m)?;
        meta = Some(m.clone());

        let mut reader = resp.into_reader();
        let mut buf = vec![0u8; 256 * 1024];
        let mut received = offset;
        let mut last_emit = 0u64;
        on_event(DownloadEvent::Progress { received, total });
        let stream_result: Result<(), String> = loop {
            if cancel() {
                let _ = file.flush();
                return Err(DownloadError::Cancelled { kept_bytes: file_len(&part) });
            }
            match reader.read(&mut buf) {
                Ok(0) => break Ok(()),
                Ok(n) => {
                    file.write_all(&buf[..n]).map_err(io_err)?;
                    received += n as u64;
                    if received - last_emit >= 1024 * 1024 || received == total {
                        last_emit = received;
                        on_event(DownloadEvent::Progress { received, total });
                    }
                }
                Err(e) => break Err(short_err(&e.to_string())),
            }
        };
        file.flush().map_err(io_err)?;
        drop(file);

        let have = file_len(&part);
        match stream_result {
            Ok(()) if total == 0 || have == total => {
                let m = DownloadMeta { tag: opts.tag.to_string(), total: have };
                return finish(dest, &m);
            }
            Ok(()) => {
                last_err = format!("connection closed early at {}", human_bytes(have));
            }
            Err(e) => last_err = e,
        }
        if attempt < max_attempts {
            sleep_cancellable(opts.backoff * attempt, cancel);
        }
    }

    Err(DownloadError::Network {
        detail: if last_err.is_empty() { "no response".into() } else { last_err },
        kept_bytes: file_len(&part),
    })
}

fn finish(dest: &Path, m: &DownloadMeta) -> Result<u64, DownloadError> {
    std::fs::rename(partial_path(dest), dest).map_err(io_err)?;
    let _ = std::fs::remove_file(partial_meta_path(dest));
    write_meta(&done_meta_path(dest), m)?;
    Ok(m.total)
}

fn sleep_cancellable(d: Duration, cancel: &dyn Fn() -> bool) {
    let step = Duration::from_millis(100);
    let mut left = d;
    while left > Duration::ZERO && !cancel() {
        let s = left.min(step);
        std::thread::sleep(s);
        left = left.saturating_sub(s);
    }
}

fn short_err(e: &str) -> String {
    let l = e.to_lowercase();
    if l.contains("timed out") || l.contains("timeout") {
        "the connection stalled".into()
    } else if l.contains("dns") || l.contains("resolve") {
        "could not reach the download server".into()
    } else if l.contains("reset") || l.contains("broken pipe") || l.contains("closed") {
        "the connection was reset".into()
    } else {
        e.chars().take(120).collect()
    }
}

#[cfg(test)]
pub(crate) mod test_server {
    //! Tiny HTTP/1.1 server that honours `Range` and can cut a response short.
    use std::io::{BufRead, BufReader, Write};
    use std::net::TcpListener;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::{Arc, Mutex};

    pub struct Server {
        pub url: String,
        pub requests: Arc<Mutex<Vec<Option<u64>>>>,
    }

    /// `cut_after[i]` = stop sending after that many body bytes on request `i`.
    pub fn serve(body: Vec<u8>, cut_after: Vec<Option<usize>>, honour_range: bool) -> Server {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/file.tar.zst", listener.local_addr().unwrap());
        let requests = Arc::new(Mutex::new(Vec::new()));
        let reqs = requests.clone();
        let count = Arc::new(AtomicUsize::new(0));
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let Ok(mut stream) = stream else { continue };
                let i = count.fetch_add(1, Ordering::SeqCst);
                let mut reader = BufReader::new(stream.try_clone().unwrap());
                let mut range: Option<u64> = None;
                loop {
                    let mut line = String::new();
                    if reader.read_line(&mut line).unwrap_or(0) == 0 || line == "\r\n" {
                        break;
                    }
                    let l = line.to_ascii_lowercase();
                    if let Some(v) = l.strip_prefix("range: bytes=") {
                        range = v.trim().trim_end_matches('-').parse().ok();
                    }
                }
                reqs.lock().unwrap().push(range);
                let total = body.len();
                let (start, head) = match range {
                    Some(s) if honour_range && (s as usize) >= total => {
                        let _ = stream.write_all(
                            format!("HTTP/1.1 416 Range Not Satisfiable\r\nContent-Range: bytes */{total}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").as_bytes(),
                        );
                        continue;
                    }
                    Some(s) if honour_range => (
                        s as usize,
                        format!(
                            "HTTP/1.1 206 Partial Content\r\nContent-Range: bytes {s}-{}/{total}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                            total - 1,
                            total - s as usize
                        ),
                    ),
                    _ => (
                        0,
                        format!("HTTP/1.1 200 OK\r\nContent-Length: {total}\r\nConnection: close\r\n\r\n"),
                    ),
                };
                let _ = stream.write_all(head.as_bytes());
                let mut slice = &body[start..];
                if let Some(Some(cut)) = cut_after.get(i) {
                    slice = &slice[..(*cut).min(slice.len())];
                }
                let _ = stream.write_all(slice);
                let _ = stream.flush();
                let _ = stream.shutdown(std::net::Shutdown::Both);
            }
        });
        Server { url, requests }
    }
}

#[cfg(test)]
mod tests {
    use super::test_server::serve;
    use super::*;

    fn tmpdir(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!(
            "dc-dl-{name}-{}-{:?}",
            std::process::id(),
            std::thread::current().id()
        ));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    fn body(n: usize) -> Vec<u8> {
        (0..n).map(|i| (i * 31 % 251) as u8).collect()
    }

    fn opts<'a>(url: &'a str, dest: &'a Path, attempts: u32) -> DownloadOptions<'a> {
        DownloadOptions {
            url,
            dest,
            tag: "v1.2.3",
            max_attempts: attempts,
            backoff: Duration::ZERO,
            read_timeout: Duration::from_secs(5),
        }
    }

    #[test]
    fn content_range_parses() {
        assert_eq!(parse_content_range("bytes 100-199/1000"), Some((100, 1000)));
        assert_eq!(parse_content_range("bytes */1000"), None);
    }

    #[test]
    fn dropped_connection_resumes_with_range_in_same_try() {
        let data = body(3_000_000);
        let srv = serve(data.clone(), vec![Some(1_000_000), Some(700_000)], true);
        let dir = tmpdir("same");
        let dest = dir.join("o.tar.zst");
        let mut events = vec![];
        let n = download_resumable(&opts(&srv.url, &dest, 5), &|| false, &mut |e| events.push(e))
            .unwrap();
        assert_eq!(n, 3_000_000);
        assert_eq!(std::fs::read(&dest).unwrap(), data);
        assert_eq!(
            *srv.requests.lock().unwrap(),
            vec![None, Some(1_000_000), Some(1_700_000)]
        );
        assert!(events.contains(&DownloadEvent::Resuming { from: 1_000_000, attempt: 2, max_attempts: 5 }));
        assert!(!partial_path(&dest).exists());
    }

    #[test]
    fn retry_after_failure_continues_from_saved_bytes_not_zero() {
        // First "Install" press: connection drops after 1.2 MB and the only attempt fails.
        let data = body(2_500_000);
        let srv = serve(data.clone(), vec![Some(1_200_000)], true);
        let dir = tmpdir("retry");
        let dest = dir.join("o.tar.zst");
        let err = download_resumable(&opts(&srv.url, &dest, 1), &|| false, &mut |_| {}).unwrap_err();
        assert!(matches!(err, DownloadError::Network { kept_bytes: 1_200_000, .. }), "{err:?}");
        assert!(err.message().contains("1 MB") || err.message().contains("MB"));
        assert_eq!(saved_bytes(&dest, "v1.2.3"), 1_200_000);

        // "Try again": asks only for the rest.
        let n = download_resumable(&opts(&srv.url, &dest, 1), &|| false, &mut |_| {}).unwrap();
        assert_eq!(n, 2_500_000);
        assert_eq!(std::fs::read(&dest).unwrap(), data);
        assert_eq!(*srv.requests.lock().unwrap(), vec![None, Some(1_200_000)]);
    }

    #[test]
    fn finished_download_is_reused_without_network() {
        let data = body(10_000);
        let srv = serve(data.clone(), vec![], true);
        let dir = tmpdir("reuse");
        let dest = dir.join("o.tar.zst");
        download_resumable(&opts(&srv.url, &dest, 1), &|| false, &mut |_| {}).unwrap();
        download_resumable(&opts(&srv.url, &dest, 1), &|| false, &mut |_| {}).unwrap();
        assert_eq!(srv.requests.lock().unwrap().len(), 1);
    }

    #[test]
    fn partial_from_other_release_is_discarded() {
        let data = body(50_000);
        let srv = serve(data.clone(), vec![], true);
        let dir = tmpdir("tag");
        let dest = dir.join("o.tar.zst");
        std::fs::write(partial_path(&dest), vec![9u8; 20_000]).unwrap();
        write_meta(&partial_meta_path(&dest), &DownloadMeta { tag: "v0.0.1".into(), total: 50_000 }).unwrap();
        download_resumable(&opts(&srv.url, &dest, 1), &|| false, &mut |_| {}).unwrap();
        assert_eq!(std::fs::read(&dest).unwrap(), data);
        assert_eq!(*srv.requests.lock().unwrap(), vec![None]);
    }

    #[test]
    fn server_ignoring_range_restarts_cleanly() {
        let data = body(40_000);
        let srv = serve(data.clone(), vec![], false);
        let dir = tmpdir("norange");
        let dest = dir.join("o.tar.zst");
        std::fs::write(partial_path(&dest), &data[..10_000]).unwrap();
        write_meta(&partial_meta_path(&dest), &DownloadMeta { tag: "v1.2.3".into(), total: 40_000 }).unwrap();
        download_resumable(&opts(&srv.url, &dest, 1), &|| false, &mut |_| {}).unwrap();
        assert_eq!(std::fs::read(&dest).unwrap(), data);
    }

    #[test]
    fn complete_partial_finishes_on_416() {
        let data = body(30_000);
        let srv = serve(data.clone(), vec![], true);
        let dir = tmpdir("416");
        let dest = dir.join("o.tar.zst");
        std::fs::write(partial_path(&dest), &data).unwrap();
        // meta lost the total (e.g. older note) → server says 416, treat as restart
        write_meta(&partial_meta_path(&dest), &DownloadMeta { tag: "v1.2.3".into(), total: 30_000 }).unwrap();
        let n = download_resumable(&opts(&srv.url, &dest, 2), &|| false, &mut |_| {}).unwrap();
        assert_eq!(n, 30_000);
        assert!(srv.requests.lock().unwrap().is_empty(), "complete partial needs no request");
    }

    #[test]
    fn cancel_keeps_partial() {
        let data = body(5_000_000);
        let srv = serve(data, vec![], true);
        let dir = tmpdir("cancel");
        let dest = dir.join("o.tar.zst");
        let seen = std::cell::Cell::new(0u64);
        let err = download_resumable(
            &opts(&srv.url, &dest, 1),
            &|| seen.get() >= 1_000_000,
            &mut |e| {
                if let DownloadEvent::Progress { received, .. } = e {
                    seen.set(received)
                }
            },
        )
        .unwrap_err();
        assert!(matches!(err, DownloadError::Cancelled { .. }));
        assert!(saved_bytes(&dest, "v1.2.3") >= 1_000_000);
    }

    /// Network check against the real GitHub release (Range across redirects):
    /// `cargo test --lib real_github_resume -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn real_github_resume() {
        let (tag, url, sum) = crate::ollama::install::resolve_release(crate::ollama::allowlist::OllamaArch::Amd64);
        eprintln!("tag={tag} url={url} sum={sum}");
        assert_ne!(tag, "latest");
        // Ask for the last 1 MB via Range through the redirects.
        let agent = agent(Duration::from_secs(30));
        let head = agent.head(&url).call().unwrap();
        eprintln!("final status {} len {:?}", head.status(), head.header("Content-Length"));
        let total: u64 = head.header("Content-Length").unwrap().parse().unwrap();
        let r = agent.get(&url).set("Range", &format!("bytes={}-", total - 1_000_000)).call().unwrap();
        assert_eq!(r.status(), 206);
        assert_eq!(parse_content_range(r.header("Content-Range").unwrap()), Some((total - 1_000_000, total)));
    }
}
