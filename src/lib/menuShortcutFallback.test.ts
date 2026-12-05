/**
 * Live AppImage (6648a8a, Linux): Ctrl+Q with the editor focused did nothing.
 * The native menu accelerators (GTK accel group) never see keys WebKitGTK
 * delivers to the focused page, so on Linux/Windows the webview must handle
 * the File-menu shortcuts itself and run the same paths as the menu items.
 */
import { describe, expect, it, vi } from "vitest";
import {
  createMenuActionDispatcher,
  createQuitRequester,
  matchFindShortcut,
  matchMenuShortcut,
} from "@/lib/menuShortcutFallback";

const LINUX = "Linux x86_64";
const MAC = "MacIntel";

function key(
  k: string,
  mods: Partial<{ ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean; repeat: boolean }> = {},
  code?: string,
) {
  return {
    key: k,
    code: code ?? (k.length === 1 ? `Key${k.toUpperCase()}` : k),
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    altKey: false,
    repeat: false,
    ...mods,
  };
}

describe("matchMenuShortcut", () => {
  it("maps Ctrl+Q / Ctrl+N / Ctrl+Shift+H on Linux", () => {
    expect(matchMenuShortcut(key("q", { ctrlKey: true }), LINUX)).toBe("quit");
    expect(matchMenuShortcut(key("Q", { ctrlKey: true, shiftKey: false }), LINUX)).toBe("quit");
    expect(matchMenuShortcut(key("n", { ctrlKey: true }), LINUX)).toBe("new-project");
    expect(matchMenuShortcut(key("H", { ctrlKey: true, shiftKey: true }), LINUX)).toBe("open-home");
  });

  it("uses the physical key when the layout isn't Latin", () => {
    expect(matchMenuShortcut(key("й", { ctrlKey: true }, "KeyQ"), LINUX)).toBe("quit");
  });

  it("ignores other modifiers, plain keys, and auto-repeat", () => {
    expect(matchMenuShortcut(key("q"), LINUX)).toBeNull();
    expect(matchMenuShortcut(key("q", { ctrlKey: true, shiftKey: true }), LINUX)).toBeNull();
    expect(matchMenuShortcut(key("q", { ctrlKey: true, altKey: true }), LINUX)).toBeNull();
    expect(matchMenuShortcut(key("h", { ctrlKey: true }), LINUX)).toBeNull();
    expect(matchMenuShortcut(key("n", { ctrlKey: true, shiftKey: true }), LINUX)).toBe(
      "new-chapter",
    );
    expect(matchMenuShortcut(key("q", { ctrlKey: true, repeat: true }), LINUX)).toBeNull();
  });

  it("maps Ctrl+F to Find and Ctrl+H to Replace, and leaves Shift/Alt alone", () => {
    expect(matchFindShortcut(key("f", { ctrlKey: true }))).toBe("find");
    expect(matchFindShortcut(key("h", { ctrlKey: true }))).toBe("replace");
    expect(matchFindShortcut(key("f", { metaKey: true }))).toBe("find");
    expect(matchFindShortcut(key("f", { ctrlKey: true, shiftKey: true }))).toBeNull();
    expect(matchFindShortcut(key("h", { ctrlKey: true, altKey: true }))).toBeNull();
    expect(matchFindShortcut(key("f", { ctrlKey: true, repeat: true }))).toBeNull();
  });

  it("does nothing on macOS (the native Cmd menu owns these)", () => {
    expect(matchMenuShortcut(key("q", { metaKey: true }), MAC)).toBeNull();
    expect(matchMenuShortcut(key("q", { ctrlKey: true }), MAC)).toBeNull();
  });
});

describe("createMenuActionDispatcher", () => {
  it("runs a handler once even if the native accelerator and the key fallback both fire", () => {
    let t = 1000;
    const onNew = vi.fn();
    const dispatch = createMenuActionDispatcher({ "new-project": onNew }, { now: () => t });
    expect(dispatch("new-project")).toBe(true);
    t += 50;
    expect(dispatch("new-project")).toBe(false);
    expect(onNew).toHaveBeenCalledTimes(1);
    t += 1000;
    expect(dispatch("new-project")).toBe(true);
    expect(onNew).toHaveBeenCalledTimes(2);
  });
});

describe("createQuitRequester", () => {
  it("closes the window (so the close-flush runs) and ignores presses while closing", async () => {
    let finish!: () => void;
    const close = vi.fn(
      () => new Promise<void>((r) => {
        finish = r;
      }),
    );
    const quit = createQuitRequester(close, { cooldownMs: 0 });
    const first = quit();
    const second = quit();
    expect(close).toHaveBeenCalledTimes(1);
    expect(await second).toBe(false);
    finish();
    expect(await first).toBe(true);
    // A close the flush cancelled (save failed) can be retried: pressing
    // again is how the user confirms "quit anyway".
    const third = quit();
    finish();
    expect(await third).toBe(true);
    expect(close).toHaveBeenCalledTimes(2);
  });

  it("a failing close doesn't wedge the guard", async () => {
    const close = vi.fn(async () => {
      throw new Error("no window");
    });
    const quit = createQuitRequester(close, { cooldownMs: 0 });
    expect(await quit()).toBe(false);
    expect(await quit()).toBe(false);
    expect(close).toHaveBeenCalledTimes(2);
  });
});
