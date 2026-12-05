/** @vitest-environment happy-dom */
/**
 * F11 has both a native menu accelerator (View → Focus mode) and a page-level
 * keydown handler. Where both see the same press, focus mode must toggle once
 * (not on-then-off), same as the File-menu shortcuts.
 */
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => []) }));
const menuHandlers: Record<string, () => void> = {};
vi.mock("@tauri-apps/api/event", () => ({
  listen: vi.fn(async (name: string, h: () => void) => {
    menuHandlers[name] = h;
    return () => undefined;
  }),
}));
vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({ onCloseRequested: vi.fn(async () => () => undefined) }),
}));
vi.mock("@/lib/navigationHistory", () => ({
  navigateToHome: vi.fn(),
  openEditorWithHistory: vi.fn(),
}));

import { useMenuBridge } from "@/lib/useMenuBridge";
import { useCloudKeyStatusStore } from "@/stores/cloudKeyStatusStore";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { useProjectStore } from "@/stores/projectStore";
import { useShellStore } from "@/stores/shellStore";

function pressF11() {
  const e = new KeyboardEvent("keydown", { key: "F11", code: "F11", bubbles: true, cancelable: true });
  act(() => {
    window.dispatchEvent(e);
  });
  return e;
}

beforeEach(() => {
  (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
  for (const k of Object.keys(menuHandlers)) delete menuHandlers[k];
  useProjectStore.setState({ loadProjects: vi.fn(async () => undefined) } as never);
  useOllamaStatusStore.setState({ refresh: vi.fn(async () => undefined) } as never);
  useCloudKeyStatusStore.setState({ refresh: vi.fn(async () => undefined) } as never);
  useShellStore.setState({ focusMode: false });
});
afterEach(() => {
  cleanup();
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
  vi.useRealTimers();
});

describe("useMenuBridge F11 / focus mode", () => {
  it("F11 keydown plus the menu accelerator event for the same press toggles once", async () => {
    const { unmount } = renderHook(() => useMenuBridge());
    await vi.waitFor(() => expect(menuHandlers["menu://focus-mode"]).toBeTypeOf("function"));
    const e = pressF11();
    expect(e.defaultPrevented).toBe(true);
    act(() => menuHandlers["menu://focus-mode"]!());
    expect(useShellStore.getState().focusMode).toBe(true);
    unmount();
  });

  it("separate F11 presses still toggle on and off", async () => {
    let now = 1_000;
    const spy = vi.spyOn(Date, "now").mockImplementation(() => now);
    const { unmount } = renderHook(() => useMenuBridge());
    pressF11();
    expect(useShellStore.getState().focusMode).toBe(true);
    now += 2_000;
    pressF11();
    expect(useShellStore.getState().focusMode).toBe(false);
    spy.mockRestore();
    unmount();
  });

  it("the menu item alone (clicked) toggles focus mode", async () => {
    const { unmount } = renderHook(() => useMenuBridge());
    await vi.waitFor(() => expect(menuHandlers["menu://focus-mode"]).toBeTypeOf("function"));
    act(() => menuHandlers["menu://focus-mode"]!());
    expect(useShellStore.getState().focusMode).toBe(true);
    unmount();
  });
});
