//! DreamCatcher's own copy of Ollama, run only while DreamCatcher is open.
//!
//! * Lives in `~/.local/share/DreamCatcher/local-ai/ollama` (no system files,
//!   no systemd service, no password).
//! * `start` runs `ollama serve` on a free private port on 127.0.0.1 in its
//!   own process group, with `PR_SET_PDEATHSIG` so it gets SIGTERM if
//!   DreamCatcher dies. Models come from the folder DreamCatcher already found
//!   (normally `~/.ollama/models`), so nothing is downloaded twice.
//! * `stop` (called on app exit) ends exactly the processes DreamCatcher
//!   started: the recorded PID (checked against its start time) and members
//!   of its process group / processes running DreamCatcher's own binary.
//! * A PID file lets the next launch clean up after a crash or `kill -9`.
//!
//! A system Ollama (`/usr/bin/ollama`, port 11434) or LM Studio is never
//! signalled: every target must match DreamCatcher's binary path or the
//! recorded process group *and* start no earlier than our server did.

use once_cell::sync::Lazy;
use parking_lot::Mutex;
use serde::{Deserialize, Serialize};
use std::os::unix::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct PidRecord {
    pub pid: u32,
    /// `/proc/<pid>/stat` field 22 (clock ticks since boot) — guards against PID reuse.
    pub start_ticks: u64,
    pub port: u16,
    pub binary: String,
}

#[derive(Debug, Clone, Serialize, Default, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub struct LocalAiStatus {
    /// DreamCatcher's own Ollama copy is present.
    pub installed: bool,
    pub running: bool,
    pub base_url: Option<String>,
    pub pid: Option<u32>,
    pub models_dir: Option<String>,
    pub install_dir: String,
    pub version: Option<String>,
    pub message: String,
}

struct Running {
    pid: u32,
    start_ticks: u64,
    port: u16,
    models_dir: PathBuf,
    exited: Arc<AtomicBool>,
}

pub struct Manager {
    root: PathBuf,
    state: Mutex<Option<Running>>,
}

static GLOBAL: Lazy<Manager> = Lazy::new(|| Manager::new(crate::paths::app_data_dir().join("local-ai")));

pub fn global() -> &'static Manager {
    &GLOBAL
}

pub type ReadyCheck = dyn Fn(&str) -> bool + Send + Sync;

/// Real readiness: the server answers `GET /api/version`.
pub fn http_ready(base_url: &str) -> bool {
    ureq::get(&format!("{base_url}/api/version"))
        .timeout(Duration::from_secs(2))
        .call()
        .map(|r| (200..300).contains(&r.status()))
        .unwrap_or(false)
}

impl Manager {
    pub fn new(root: PathBuf) -> Self {
        Self { root, state: Mutex::new(None) }
    }

    pub fn install_dir(&self) -> PathBuf {
        self.root.join("ollama")
    }

    pub fn binary(&self) -> PathBuf {
        self.install_dir().join("bin").join("ollama")
    }

    fn pid_file(&self) -> PathBuf {
        self.root.join("ollama.pid")
    }

    fn log_file(&self) -> PathBuf {
        self.root.join("ollama-serve.log")
    }

    pub fn is_installed(&self) -> bool {
        self.binary().is_file()
    }

    pub fn status(&self) -> LocalAiStatus {
        let st = self.state.lock();
        let running = st.as_ref().filter(|r| !r.exited.load(Ordering::SeqCst));
        LocalAiStatus {
            installed: self.is_installed(),
            running: running.is_some(),
            base_url: running.map(|r| base_url(r.port)),
            pid: running.map(|r| r.pid),
            models_dir: running.map(|r| r.models_dir.display().to_string()),
            install_dir: self.install_dir().display().to_string(),
            version: read_version_file(&self.root),
            message: match (self.is_installed(), running.is_some()) {
                (false, _) => "Local AI is not installed in DreamCatcher yet.".into(),
                (true, true) => "Local AI: running (stops when you close DreamCatcher)".into(),
                (true, false) => "Local AI: stopped".into(),
            },
        }
    }

