/**
 * Flush pending saves when the app window closes or quits (review I9).
 *
 * Tauri: `onCloseRequested` awaits `flushAllPendingSaves()` (bounded by
 * CLOSE_FLUSH_TIMEOUT_MS) before the window is destroyed. If a save failed or
 * didn't finish in time, the first close is cancelled with an error toast
 * (the text is still in memory); closing again within CONFIRM_WINDOW_MS quits.
 * The native Quit menu item (Cmd/Ctrl+Q) closes the main window so it goes
 * through the same path (src-tauri/src/lib.rs).
 *
 * App-level quit that skips close-requested (Rust `RunEvent::ExitRequested`,
 * SIGTERM/SIGHUP/SIGINT, macOS Dock Quit / logout via
 * `applicationShouldTerminate:`; src-tauri/src/exit_guard.rs): Rust emits
 * APP_EXIT_FLUSH_EVENT and holds the exit; we flush (bounded by the same
 * timeout) and write the crash journal, then call `app_exit_flushed`. The
 * exit always proceeds — the OS may not allow a cancel (logout, SIGTERM) —
 * and any text a failed save couldn't write is in the crash journal,
 * restored at the next project open. Rust also exits on its own ~3 s
 * backstop if the webview never answers.
 *
 * Web/dev: a `beforeunload` fallback starts a best-effort flush and asks the
 * browser to confirm leaving while something is unsaved (it can't await).
 */
import { editJournal } from "@/lib/editJournal";
import { flushAllPendingSaves, hasPendingSaves } from "@/lib/flushPendingSaves";
import { toast } from "@/stores/toastStore";

export const CLOSE_FLUSH_TIMEOUT_MS = 2500;
/** Emitted by Rust (exit_guard.rs FLUSH_EVENT) before an app-level exit. */
export const APP_EXIT_FLUSH_EVENT = "app://flush-before-exit";
/** A second close within this window quits even if the save didn't succeed. */
const CONFIRM_WINDOW_MS = 15_000;

/**
 * Synchronous "the app is about to close" hooks (e.g. the quiet Bible update
 * stamps its pending state so it resumes after a restart). They run first on
 * every close path — Tauri close-requested, the app-exit event and web
 * beforeunload. A throwing hook is logged and never blocks the close.
 */
const closeHooks = new Set<() => void>();

export function registerCloseHook(hook: () => void): () => void {
  closeHooks.add(hook);
  return () => {
    closeHooks.delete(hook);
  };
}

function runCloseHooks(): void {
  for (const hook of [...closeHooks]) {
    try {
      hook();
    } catch (err) {
      console.error("close hook failed", err);
    }
  }
}

async function snapshotAndMarkClean(): Promise<void> {
  try {
    const { backupOnClose } = await import("@/domain/backup/client");
    await backupOnClose();
  } catch (err) {
    console.error("backup on close failed", err);
  }
  try {
    const { markSessionClean } = await import("@/domain/crash/client");
    await markSessionClean();
  } catch (err) {
    console.error("session mark failed", err);
  }
}

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/** Flush all pending saves; resolves "timeout" if it takes longer than `ms`. */
export async function flushPendingSavesWithTimeout(
  ms = CLOSE_FLUSH_TIMEOUT_MS,
): Promise<"ok" | "failed" | "timeout"> {
  // Insurance: if the DB save below times out or the
  // process dies, the newest text is in the local crash journal.
  void editJournal.flushWrites();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<"timeout">((resolve) => {
    timer = setTimeout(() => resolve("timeout"), ms);
  });
  try {
    return await Promise.race([
      flushAllPendingSaves().then((r): "ok" | "failed" =>
        r.ok ? "ok" : "failed",
      ),
      timeout,
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/** Install close/quit flush hooks. Resolves to a disposer. */
export async function installCloseFlush(): Promise<() => void> {
  const disposers: (() => void)[] = [];

  if (isTauri()) {
    let warnedAt = 0;
    // One close-flush at a time. A second close request that arrives while
    // the first is still flushing (e.g. the native Quit accelerator *and* the
    // Ctrl+Q keyboard fallback, or a double-click on X) is the same gesture:
    // it is swallowed and the first request decides. Otherwise the duplicate
    // would see the first one's fresh warning as "user insists" and quit
    // past a failed save.
    let closing = false;
    try {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      const unlisten = await getCurrentWindow().onCloseRequested(async (event) => {
        if (closing) {
          event.preventDefault();
          return;
        }
        closing = true;
        runCloseHooks();
        let outcome: Awaited<ReturnType<typeof flushPendingSavesWithTimeout>>;
        try {
          outcome = await flushPendingSavesWithTimeout();
        } finally {
          closing = false;
        }
        if (outcome === "ok") {
          await snapshotAndMarkClean();
          return;
        }
        const now = Date.now();
        if (warnedAt && now - warnedAt < CONFIRM_WINDOW_MS) {
          await snapshotAndMarkClean();
          return; // user insists
        }
        warnedAt = now;
        event.preventDefault();
        toast(
          outcome === "timeout"
            ? "Still saving your latest changes. Close again to quit anyway."
            : "Couldn't save your latest changes. Close again to quit anyway — the unsaved text is kept and recovered when you reopen the project.",
          "error",
          { ttlMs: 10_000 },
        );
      });
      disposers.push(unlisten);
    } catch (err) {
      console.error("close-requested hook unavailable", err);
    }
    try {
      const { listen } = await import("@tauri-apps/api/event");
      const { invoke } = await import("@tauri-apps/api/core");
      let exiting = false;
      const unlistenExit = await listen(APP_EXIT_FLUSH_EVENT, () => {
        if (exiting) return;
        exiting = true;
        runCloseHooks();
        void (async () => {
          try {
            await flushPendingSavesWithTimeout();
            await editJournal.flushWrites();
            await snapshotAndMarkClean();
          } finally {
            await invoke("app_exit_flushed").catch((err: unknown) =>
              console.error("app_exit_flushed failed", err),
            );
          }
        })();
      });
      disposers.push(unlistenExit);
    } catch (err) {
      console.error("exit-requested hook unavailable", err);
    }
  } else if (typeof window !== "undefined") {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      runCloseHooks();
      if (!hasPendingSaves()) return;
      void flushAllPendingSaves();
      e.preventDefault();
      // Legacy browsers need returnValue set to show the prompt.
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    disposers.push(() => window.removeEventListener("beforeunload", onBeforeUnload));
  }

  return () => {
    for (const d of disposers) d();
  };
}
