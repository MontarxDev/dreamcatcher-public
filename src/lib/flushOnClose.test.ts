/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type CloseHandler = (e: { preventDefault: () => void }) => Promise<void>;
let closeHandler: CloseHandler | null = null;
const unlisten = vi.fn();
vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({
    onCloseRequested: vi.fn(async (h: CloseHandler) => {
      closeHandler = h;
      return unlisten;
    }),
  }),
}));
type EventHandler = () => void;
const eventHandlers: Record<string, EventHandler> = {};
const unlistenEvent = vi.fn();
vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(async (name: string, h: EventHandler) => {
    eventHandlers[name] = h;
    return unlistenEvent;
  }),
}));
const invokeMock = vi.fn(async (_cmd: string) => undefined);
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (cmd: string) => invokeMock(cmd),
}));
const toastMock = vi.fn();
vi.mock("@/stores/toastStore", () => ({
  toast: (...a: unknown[]) => toastMock(...a),
}));

import {
  APP_EXIT_FLUSH_EVENT,
  CLOSE_FLUSH_TIMEOUT_MS,
  installCloseFlush,
  registerCloseHook,
} from "@/lib/flushOnClose";
import {
  registerBibleFlush,
  registerManuscriptFlush,
  registerPendingProbe,
  registerRetryFlush,
} from "@/lib/flushPendingSaves";

function evt() {
  return { preventDefault: vi.fn() };
}

beforeEach(() => {
  closeHandler = null;
  toastMock.mockReset();
  registerRetryFlush(null);
  registerBibleFlush(null);
  registerManuscriptFlush(null);
  registerPendingProbe("manuscript", null);
});
afterEach(() => {
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  vi.useRealTimers();
});

describe("flush on window close (Tauri)", () => {
  beforeEach(() => {
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
  });

  it("awaits the pending manuscript save before letting the window close", async () => {
    const order: string[] = [];
    registerManuscriptFlush(async () => {
      await new Promise((r) => setTimeout(r, 20));
      order.push("saved");
    });
    const dispose = await installCloseFlush();
    expect(closeHandler).toBeTypeOf("function");
    const e = evt();
    await closeHandler!(e);
    order.push("handler-done");
    expect(order).toEqual(["saved", "handler-done"]);
    expect(e.preventDefault).not.toHaveBeenCalled();
    dispose();
    expect(unlisten).toHaveBeenCalled();
  });

  it("a failed save blocks the first close with an error toast; closing again quits", async () => {
    registerManuscriptFlush(async () => false);
    await installCloseFlush();
    const first = evt();
    await closeHandler!(first);
    expect(first.preventDefault).toHaveBeenCalled();
    expect(toastMock).toHaveBeenCalledWith(expect.stringMatching(/close again/i), "error", expect.anything());
    // M9: the text isn't lost any more — it is in the crash-recovery journal.
    const msg = String(toastMock.mock.calls[0]![0]);
    expect(msg).not.toMatch(/will be lost/i);
    expect(msg).toMatch(/recover/i);
    const second = evt();
    await closeHandler!(second);
    expect(second.preventDefault).not.toHaveBeenCalled();
  });

  it("two overlapping close requests (menu accelerator + Ctrl+Q fallback) share one flush and can't bypass the failed-save warning", async () => {
    let calls = 0;
    registerManuscriptFlush(async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 20));
      return false;
    });
    await installCloseFlush();
    const first = evt();
    const second = evt();
    const p1 = closeHandler!(first);
    const p2 = closeHandler!(second);
    await Promise.all([p1, p2]);
    // Neither request closes the window: the save failed, and the second
    // request arrived while the first was still flushing (same gesture).
    expect(first.preventDefault).toHaveBeenCalled();
    expect(second.preventDefault).toHaveBeenCalled();
    expect(calls).toBe(1);
    expect(toastMock).toHaveBeenCalledTimes(1);
    // A deliberate close afterwards is the "quit anyway" confirmation.
    const third = evt();
    await closeHandler!(third);
    expect(third.preventDefault).not.toHaveBeenCalled();
  });

  it("an overlapping close request while a successful flush runs doesn't start a second flush", async () => {
    let calls = 0;
    registerManuscriptFlush(async () => {
      calls += 1;
      await new Promise((r) => setTimeout(r, 20));
    });
    await installCloseFlush();
    const first = evt();
    const second = evt();
    await Promise.all([closeHandler!(first), closeHandler!(second)]);
    expect(calls).toBe(1);
    expect(first.preventDefault).not.toHaveBeenCalled();
    // The duplicate is swallowed; the first request completes the close.
    expect(second.preventDefault).toHaveBeenCalled();
  });

  it("a hung save times out instead of hanging the close forever", async () => {
    vi.useFakeTimers();
    registerManuscriptFlush(() => new Promise(() => {}));
    await installCloseFlush();
    const e = evt();
    const p = closeHandler!(e);
    await vi.advanceTimersByTimeAsync(CLOSE_FLUSH_TIMEOUT_MS + 10);
    await p;
    // Not confirmed saved → warn once; a second close goes through.
    expect(e.preventDefault).toHaveBeenCalled();
  });
});