    /// Start DreamCatcher's own Ollama (no-op if already running).
    pub fn start(
        &self,
        models_dir: &Path,
        ready: &ReadyCheck,
        ready_timeout: Duration,
    ) -> Result<LocalAiStatus, String> {
        {
            let st = self.state.lock();
            if st.as_ref().is_some_and(|r| !r.exited.load(Ordering::SeqCst)) {
                drop(st);
                return Ok(self.status());
            }
        }
        let bin = self.binary();
        if !bin.is_file() {
            return Err("Local AI is not installed in DreamCatcher yet. Press “Install local AI” first.".into());
        }
        self.reap_stale();
        std::fs::create_dir_all(models_dir)
            .map_err(|e| format!("Could not use the models folder {}: {e}", models_dir.display()))?;

        let port = free_port().ok_or("Could not find a free local port for the local AI.")?;
        let log = std::fs::File::create(self.log_file()).map_err(|e| e.to_string())?;
        let log2 = log.try_clone().map_err(|e| e.to_string())?;
        let exited = Arc::new(AtomicBool::new(false));
        let exited_t = exited.clone();
        let parent_pid = std::process::id() as libc::pid_t;
        let (tx, rx) = std::sync::mpsc::channel::<Result<u32, String>>();
        let bin_t = bin.clone();
        let models_t = models_dir.to_path_buf();

        // The spawning thread must outlive the child: PR_SET_PDEATHSIG fires when
        // the *thread* that forked it exits. This thread waits on the child, so
        // it lives exactly as long as the server.
        std::thread::Builder::new()
            .name("local-ai-supervisor".into())
            .spawn(move || {
                let mut cmd = crate::host_command::host_command(&bin_t);
                cmd.arg("serve")
                    .env("OLLAMA_HOST", format!("127.0.0.1:{port}"))
                    .env("OLLAMA_MODELS", &models_t)
                    // Unload a model from memory after 5 idle minutes.
                    .env("OLLAMA_KEEP_ALIVE", "5m")
                    .env_remove("OLLAMA_ORIGINS")
                    .stdin(Stdio::null())
                    .stdout(Stdio::from(log))
                    .stderr(Stdio::from(log2))
                    .process_group(0);
                unsafe {
                    cmd.pre_exec(move || {
                        if libc::prctl(libc::PR_SET_PDEATHSIG, libc::SIGTERM as libc::c_ulong, 0, 0, 0) != 0 {
                            return Err(std::io::Error::last_os_error());
                        }
                        // Parent already gone between fork and prctl → don't run orphaned.
                        if libc::getppid() != parent_pid {
                            libc::_exit(0);
                        }
                        Ok(())
                    });
                }
                match cmd.spawn() {
                    Ok(mut child) => {
                        let _ = tx.send(Ok(child.id()));
                        let _ = child.wait();
                        exited_t.store(true, Ordering::SeqCst);
                    }
                    Err(e) => {
                        exited_t.store(true, Ordering::SeqCst);
                        let _ = tx.send(Err(format!("Could not start the local AI: {e}")));
                    }
                }
            })
            .map_err(|e| e.to_string())?;

        let pid = rx
            .recv_timeout(Duration::from_secs(10))
            .map_err(|_| "The local AI did not start in time.".to_string())??;
        let start_ticks = proc_start_ticks(pid).unwrap_or(0);
        let rec = PidRecord { pid, start_ticks, port, binary: bin.display().to_string() };
        let _ = std::fs::write(self.pid_file(), serde_json::to_vec(&rec).unwrap_or_default());
        *self.state.lock() = Some(Running {
            pid,
            start_ticks,
            port,
            models_dir: models_dir.to_path_buf(),
            exited: exited.clone(),
        });

        let url = base_url(port);
        let deadline = Instant::now() + ready_timeout;
        while Instant::now() < deadline {
            if exited.load(Ordering::SeqCst) {
                self.stop();
                return Err(format!(
                    "The local AI stopped right after starting. Details are in {}",
                    self.log_file().display()
                ));
            }
            if ready(&url) {
                return Ok(self.status());
            }
            std::thread::sleep(Duration::from_millis(200));
        }
        self.stop();
        Err(format!(
            "The local AI did not answer within {} seconds, so DreamCatcher stopped it. Details are in {}",
            ready_timeout.as_secs(),
            self.log_file().display()
        ))
    }

    /// Stop everything DreamCatcher started. Returns the PIDs that were signalled.
    pub fn stop(&self) -> Vec<u32> {
        let run = self.state.lock().take();
        let mut signalled = Vec::new();
        if let Some(r) = run {
            signalled.extend(self.stop_tree(r.pid, r.start_ticks, Some(&r.exited)));
        }
        signalled.extend(self.kill_own_binary_procs(&signalled));
        let _ = std::fs::remove_file(self.pid_file());
        signalled
    }

