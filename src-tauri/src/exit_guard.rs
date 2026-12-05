//! Flush pending saves before the app exits through a path that skips the
//! window's close-requested hook (which the frontend already handles):
//!
//! - `RunEvent::ExitRequested` with windows still open (`app.exit`, plugins,
//!   the signal path below);
//! - Unix SIGTERM / SIGHUP / SIGINT (logout, shutdown, `kill`, terminal close);
//! - macOS `applicationShouldTerminate:` (Dock "Quit", logout, shutdown —
//!   tao 0.35 doesn't implement it, so NSApp would otherwise terminate
//!   without any preventable event). Cargo feature `macos-quit-hook`
//!   (default on) so a Mac build can drop it without code changes.
//!
//! Each path emits [`FLUSH_EVENT`] to the webview and holds the exit until the
//! frontend calls [`app_exit_flushed`] (after `flushAllPendingSaves`, which it
//! bounds at ~2.5 s) or [`BACKSTOP`] passes. SIGKILL / force-quit / crashes
//! can't be intercepted by any process; the frontend's crash journal covers
//! those (restored at the next project open).

use std::sync::atomic::{AtomicBool, AtomicI32, Ordering};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, Runtime, State};

pub const FLUSH_EVENT: &str = "app://flush-before-exit";
/// The frontend times its flush out at 2.5 s; this is the hard stop.
pub const BACKSTOP: Duration = Duration::from_millis(3000);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum ExitDecision {
    /// Let the exit happen now.
    Proceed,
    /// Prevent it and flush first.
    Hold,
}

/// Policy for `RunEvent::ExitRequested`: hold only when a flush can help —
/// not after the flush (`allowed`), not when no webview is left to ask
/// (the last window already went through close-requested), and not for a
/// restart, where Tauri ignores `prevent_exit()` (M2).
pub(crate) fn exit_decision(allowed: bool, no_windows: bool, code: Option<i32>) -> ExitDecision {
    if allowed || no_windows || code == Some(tauri::RESTART_EXIT_CODE) {
        ExitDecision::Proceed
    } else {
        ExitDecision::Hold
    }
}

#[derive(Default)]
pub struct ExitGuard {
    /// Flush done (or timed out): the next exit request proceeds.
    allow: AtomicBool,
    /// A flush has been requested from the frontend.
    pending: AtomicBool,
    code: AtomicI32,
    /// Finish by replying to macOS `applicationShouldTerminate:` instead of
    /// calling `app.exit`.
    #[cfg_attr(
        not(all(any(target_os = "macos", dc_check_macos), feature = "macos-quit-hook")),
        allow(dead_code)
    )]
    mac_reply: AtomicBool,
}

impl ExitGuard {
    /// Handle `RunEvent::ExitRequested`. Returns true if the exit may proceed
    /// now; false means the caller must `prevent_exit()` (a flush is running).
    pub fn on_exit_requested<R: Runtime>(&self, app: &AppHandle<R>, code: Option<i32>) -> bool {
        let decision = exit_decision(
            self.allow.load(Ordering::SeqCst),
            app.webview_windows().is_empty(),
            code,
        );
        match decision {
            ExitDecision::Proceed => true,
            ExitDecision::Hold => {
                self.code.store(code.unwrap_or(0), Ordering::SeqCst);
                self.begin(app)
            }
        }
    }

    /// Ask the frontend to flush; arm the backstop. Returns true only if the
    /// frontend can't be reached (exit right away).
    fn begin<R: Runtime>(&self, app: &AppHandle<R>) -> bool {
        if self.pending.swap(true, Ordering::SeqCst) {
            return false; // already flushing
        }
        if app.emit(FLUSH_EVENT, ()).is_err() {
            self.allow.store(true, Ordering::SeqCst);
            return true;
        }
        let handle = app.clone();
        std::thread::spawn(move || {
            std::thread::sleep(BACKSTOP);
            handle.state::<ExitGuard>().finish(&handle);
        });
        false
    }

    /// Flush finished or timed out: really exit (once).
    pub fn finish<R: Runtime>(&self, app: &AppHandle<R>) {
        if self.allow.swap(true, Ordering::SeqCst) {
            return;
        }
        #[cfg(all(any(target_os = "macos", dc_check_macos), feature = "macos-quit-hook"))]
        if self.mac_reply.load(Ordering::SeqCst) {
            macos::reply_should_terminate();
            return;
        }
        app.exit(self.code.load(Ordering::SeqCst));
    }
}

