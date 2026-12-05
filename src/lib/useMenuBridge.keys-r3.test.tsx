/** @vitest-environment happy-dom */
/**
 * QA round 3: Ctrl+B must not double-fire in the manuscript; Ctrl+H opens Find. (Template: Ctrl+Q in the editor did nothing. The desktop app's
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
import { useBibleStore } from "@/stores/bibleStore";
import { useFindReplaceStore } from "@/stores/findReplaceStore";

function press(init: KeyboardEventInit) {
  const e = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
  act(() => {
    window.dispatchEvent(e);
  });
  return e;
}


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

describe("useMenuBridge Ctrl+B / Ctrl+H (QA r3)", () => {
  it("Ctrl+B inside the editor leaves Bold alone (no Bible popup)", () => {
    const openModal = vi.fn();
    useBibleStore.setState({ openModal } as never);
    useProjectStore.setState({ activeProjectId: "p1" } as never);
    const { unmount } = renderHook(() => useMenuBridge());
    const ed = document.createElement("div"); ed.setAttribute("contenteditable", "true"); document.body.appendChild(ed);
    const e = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "b", ctrlKey: true });
    act(() => { ed.dispatchEvent(e); });
    expect(openModal).not.toHaveBeenCalled();
    expect(e.defaultPrevented).toBe(false);
    const e2 = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "B", ctrlKey: true, shiftKey: true });
    act(() => { ed.dispatchEvent(e2); });
    expect(openModal).toHaveBeenCalledTimes(1);
    press({ key: "b", ctrlKey: true });
    expect(openModal).toHaveBeenCalledTimes(2);
    ed.remove(); unmount();
  });

  it("Ctrl+H opens Find & Replace when a project is open", () => {
    const openFind = vi.fn();
    useFindReplaceStore.setState({ openModal: openFind } as never);
    useProjectStore.setState({ activeProjectId: "p1" } as never);
    const { unmount } = renderHook(() => useMenuBridge());
    const e = press({ key: "h", code: "KeyH", ctrlKey: true });
    expect(openFind).toHaveBeenCalledTimes(1);
    expect(e.defaultPrevented).toBe(true);
    unmount();
  });
});