    /// Clean up a server left behind by a crash (PID file) and any stray
    /// processes still running DreamCatcher's own Ollama binary.
    pub fn reap_stale(&self) -> Vec<u32> {
        if self.state.lock().as_ref().is_some_and(|r| !r.exited.load(Ordering::SeqCst)) {
            return Vec::new();
        }
        let mut signalled = Vec::new();
        if let Some(rec) = std::fs::read_to_string(self.pid_file())
            .ok()
            .and_then(|s| serde_json::from_str::<PidRecord>(&s).ok())
        {
            if rec.binary == self.binary().display().to_string()
                && proc_start_ticks(rec.pid) == Some(rec.start_ticks)
                && proc_runs_binary(rec.pid, &self.binary())
            {
                signalled.extend(self.stop_tree(rec.pid, rec.start_ticks, None));
            }
        }
        signalled.extend(self.kill_own_binary_procs(&signalled));
        let _ = std::fs::remove_file(self.pid_file());
        signalled
    }

    fn stop_tree(&self, pid: u32, start_ticks: u64, exited: Option<&Arc<AtomicBool>>) -> Vec<u32> {
        let mut signalled = Vec::new();
        let is_ours = |p: u32| proc_start_ticks(p) == Some(start_ticks);
        // 1) Ask the server to shut down (it stops its own model runners).
        if is_ours(pid) {
            unsafe { libc::kill(pid as libc::pid_t, libc::SIGTERM) };
            signalled.push(pid);
        }
        let gone = |p: u32| exited.is_some_and(|e| e.load(Ordering::SeqCst)) || !is_ours(p);
        wait_until(Duration::from_secs(6), || gone(pid));
        // 2) Leftovers in its process group (only processes started after it).
        let members = group_members(pid, start_ticks);
        for &(m, _) in &members {
            unsafe { libc::kill(m as libc::pid_t, libc::SIGTERM) };
            signalled.push(m);
        }
        wait_until(Duration::from_secs(2), || {
            members.iter().all(|&(m, t)| proc_start_ticks(m) != Some(t))
        });
        // 3) Force anything still there (re-checked by start time first).
        for &(m, t) in &members {
            if proc_start_ticks(m) == Some(t) {
                unsafe { libc::kill(m as libc::pid_t, libc::SIGKILL) };
            }
        }
        if !gone(pid) && is_ours(pid) {
            unsafe { libc::kill(pid as libc::pid_t, libc::SIGKILL) };
            wait_until(Duration::from_secs(2), || gone(pid));
        }
        signalled
    }

    /// Processes owned by this user that run DreamCatcher's own binary
    /// (e.g. `…/local-ai/ollama/bin/ollama runner`) — never a system Ollama.
    fn kill_own_binary_procs(&self, skip: &[u32]) -> Vec<u32> {
        let bin = self.binary();
        let me = std::process::id();
        let found: Vec<(u32, u64)> = list_pids()
            .into_iter()
            .filter(|&p| p != me && !skip.contains(&p) && proc_uid(p) == Some(unsafe { libc::getuid() }))
            .filter(|&p| proc_runs_binary(p, &bin))
            .filter_map(|p| proc_start_ticks(p).map(|t| (p, t)))
            .collect();
        for &(p, _) in &found {
            unsafe { libc::kill(p as libc::pid_t, libc::SIGTERM) };
        }
        wait_until(Duration::from_secs(3), || {
            found.iter().all(|&(p, t)| proc_start_ticks(p) != Some(t))
        });
        for &(p, t) in &found {
            if proc_start_ticks(p) == Some(t) {
                unsafe { libc::kill(p as libc::pid_t, libc::SIGKILL) };
            }
        }
        found.into_iter().map(|(p, _)| p).collect()
    }
}

pub fn base_url(port: u16) -> String {
    format!("http://127.0.0.1:{port}")
}

fn read_version_file(root: &Path) -> Option<String> {
    let s = std::fs::read_to_string(root.join("installed.json")).ok()?;
    let v: serde_json::Value = serde_json::from_str(&s).ok()?;
    v.get("tag").and_then(|t| t.as_str()).map(|s| s.to_string())
}

pub fn write_version_file(root: &Path, tag: &str) {
    let _ = std::fs::write(
        root.join("installed.json"),
        serde_json::json!({ "tag": tag, "installedAt": chrono::Utc::now().to_rfc3339() }).to_string(),
    );
}

