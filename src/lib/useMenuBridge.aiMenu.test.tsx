/** @vitest-environment happy-dom */
/**
 * Regression (tester, Nov 15): the top-bar "AI" menu held one disabled line,
 * so clicking it did nothing. Its items must be enabled and must open
 * Settings → AI & Models (and run the model test).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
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
import { useAiSetupFocusStore } from "@/stores/aiSetupFocusStore";
import { useSettingsStore } from "@/stores/settingsStore";

beforeEach(() => {
  (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
  for (const k of Object.keys(menuHandlers)) delete menuHandlers[k];
  useProjectStore.setState({ loadProjects: vi.fn(async () => undefined) } as never);
  useOllamaStatusStore.setState({ refresh: vi.fn(async () => undefined) } as never);
  useCloudKeyStatusStore.setState({ refresh: vi.fn(async () => undefined) } as never);
  useSettingsStore.setState({ open: false, tab: "appearance" });
  useAiSetupFocusStore.getState().clear();
});
afterEach(() => {
  cleanup();
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__;
});

describe("AI menu", () => {
  it("Set Up Local AI opens Settings → AI & Models at the setup hub", async () => {
    const { unmount } = renderHook(() => useMenuBridge());
    await vi.waitFor(() => expect(menuHandlers["menu://ai-setup"]).toBeTypeOf("function"));
    act(() => menuHandlers["menu://ai-setup"]!());
    expect(useSettingsStore.getState().open).toBe(true);
    expect(useSettingsStore.getState().tab).toBe("ai");
    expect(useAiSetupFocusStore.getState().request?.kind).toBe("setup");
    unmount();
  });

  it("Test Local AI Model opens the hub and asks it to run the test", async () => {
    const { unmount } = renderHook(() => useMenuBridge());
    await vi.waitFor(() => expect(menuHandlers["menu://ai-test"]).toBeTypeOf("function"));
    act(() => menuHandlers["menu://ai-test"]!());
    expect(useSettingsStore.getState().tab).toBe("ai");
    expect(useAiSetupFocusStore.getState().request?.kind).toBe("test");
    unmount();
  });

  it("AI & Models Settings opens the AI tab", async () => {
    const { unmount } = renderHook(() => useMenuBridge());
    await vi.waitFor(() => expect(menuHandlers["menu://ai-settings"]).toBeTypeOf("function"));
    act(() => menuHandlers["menu://ai-settings"]!());
    expect(useSettingsStore.getState().open).toBe(true);
    expect(useSettingsStore.getState().tab).toBe("ai");
    unmount();
  });

  it("the native AI menu has enabled items, each wired to an event the app listens for", async () => {
    const rs = readFileSync(resolve(__dirname, "../../src-tauri/src/lib.rs"), "utf8");
    const block = rs.slice(rs.indexOf("let ai_setup"), rs.indexOf("let ai_menu"));
    expect(block).not.toMatch(/enabled\(false\)/);
    const { unmount } = renderHook(() => useMenuBridge());
    await vi.waitFor(() => expect(menuHandlers["menu://ai-settings"]).toBeTypeOf("function"));
    for (const [id, ev] of [
      ["ai_setup", "menu://ai-setup"],
      ["ai_test", "menu://ai-test"],
      ["ai_settings", "menu://ai-settings"],
    ] as const) {
      expect(block).toContain(`"${id}"`);
      expect(rs).toMatch(new RegExp(`"${id}" => \\{\\s*let _ = app\\.emit\\("${ev}"`));
      expect(menuHandlers[ev]).toBeTypeOf("function");
    }
    unmount();
  });

  // GTK treats a single "&" as a keyboard-shortcut marker and hides it
  // ("AI & Models" showed as "AI  Models"). "&&" shows one "&".
  it("menu labels never contain a lone & (GTK eats it)", () => {
    const rs = readFileSync(resolve(__dirname, "../../src-tauri/src/lib.rs"), "utf8");
    const labels = [...rs.matchAll(/MenuItemBuilder::with_id\(\s*"[^"]+",\s*"([^"]*)"/g)].map((m) => m[1]!);
    expect(labels).toContain("AI && Models Settings…");
    for (const l of labels) expect(l.replace(/&&/g, "")).not.toContain("&");
  });

  // Inside the AppImage, a child process inherits the bundled library path
  // and can die at start (seen in the Xvfb smoke test, PRs #151 and #152).
  // LM Studio's CLI must go through host_command, which restores linker vars
  // and drops every APPDIR-rooted path.
  it("Start LM Studio server runs lms with the host library path", () => {
    const rs = readFileSync(resolve(__dirname, "../../src-tauri/src/commands/lmstudio.rs"), "utf8");
    const host = readFileSync(resolve(__dirname, "../../src-tauri/src/host_command.rs"), "utf8");
    expect(rs).toContain("crate::host_command::host_command(&cli)");
    expect(rs).toContain("crate::host_command::host_command(&app)");
    expect(rs).not.toMatch(/Command::new\(/);
    expect(host).toMatch(/fn host_command[\s\S]*host_env_overrides/);
    expect(host).toContain("PYTHONHOME");
  });
});