/// Frontend: pending saves are flushed (or its own timeout passed).
#[tauri::command]
pub fn app_exit_flushed(app: AppHandle, guard: State<'_, ExitGuard>) {
    if guard.pending.load(Ordering::SeqCst) {
        guard.finish(&app);
    }
}

/// Install OS-level quit hooks (signals / macOS terminate). Call from setup.
pub fn install(app: &AppHandle) {
    #[cfg(unix)]
    signals::install(app.clone());
    #[cfg(all(any(target_os = "macos", dc_check_macos), feature = "macos-quit-hook"))]
    macos::install(app.clone());
    #[cfg(not(unix))]
    let _ = app;
}

/// SIGTERM / SIGHUP / SIGINT → the same flush-then-exit route (M3):
/// `sigaction` with `SA_RESTART`; the handler only writes a byte to a
/// self-pipe (async-signal-safe); a watcher thread blocked on the pipe does
/// the work. Signals within [`SAME_REQUEST`] of the first (e.g. SIGHUP +
/// SIGTERM together at logout) are one request; a later one means "stop
/// waiting" and exits immediately. An inherited SIG_IGN (`nohup`) is kept.
#[cfg(unix)]
mod signals {
    use super::ExitGuard;
    use std::sync::atomic::{AtomicI32, Ordering};
    use std::time::{Duration, Instant};
    use tauri::{AppHandle, Manager};

    pub(super) const SAME_REQUEST: Duration = Duration::from_millis(1000);

    /// Write end of the self-pipe (-1 until installed).
    static WAKE_FD: AtomicI32 = AtomicI32::new(-1);

    #[cfg(any(target_os = "linux", target_os = "android"))]
    unsafe fn errno_ptr() -> *mut libc::c_int {
        #[cfg(target_os = "linux")]
        return libc::__errno_location();
        #[cfg(target_os = "android")]
        return libc::__errno();
    }
    #[cfg(any(target_os = "macos", target_os = "ios", target_os = "freebsd"))]
    unsafe fn errno_ptr() -> *mut libc::c_int {
        libc::__error()
    }

    pub(super) extern "C" fn on_signal(_sig: libc::c_int) {
        // Async-signal-safe only: an atomic load and write(2); errno kept.
        let fd = WAKE_FD.load(Ordering::Relaxed);
        if fd < 0 {
            return;
        }
        unsafe {
            let saved = *errno_ptr();
            let b = 1u8;
            let _ = libc::write(fd, &b as *const u8 as *const libc::c_void, 1);
            *errno_ptr() = saved;
        }
    }

    /// (read end, write end); close-on-exec, non-blocking write end.
    pub(super) fn open_pipe() -> std::io::Result<(i32, i32)> {
        let mut fds = [0 as libc::c_int; 2];
        if unsafe { libc::pipe(fds.as_mut_ptr()) } != 0 {
            return Err(std::io::Error::last_os_error());
        }
        unsafe {
            for fd in fds {
                let fl = libc::fcntl(fd, libc::F_GETFD);
                libc::fcntl(fd, libc::F_SETFD, fl | libc::FD_CLOEXEC);
            }
            let fl = libc::fcntl(fds[1], libc::F_GETFL);
            libc::fcntl(fds[1], libc::F_SETFL, fl | libc::O_NONBLOCK);
        }
        Ok((fds[0], fds[1]))
    }

    pub(super) fn set_wake_fd(fd: i32) {
        WAKE_FD.store(fd, Ordering::SeqCst);
    }

    fn install_handler(sig: libc::c_int) {
        unsafe {
            let mut prev: libc::sigaction = std::mem::zeroed();
            if libc::sigaction(sig, std::ptr::null(), &mut prev) != 0 {
                return;
            }
            if prev.sa_sigaction == libc::SIG_IGN {
                return; // respect an inherited "ignore" (e.g. `nohup`)
            }
            let mut act: libc::sigaction = std::mem::zeroed();
            act.sa_sigaction = on_signal as extern "C" fn(libc::c_int) as libc::sighandler_t;
            act.sa_flags = libc::SA_RESTART;
            libc::sigemptyset(&mut act.sa_mask);
            libc::sigaction(sig, &act, std::ptr::null_mut());
        }
    }

