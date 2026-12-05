/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it } from "vitest";
import { typewriterDelta } from "@/components/editor/TypewriterScroll";
import { installTypingFade } from "./typingFade";
import { toggleTypewriter } from "./typewriterToggle";
import { useSettingsStore } from "@/stores/settingsStore";

describe("typewriter + focus fade", () => {
  let off: (() => void) | null = null;
  afterEach(() => off?.());

  it("centres the caret only when it drifts", () => {
    expect(typewriterDelta(510, 0, 1000)).toBe(0);
    expect(typewriterDelta(800, 0, 1000)).toBe(300);
    expect(typewriterDelta(100, 0, 1000)).toBe(-400);
  });

  it("fades chrome while typing in the manuscript in focus mode only; mouse move brings it back", () => {
    let focus = false;
    off = installTypingFade(() => focus);
    const pm = document.createElement("div");
    pm.className = "ProseMirror";
    document.body.appendChild(pm);
    pm.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }));
    expect(document.documentElement.dataset.dcTyping).toBeUndefined();
    focus = true;
    pm.dispatchEvent(new KeyboardEvent("keydown", { key: "a", bubbles: true }));
    expect(document.documentElement.dataset.dcTyping).toBe("1");
    window.dispatchEvent(new MouseEvent("mousemove"));
    expect(document.documentElement.dataset.dcTyping).toBeUndefined();
  });

  it("toggle persists the setting", () => {
    useSettingsStore.setState({ typewriterMode: false });
    toggleTypewriter();
    expect(useSettingsStore.getState().typewriterMode).toBe(true);
    toggleTypewriter();
    expect(useSettingsStore.getState().typewriterMode).toBe(false);
  });
});