/// Pick the models folder for DreamCatcher's server: the writer's chosen
/// folder, then `$OLLAMA_MODELS`, then `~/.ollama/models` (created if needed)
/// so models found earlier are reused and later pulls are shared.
pub fn resolve_models_dir(chosen: Option<&str>, env: Option<PathBuf>, home: &Path) -> PathBuf {
    if let Some(c) = chosen.map(str::trim).filter(|c| !c.is_empty()) {
        let p = PathBuf::from(c);
        if p.is_dir() {
            return p;
        }
    }
    if let Some(e) = env.filter(|e| e.is_dir()) {
        return e;
    }
    home.join(".ollama").join("models")
}

fn free_port() -> Option<u16> {
    std::net::TcpListener::bind("127.0.0.1:0")
        .ok()?
        .local_addr()
        .ok()
        .map(|a| a.port())
}

fn wait_until(limit: Duration, mut done: impl FnMut() -> bool) {
    let end = Instant::now() + limit;
    while Instant::now() < end {
        if done() {
            return;
        }
        std::thread::sleep(Duration::from_millis(50));
    }
}

fn list_pids() -> Vec<u32> {
    std::fs::read_dir("/proc")
        .map(|rd| {
            rd.filter_map(|e| e.ok()?.file_name().to_str()?.parse::<u32>().ok())
                .collect()
        })
        .unwrap_or_default()
}

/// Fields after the `(comm)` part of `/proc/<pid>/stat`.
fn stat_fields(pid: u32) -> Option<Vec<String>> {
    let s = std::fs::read_to_string(format!("/proc/{pid}/stat")).ok()?;
    let after = &s[s.rfind(')')? + 1..];
    Some(after.split_whitespace().map(|x| x.to_string()).collect())
}

/// Start time; `None` when the process is gone or is a zombie.
pub fn proc_start_ticks(pid: u32) -> Option<u64> {
    let f = stat_fields(pid)?;
    // f[0] = state (field 3), f[19] = starttime (field 22)
    if f.first().map(String::as_str) == Some("Z") {
        return None;
    }
    f.get(19)?.parse().ok()
}

fn proc_pgrp(pid: u32) -> Option<u32> {
    stat_fields(pid)?.get(2)?.parse().ok()
}

fn proc_uid(pid: u32) -> Option<u32> {
    let s = std::fs::read_to_string(format!("/proc/{pid}/status")).ok()?;
    s.lines()
        .find_map(|l| l.strip_prefix("Uid:"))?
        .split_whitespace()
        .next()?
        .parse()
        .ok()
}

/// True when the process's executable (or, for a script, its first argument)
/// is exactly `bin`.
pub fn proc_runs_binary(pid: u32, bin: &Path) -> bool {
    let want = std::fs::canonicalize(bin).unwrap_or_else(|_| bin.to_path_buf());
    if let Ok(exe) = std::fs::read_link(format!("/proc/{pid}/exe")) {
        let s = exe.to_string_lossy();
        let s = s.strip_suffix(" (deleted)").unwrap_or(&s);
        if Path::new(s) == want {
            return true;
        }
    }
    let Ok(raw) = std::fs::read(format!("/proc/{pid}/cmdline")) else {
        return false;
    };
    raw.split(|b| *b == 0)
        .take(2)
        .filter(|a| !a.is_empty())
        .any(|a| {
            let p = PathBuf::from(String::from_utf8_lossy(a).to_string());
            std::fs::canonicalize(&p).unwrap_or(p) == want
        })
}