    pub fn install(app: AppHandle) {
        let Ok((read_fd, write_fd)) = open_pipe() else {
            return; // no pipe: keep the default signal behaviour
        };
        set_wake_fd(write_fd);
        for sig in [libc::SIGTERM, libc::SIGHUP, libc::SIGINT] {
            install_handler(sig);
        }
        let spawned = std::thread::Builder::new()
            .name("dc-quit-signals".into())
            .spawn(move || {
                let mut first: Option<Instant> = None;
                let mut buf = [0u8; 16];
                loop {
                    let n = unsafe {
                        libc::read(read_fd, buf.as_mut_ptr() as *mut libc::c_void, buf.len())
                    };
                    if n < 0 {
                        if std::io::Error::last_os_error().kind() == std::io::ErrorKind::Interrupted
                        {
                            continue;
                        }
                        return;
                    }
                    if n == 0 {
                        return;
                    }
                    match first {
                        None => {
                            first = Some(Instant::now());
                            // Goes through RunEvent::ExitRequested → flush → exit.
                            app.exit(0);
                        }
                        Some(t) if t.elapsed() >= SAME_REQUEST => {
                            // Asked again: stop waiting for the flush.
                            app.state::<ExitGuard>().finish(&app);
                        }
                        Some(_) => {} // same burst as the first signal
                    }
                }
            });
        if spawned.is_err() {
            set_wake_fd(-1);
        }
    }
}

/// Adds `applicationShouldTerminate:` to tao's app delegate class at runtime
/// (Objective-C runtime + libdispatch C APIs only, no extra crates). Replies
/// `NSTerminateLater`, flushes, then `replyToApplicationShouldTerminate:YES`
/// so Dock Quit / logout / shutdown wait for the save instead of being
/// cancelled. tao's run-loop sources use the common modes, so IPC keeps
/// running during the terminate-later modal loop.
///
/// The reply is posted with `dispatch_async_f` on the main queue (I4): it
/// then runs from the run loop — never inside tao's event callback (which
/// holds tao's handler mutex that `applicationWillTerminate:` → tao
/// `AppState::exit` locks again) and never inside the IPC handler.
///
/// Type-checked on Linux with `RUSTFLAGS="--cfg dc_check_macos"`; runtime
/// behaviour needs a macOS smoke test. Disable with
/// `--no-default-features` (feature `macos-quit-hook`) if it misbehaves;
/// ExitRequested + the crash journal still cover quitting.
#[cfg(all(any(target_os = "macos", dc_check_macos), feature = "macos-quit-hook"))]
mod macos {
    use super::ExitGuard;
    use std::ffi::{c_char, c_void};
    use std::sync::atomic::Ordering;
    use std::sync::OnceLock;
    use tauri::{AppHandle, Manager};

    type Id = *mut c_void;
    type Sel = *const c_void;
    type Class = *mut c_void;

    const NS_TERMINATE_NOW: usize = 1;
    const NS_TERMINATE_LATER: usize = 2;

    /// Opaque `struct dispatch_queue_s`.
    #[repr(C)]
    struct DispatchQueue {
        _private: [u8; 0],
    }

    #[cfg_attr(target_os = "macos", link(name = "objc"))]
    extern "C" {
        fn objc_getClass(name: *const c_char) -> Class;
        fn sel_registerName(name: *const c_char) -> Sel;
        /// Returns ObjC `BOOL` (1 byte on every Apple ABI).
        fn class_addMethod(cls: Class, name: Sel, imp: *const c_void, types: *const c_char) -> u8;
        fn objc_msgSend();
    }

    // libdispatch lives in libSystem, which every macOS binary links.
    extern "C" {
        static _dispatch_main_q: DispatchQueue;
        fn dispatch_async_f(
            queue: *const DispatchQueue,
            context: *mut c_void,
            work: extern "C" fn(*mut c_void),
        );
    }

    static APP: OnceLock<AppHandle> = OnceLock::new();

    unsafe fn sel(name: &std::ffi::CStr) -> Sel {
        sel_registerName(name.as_ptr())
    }

    unsafe fn shared_app() -> Id {
        let send0: unsafe extern "C" fn(Id, Sel) -> Id =
            std::mem::transmute(objc_msgSend as unsafe extern "C" fn());
        let cls = objc_getClass(c"NSApplication".as_ptr());
        if cls.is_null() {
            return std::ptr::null_mut();
        }
        send0(cls, sel(c"sharedApplication"))
    }

