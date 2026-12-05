/** @vitest-environment happy-dom */
import { describe, expect, it } from "vitest";
import { useSettingsStore } from "@/stores/settingsStore";

describe("large-text mode (extras 5)", () => {
  it("is off by default and toggles a root class that scales the whole UI", () => {
    expect(useSettingsStore.getState().largeText).toBe(false);
    useSettingsStore.getState().setLargeText(true);
    expect(document.documentElement.classList.contains("dc-large-text")).toBe(true);
    useSettingsStore.getState().setLargeText(false);
    expect(document.documentElement.classList.contains("dc-large-text")).toBe(false);
  });

  it("the CSS scales the root size and thickens focus rings", async () => {
    const fs = await import("node:fs");
    const css = fs.readFileSync("src/index.css", "utf8");
    expect(css).toMatch(/html\.dc-large-text \{\s*font-size: 118\.75%/);
    expect(css).toMatch(/html\.dc-large-text :focus-visible \{\s*outline: 3px/);
  });
});
