/** @vitest-environment happy-dom */
/** Help → Welcome Tutorial… (native menu) replays the first-run tutorial. */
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

beforeEach(() => {
  (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
  for (const k of Object.keys(menuHandlers)) delete menuHandlers[k];
  useProjectStore.setState({ loadProjects: vi.fn(async () => undefined) } as never);
  useOllamaStatusStore.setState({ refresh: vi.fn(async () => undefined) } as never);
  useCloudKeyStatusStore.setState({ refresh: vi.fn(async () => undefined) } as never);
  useShellStore.setState({ tutorialOpen: false });
});
afterEach(() => {
  cleanup();
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
});

describe("useMenuBridge menu://tutorial", () => {
  it("opens the tutorial", async () => {
    const { unmount } = renderHook(() => useMenuBridge());
    await vi.waitFor(() => expect(menuHandlers["menu://tutorial"]).toBeTypeOf("function"));
    act(() => menuHandlers["menu://tutorial"]!());
    expect(useShellStore.getState().tutorialOpen).toBe(true);
    unmount();
  });
});