/// Live members of process group `pgid` (excluding the leader) that started
/// no earlier than the leader did.
fn group_members(pgid: u32, leader_start: u64) -> Vec<(u32, u64)> {
    let uid = unsafe { libc::getuid() };
    list_pids()
        .into_iter()
        .filter(|&p| p != pgid && proc_pgrp(p) == Some(pgid) && proc_uid(p) == Some(uid))
        .filter_map(|p| proc_start_ticks(p).map(|t| (p, t)))
        .filter(|&(_, t)| t >= leader_start)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::os::unix::fs::PermissionsExt;

    fn tmpdir(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("dc-lai-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        std::fs::create_dir_all(&d).unwrap();
        d
    }

    /// Fake `ollama`: `serve` records its env, starts one "runner" (itself)
    /// and a plain `sleep` child, then waits. `runner` just sleeps.
    fn fake_ollama(path: &Path) {
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(
            path,
            r#"#!/bin/sh
if [ "$1" = "runner" ]; then while :; do sleep 1; done; fi
if [ "$1" = "serve" ]; then
  echo "$OLLAMA_HOST|$OLLAMA_MODELS" > "$(dirname "$0")/../env.txt"
  "$0" runner &
  sleep 300 &
  trap 'kill $(jobs -p) 2>/dev/null; exit 0' TERM
  wait
fi
"#,
        )
        .unwrap();
        std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o755)).unwrap();
    }

    fn alive(pid: u32) -> bool {
        proc_start_ticks(pid).is_some()
    }

    fn own_procs(bin: &Path) -> Vec<u32> {
        list_pids().into_iter().filter(|&p| proc_runs_binary(p, bin)).collect()
    }

    fn always_ready(_: &str) -> bool {
        true
    }

    #[test]
    fn models_dir_prefers_choice_then_env_then_home() {
        let d = tmpdir("models");
        let chosen = d.join("chosen");
        let env = d.join("env");
        std::fs::create_dir_all(&chosen).unwrap();
        std::fs::create_dir_all(&env).unwrap();
        let home = d.join("home");
        assert_eq!(resolve_models_dir(Some(chosen.to_str().unwrap()), Some(env.clone()), &home), chosen);
        assert_eq!(resolve_models_dir(Some(""), Some(env.clone()), &home), env);
        assert_eq!(resolve_models_dir(None, None, &home), home.join(".ollama/models"));
        assert_eq!(resolve_models_dir(Some("/does/not/exist"), None, &home), home.join(".ollama/models"));
    }

    #[test]
    fn start_uses_private_port_and_models_dir_then_stop_ends_whole_tree() {
        let d = tmpdir("life");
        let m = Manager::new(d.join("local-ai"));
        fake_ollama(&m.binary());
        let models = d.join("models");
        let st = m.start(&models, &always_ready, Duration::from_secs(5)).unwrap();
        assert!(st.running);
        assert_eq!(st.message, "Local AI: running (stops when you close DreamCatcher)");
        let url = st.base_url.clone().unwrap();
        assert!(url.starts_with("http://127.0.0.1:"));
        assert!(!url.ends_with(":11434"));
        let pid = st.pid.unwrap();
        // Wait for the fake to spawn its runner and write env.
        wait_until(Duration::from_secs(3), || own_procs(&m.binary()).len() >= 2);
        let env = std::fs::read_to_string(m.install_dir().join("env.txt")).unwrap();
        assert!(env.contains(&url.trim_start_matches("http://").to_string()));
        assert!(env.trim_end().ends_with(models.to_str().unwrap()));
        let pgid = proc_pgrp(pid).unwrap();
        assert_eq!(pgid, pid, "server runs in its own process group");
        let members: Vec<u32> = list_pids().into_iter().filter(|&p| proc_pgrp(p) == Some(pgid)).collect();
        assert!(members.len() >= 3, "server + runner + sleep: {members:?}");
        assert!(m.pid_file().is_file());

        m.stop();
        wait_until(Duration::from_secs(3), || members.iter().all(|&p| !alive(p)));
        for p in members {
            assert!(!alive(p), "pid {p} still running after stop");
        }
        assert!(!m.status().running);
        assert!(!m.pid_file().exists());
    }

    #[test]
    fn stop_never_touches_another_ollama() {
        let d = tmpdir("other");
        let m = Manager::new(d.join("local-ai"));
        fake_ollama(&m.binary());
        // "System" Ollama: same script, different path, started by someone else.
        let system_bin = d.join("usr/bin/ollama");
        fake_ollama(&system_bin);
        let mut system = std::process::Command::new(&system_bin).arg("runner").spawn().unwrap();
        let system_pid = system.id();

        m.start(&d.join("models"), &always_ready, Duration::from_secs(5)).unwrap();
        m.stop();
        m.reap_stale();
        assert!(alive(system_pid), "a system Ollama must never be stopped");
        let _ = system.kill();
        let _ = system.wait();
    }

    #[test]
    fn next_launch_reaps_server_left_by_a_crash() {
        let d = tmpdir("crash");
        let m = Manager::new(d.join("local-ai"));
        fake_ollama(&m.binary());
        // Simulate a previous DreamCatcher that died without cleanup: a detached
        // server (own group, no death signal) plus its PID file.
        let mut leftover = std::process::Command::new(m.binary())
            .arg("serve")
            .process_group(0)
            .spawn()
            .unwrap();
        let pid = leftover.id();
        wait_until(Duration::from_secs(3), || own_procs(&m.binary()).len() >= 2);
        let rec = PidRecord {
            pid,
            start_ticks: proc_start_ticks(pid).unwrap(),
            port: 1,
            binary: m.binary().display().to_string(),
        };
        std::fs::write(m.pid_file(), serde_json::to_vec(&rec).unwrap()).unwrap();
        // An orphaned runner from that crash, no longer in the server's group.
        let mut orphan = std::process::Command::new(m.binary())
            .arg("runner")
            .process_group(0)
            .spawn()
            .unwrap();
        wait_until(Duration::from_secs(3), || own_procs(&m.binary()).len() >= 3);
        assert!(own_procs(&m.binary()).len() >= 3);

        let fresh = Manager::new(d.join("local-ai"));
        let reaped = fresh.reap_stale();
        assert!(reaped.contains(&pid));
        let _ = leftover.wait();
        let _ = orphan.wait();
        wait_until(Duration::from_secs(3), || own_procs(&m.binary()).is_empty());
        assert!(own_procs(&m.binary()).is_empty(), "runner orphans are cleaned too");
        assert!(!m.pid_file().exists());
    }

    #[test]
    fn stale_pid_file_for_unrelated_process_is_ignored() {
        let d = tmpdir("reuse");
        let m = Manager::new(d.join("local-ai"));
        fake_ollama(&m.binary());
        let mut other = std::process::Command::new("sleep").arg("30").spawn().unwrap();
        let rec = PidRecord {
            pid: other.id(),
            start_ticks: proc_start_ticks(other.id()).unwrap(),
            port: 1,
            binary: m.binary().display().to_string(),
        };
        std::fs::write(m.pid_file(), serde_json::to_vec(&rec).unwrap()).unwrap();
        m.reap_stale();
        assert!(alive(other.id()), "PID reuse must not kill an unrelated process");
        let _ = other.kill();
        let _ = other.wait();
    }

    #[test]
    fn server_that_never_answers_is_stopped() {
        let d = tmpdir("timeout");
        let m = Manager::new(d.join("local-ai"));
        fake_ollama(&m.binary());
        let err = m.start(&d.join("models"), &|_| false, Duration::from_millis(600)).unwrap_err();
        assert!(err.contains("did not answer"), "{err}");
        wait_until(Duration::from_secs(3), || own_procs(&m.binary()).is_empty());
        assert!(own_procs(&m.binary()).is_empty());
    }

    #[test]
    fn not_installed_gives_plain_message() {
        let d = tmpdir("none");
        let m = Manager::new(d.join("local-ai"));
        let err = m.start(&d.join("models"), &always_ready, Duration::from_secs(1)).unwrap_err();
        assert!(err.contains("not installed"));
        assert!(!m.status().installed);
    }

    /// Manual end-to-end check with the real Ollama tarball:
    /// `DC_REAL_OLLAMA_TARBALL=/path/ollama-linux-amd64.tar.zst cargo test --lib real_ollama -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn real_ollama_unpack_start_stop() {
        let Some(tarball) = std::env::var_os("DC_REAL_OLLAMA_TARBALL") else { return };
        let d = tmpdir("real");
        let m = Manager::new(d.join("local-ai"));
        let t0 = Instant::now();
        crate::ollama::extract::extract_tar_zst(Path::new(&tarball), &m.install_dir(), Box::new(|_| {})).unwrap();
        eprintln!("unpacked in {:?}", t0.elapsed());
        assert!(m.is_installed());
        let models = d.join("models");
        let st = m.start(&models, &http_ready, Duration::from_secs(30)).unwrap();
        eprintln!("started {st:?}");
        let url = st.base_url.clone().unwrap();
        let body = ureq::get(&format!("{url}/api/tags")).call().unwrap().into_string().unwrap();
        eprintln!("tags: {body}");
        let pid = st.pid.unwrap();
        let stopped = m.stop();
        eprintln!("stopped {stopped:?}");
        assert!(!alive(pid));
        assert!(own_procs(&m.binary()).is_empty());
        assert!(ureq::get(&format!("{url}/api/tags")).call().is_err());
    }
}
