/** @vitest-environment happy-dom */
/**
 * Live AppImage (Linux): Ctrl+Q in the editor did nothing. The desktop app's
 * page-level fallback must invoke the same Rust quit path as File → Quit
 * (`app_quit` → close main window → close-flush), once per press.
 */
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const invokeMock = vi.fn(async (_cmd: string, _args?: unknown): Promise<unknown> => []);
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (cmd: string, args?: unknown) => invokeMock(cmd, args),
}));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(async () => () => undefined) }));
vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({ onCloseRequested: vi.fn(async () => () => undefined) }),
}));
const navigateToHome = vi.fn();
vi.mock("@/lib/navigationHistory", () => ({
  navigateToHome: () => navigateToHome(),
  openEditorWithHistory: vi.fn(),
}));

import { useMenuBridge } from "@/lib/useMenuBridge";
import { useCloudKeyStatusStore } from "@/stores/cloudKeyStatusStore";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { useProjectStore } from "@/stores/projectStore";
import { useShellStore } from "@/stores/shellStore";

function press(init: KeyboardEventInit) {
  const e = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
  act(() => {
    window.dispatchEvent(e);
  });
  return e;
}

const quitCalls = () => invokeMock.mock.calls.filter((c) => c[0] === "app_quit").length;

beforeEach(() => {
  (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
  Object.defineProperty(navigator, "platform", { value: "Linux x86_64", configurable: true });
  useProjectStore.setState({ loadProjects: vi.fn(async () => undefined) } as never);
  // No network from the status pollers in this test.
  useOllamaStatusStore.setState({ refresh: vi.fn(async () => undefined) } as never);
  useCloudKeyStatusStore.setState({ refresh: vi.fn(async () => undefined) } as never);
  invokeMock.mockClear();
  navigateToHome.mockClear();
});
afterEach(() => {
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
});

describe("useMenuBridge keyboard fallback (Linux)", () => {
  it("Ctrl+Q invokes app_quit once and prevents the default", async () => {
    const { unmount } = renderHook(() => useMenuBridge());
    const e = press({ key: "q", code: "KeyQ", ctrlKey: true });
    expect(e.defaultPrevented).toBe(true);
    await vi.waitFor(() => expect(quitCalls()).toBe(1));
    // Double press while closing: still one close request.
    press({ key: "q", code: "KeyQ", ctrlKey: true });
    await Promise.resolve();
    expect(quitCalls()).toBe(1);
    unmount();
  });

  it("Ctrl+N opens the naming dialog and does not create a project", () => {
    const createProject = vi.fn();
    useProjectStore.setState({ createProject } as never);
    useShellStore.setState({ newProjectOpen: false } as never);
    const { unmount } = renderHook(() => useMenuBridge());
    const e = press({ key: "n", code: "KeyN", ctrlKey: true });
    expect(e.defaultPrevented).toBe(true);
    expect(createProject).not.toHaveBeenCalled();
    expect(useShellStore.getState().newProjectOpen).toBe(true);
    unmount();
  });

  it("Ctrl+Shift+H goes Home", () => {
    const { unmount } = renderHook(() => useMenuBridge());
    press({ key: "H", code: "KeyH", ctrlKey: true, shiftKey: true });
    expect(navigateToHome).toHaveBeenCalledTimes(1);
    unmount();
  });

  it("outside the desktop app (Vite/browser) Ctrl+Q is left alone", () => {
    delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
    const { unmount } = renderHook(() => useMenuBridge());
    const e = press({ key: "q", code: "KeyQ", ctrlKey: true });
    expect(e.defaultPrevented).toBe(false);
    expect(quitCalls()).toBe(0);
    unmount();
  });
});
