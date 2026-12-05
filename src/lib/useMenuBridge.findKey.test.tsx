/** @vitest-environment happy-dom */
/** Ctrl/Cmd+F / Ctrl/Cmd+H open Find & Replace; Ctrl+Shift+N adds a chapter. */
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(async () => []) }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn(async () => () => undefined) }));
vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({ onCloseRequested: vi.fn(async () => () => undefined) }),
}));
vi.mock("@/lib/navigationHistory", () => ({
  navigateToHome: vi.fn(),
  openEditorWithHistory: vi.fn(),
}));

import { useMenuBridge } from "@/lib/useMenuBridge";
import { useCloudKeyStatusStore } from "@/stores/cloudKeyStatusStore";
import { useFindReplaceStore } from "@/stores/findReplaceStore";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { useProjectStore } from "@/stores/projectStore";
import { useShellStore } from "@/stores/shellStore";

const createDocument = vi.fn(async () => undefined);

beforeEach(() => {
  createDocument.mockClear();
  (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
  Object.defineProperty(navigator, "platform", { value: "Linux x86_64", configurable: true });
  useFindReplaceStore.setState({ open: false, query: "", focusField: "find", focusTick: 0 });
  useShellStore.setState({ view: "editor" } as never);
  useProjectStore.setState({
    activeProjectId: "p1",
    loadProjects: vi.fn(async () => undefined),
    createDocument,
  } as never);
  useOllamaStatusStore.setState({ refresh: vi.fn(async () => undefined) } as never);
  useCloudKeyStatusStore.setState({ refresh: vi.fn(async () => undefined) } as never);
});
afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
  window.getSelection()?.removeAllRanges();
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
});

function press(key: string, target: Element = document.body, init: KeyboardEventInit = {}) {
  const e = new KeyboardEvent("keydown", {
    key,
    code: key.length === 1 ? `Key${key.toUpperCase()}` : key,
    ctrlKey: true,
    bubbles: true,
    cancelable: true,
    ...init,
  });
  target.dispatchEvent(e);
  return e;
}

describe("Ctrl+F / Ctrl+H", () => {
  it("Ctrl+F opens Find & Replace focused on Find and claims the key", () => {
    const { unmount } = renderHook(() => useMenuBridge());
    const e = press("f");
    expect(useFindReplaceStore.getState().open).toBe(true);
    expect(useFindReplaceStore.getState().focusField).toBe("find");
    expect(e.defaultPrevented).toBe(true);
    unmount();
  });

  it("Ctrl+H opens it focused on Replace (and claims the key from GTK/browser)", () => {
    const { unmount } = renderHook(() => useMenuBridge());
    const e = press("h");
    expect(useFindReplaceStore.getState().open).toBe(true);
    expect(useFindReplaceStore.getState().focusField).toBe("replace");
    expect(e.defaultPrevented).toBe(true);
    unmount();
  });

  it("works from inside the draft and seeds Find with a short one-line selection", () => {
    const { unmount } = renderHook(() => useMenuBridge());
    const pm = document.createElement("div");
    pm.className = "ProseMirror";
    pm.setAttribute("contenteditable", "true");
    pm.textContent = "Mara climbed the pier";
    document.body.appendChild(pm);
    const range = document.createRange();
    range.selectNodeContents(pm.firstChild!);
    window.getSelection()!.addRange(range);
    press("f", pm);
    expect(useFindReplaceStore.getState().query).toBe("Mara climbed the pier");
    unmount();
  });

  it("when already open, re-focuses the field instead of resetting the dialog", () => {
    const { unmount } = renderHook(() => useMenuBridge());
    useFindReplaceStore.setState({ open: true, query: "keep me", focusTick: 5 });
    press("h");
    const s = useFindReplaceStore.getState();
    expect(s.query).toBe("keep me");
    expect(s.focusField).toBe("replace");
    expect(s.focusTick).toBe(6);
    unmount();
  });

  it("does nothing (and leaves the key alone) with no project open", () => {
    useProjectStore.setState({ activeProjectId: null } as never);
    const { unmount } = renderHook(() => useMenuBridge());
    const e = press("f");
    expect(useFindReplaceStore.getState().open).toBe(false);
    expect(e.defaultPrevented).toBe(false);
    unmount();
  });

  it("ignores Ctrl+F typed into an unrelated input and Shift/Alt combos", () => {
    const { unmount } = renderHook(() => useMenuBridge());
    const input = document.createElement("input");
    document.body.appendChild(input);
    press("f", input);
    expect(useFindReplaceStore.getState().open).toBe(false);
    press("f", document.body, { shiftKey: true });
    press("h", document.body, { altKey: true });
    expect(useFindReplaceStore.getState().open).toBe(false);
    unmount();
  });

  it("Ctrl+Shift+N creates a chapter only while a project is open in the editor", () => {
    const first = renderHook(() => useMenuBridge());
    const e = press("n", document.body, { shiftKey: true });
    expect(e.defaultPrevented).toBe(true);
    expect(createDocument).toHaveBeenCalledWith("Untitled", "document");
    first.unmount();
    createDocument.mockClear();
    useShellStore.setState({ view: "home" } as never);
    const second = renderHook(() => useMenuBridge());
    press("n", document.body, { shiftKey: true });
    expect(createDocument).not.toHaveBeenCalled();
    second.unmount();
  });
});
