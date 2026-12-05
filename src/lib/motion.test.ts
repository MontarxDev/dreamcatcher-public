/** @vitest-environment happy-dom */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MOTION, staggerDelayMs, swapDirection } from "@/lib/motion";

describe("motion tokens", () => {
  it("themes.css defines the duration and easing tokens", () => {
    const css = readFileSync("src/styles/themes.css", "utf8");
    expect(css).toContain("--dc-motion-base: 240ms");
    expect(css).toContain("--dc-motion-slow: 420ms");
    expect(css).toContain("--dc-motion-swap: 160ms");
    expect(css).toContain("--dc-motion-exit: 168ms");
    expect(css).toContain("--dc-ease-standard: cubic-bezier(0.4, 0, 0.2, 1)");
    expect(css).toContain("--dc-ease-enter: cubic-bezier(0.22, 1, 0.36, 1)");
    expect(css).toContain("--dc-ease-exit: cubic-bezier(0.4, 0, 1, 1)");
  });

  it("index.css animates overlays, sidebars and counters with those tokens", () => {
    const css = readFileSync("src/index.css", "utf8");
    expect(css).toContain("var(--dc-motion-base, 240ms)");
    expect(css).toContain("var(--dc-ease-enter, ease-out)");
    expect(css).not.toMatch(/animate-\[[^\]]*_[0-9.]+(ms|s)/);
    expect(css).toContain("prefers-reduced-motion");
  });

  it("staggers at most 8 items, 40ms apart", () => {
    expect(staggerDelayMs(0)).toBe(0);
    expect(staggerDelayMs(7)).toBe(7 * MOTION.stagger);
    expect(staggerDelayMs(8)).toBeNull();
  });

  it("swap direction follows tab order", () => {
    const order = ["history", "chat"];
    expect(swapDirection(order, "history", "chat")).toBe(1);
    expect(swapDirection(order, "chat", "history")).toBe(-1);
  });
});