    extern "C" fn should_terminate(_this: Id, _cmd: Sel, _sender: Id) -> usize {
        let Some(app) = APP.get() else {
            return NS_TERMINATE_NOW;
        };
        let guard = app.state::<ExitGuard>();
        if guard.allow.load(Ordering::SeqCst) || app.webview_windows().is_empty() {
            return NS_TERMINATE_NOW;
        }
        guard.mac_reply.store(true, Ordering::SeqCst);
        if guard.begin(app) {
            return NS_TERMINATE_NOW;
        }
        NS_TERMINATE_LATER
    }

    pub fn install(app: AppHandle) {
        if APP.set(app).is_err() {
            return;
        }
        unsafe {
            let cls = objc_getClass(c"TaoAppDelegateParent".as_ptr());
            if cls.is_null() {
                return;
            }
            let imp = should_terminate as extern "C" fn(Id, Sel, Id) -> usize;
            // "Q@:@": NSUInteger return, self, _cmd, sender. NO if the class
            // already has the method (a future tao may add it): leave it be.
            let added = class_addMethod(
                cls,
                sel(c"applicationShouldTerminate:"),
                imp as *const c_void,
                c"Q@:@".as_ptr(),
            ) != 0;
            if !added {
                return;
            }
            // AppKit may cache which optional delegate methods exist when the
            // delegate is set (tao set it before this ran): set it again so
            // the new method is seen (I4).
            let ns_app = shared_app();
            if ns_app.is_null() {
                return;
            }
            let send0: unsafe extern "C" fn(Id, Sel) -> Id =
                std::mem::transmute(objc_msgSend as unsafe extern "C" fn());
            let send_id: unsafe extern "C" fn(Id, Sel, Id) =
                std::mem::transmute(objc_msgSend as unsafe extern "C" fn());
            let delegate = send0(ns_app, sel(c"delegate"));
            if delegate.is_null() {
                return;
            }
            // tao keeps its own strong reference; NSApp's is weak.
            send_id(ns_app, sel(c"setDelegate:"), std::ptr::null_mut());
            send_id(ns_app, sel(c"setDelegate:"), delegate);
        }
    }

    extern "C" fn reply_on_main(_ctx: *mut c_void) {
        unsafe {
            let ns_app = shared_app();
            if ns_app.is_null() {
                return;
            }
            let send_bool: unsafe extern "C" fn(Id, Sel, i8) =
                std::mem::transmute(objc_msgSend as unsafe extern "C" fn());
            send_bool(ns_app, sel(c"replyToApplicationShouldTerminate:"), 1);
        }
    }

    /// `[NSApp replyToApplicationShouldTerminate:YES]`, posted to the main
    /// queue from any thread (see the module docs for why not inline).
    pub fn reply_should_terminate() {
        unsafe {
            dispatch_async_f(
                std::ptr::addr_of!(_dispatch_main_q),
                std::ptr::null_mut(),
                reply_on_main,
            );
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exit_decision_holds_only_when_a_flush_can_help() {
        assert_eq!(exit_decision(false, false, Some(0)), ExitDecision::Hold);
        assert_eq!(exit_decision(false, false, None), ExitDecision::Hold);
        // Already flushed / nothing to ask / restart (Tauri ignores prevent_exit).
        assert_eq!(exit_decision(true, false, Some(0)), ExitDecision::Proceed);
        assert_eq!(exit_decision(false, true, Some(0)), ExitDecision::Proceed);
        assert_eq!(
            exit_decision(false, false, Some(tauri::RESTART_EXIT_CODE)),
            ExitDecision::Proceed
        );
    }

    #[cfg(unix)]
    #[test]
    fn signal_handler_only_wakes_the_watcher_pipe() {
        let (r, w) = signals::open_pipe().unwrap();
        signals::set_wake_fd(w);
        signals::on_signal(libc::SIGTERM);
        signals::on_signal(libc::SIGHUP);
        let mut buf = [0u8; 8];
        let n = unsafe { libc::read(r, buf.as_mut_ptr() as *mut libc::c_void, buf.len()) };
        assert_eq!(n, 2);
        signals::set_wake_fd(-1);
        unsafe {
            libc::close(r);
            libc::close(w);
        }
    }
}