describe("beforeunload fallback (web/dev)", () => {
  it("flushes and asks the browser to confirm when a save is pending", async () => {
    const flush = vi.fn(async () => {});
    registerManuscriptFlush(flush);
    registerPendingProbe("manuscript", () => true);
    const dispose = await installCloseFlush();
    const e = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(e);
    expect(flush).toHaveBeenCalled();
    expect(e.defaultPrevented).toBe(true);
    dispose();
  });

  it("does nothing when nothing is pending", async () => {
    const flush = vi.fn(async () => {});
    registerManuscriptFlush(flush);
    registerPendingProbe("manuscript", () => false);
    const dispose = await installCloseFlush();
    const e = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(false);
    dispose();
  });
});

describe("flush on app-level quit (Tauri ExitRequested / signals / macOS terminate)", () => {
  beforeEach(() => {
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
    invokeMock.mockClear();
    for (const k of Object.keys(eventHandlers)) delete eventHandlers[k];
  });

  it("flushes pending saves, then tells Rust the exit may proceed", async () => {
    const order: string[] = [];
    registerManuscriptFlush(async () => {
      await new Promise((r) => setTimeout(r, 20));
      order.push("saved");
    });
    invokeMock.mockImplementation(async (cmd: string) => {
      order.push(cmd);
      return undefined;
    });
    const dispose = await installCloseFlush();
    const handler = eventHandlers[APP_EXIT_FLUSH_EVENT];
    expect(handler).toBeTypeOf("function");
    handler!();
    await vi.waitFor(() =>
      expect(order).toEqual([
        "saved",
        "backup_take",
        "crash_mark_clean",
        "app_exit_flushed",
      ]),
    );
    dispose();
    expect(unlistenEvent).toHaveBeenCalled();
  });

  it("a hung save still lets the app exit after the timeout", async () => {
    vi.useFakeTimers();
    registerManuscriptFlush(() => new Promise(() => {}));
    await installCloseFlush();
    eventHandlers[APP_EXIT_FLUSH_EVENT]!();
    await vi.advanceTimersByTimeAsync(CLOSE_FLUSH_TIMEOUT_MS + 10);
    expect(invokeMock).toHaveBeenCalledWith("app_exit_flushed");
  });

  it("a failed save still exits (the text is in the crash journal)", async () => {
    registerManuscriptFlush(async () => false);
    await installCloseFlush();
    eventHandlers[APP_EXIT_FLUSH_EVENT]!();
    await vi.waitFor(() => expect(invokeMock).toHaveBeenCalledWith("app_exit_flushed"));
  });
});

describe("close hooks (quiet Bible updates stamp their state before quitting)", () => {
  afterEach(() => {
    for (const k of Object.keys(eventHandlers)) delete eventHandlers[k];
  });

  it("run on Tauri close-requested, before the flush, and a throwing hook doesn't block the close", async () => {
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
    const order: string[] = [];
    const off1 = registerCloseHook(() => {
      order.push("hook");
    });
    const off2 = registerCloseHook(() => {
      throw new Error("boom");
    });
    registerManuscriptFlush(async () => {
      order.push("saved");
    });
    const dispose = await installCloseFlush();
    const e = evt();
    await closeHandler!(e);
    expect(order).toEqual(["hook", "saved"]);
    expect(e.preventDefault).not.toHaveBeenCalled();
    off1();
    off2();
    order.length = 0;
    await closeHandler!(evt());
    expect(order).toEqual(["saved"]);
    dispose();
  });

  it("run on the app-level exit event", async () => {
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
    const hook = vi.fn();
    const off = registerCloseHook(hook);
    const dispose = await installCloseFlush();
    eventHandlers[APP_EXIT_FLUSH_EVENT]!();
    expect(hook).toHaveBeenCalledTimes(1);
    off();
    dispose();
  });

  it("run on web beforeunload even when nothing is unsaved (no prompt then)", async () => {
    const hook = vi.fn();
    const off = registerCloseHook(hook);
    registerPendingProbe("manuscript", () => false);
    const dispose = await installCloseFlush();
    const e = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(e);
    expect(hook).toHaveBeenCalledTimes(1);
    expect(e.defaultPrevented).toBe(false);
    off();
    dispose();
  });
});
