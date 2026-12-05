/** @vitest-environment happy-dom */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(join(here, "tutorial.css"), "utf8");
const modal = readFileSync(join(here, "FirstRunTutorialModal.tsx"), "utf8");
const art = readFileSync(join(here, "tutorialArt.tsx"), "utf8");
const slides = readFileSync(join(here, "tutorialSlides.tsx"), "utf8");

describe("tutorial visual contract", () => {
  it("paints with theme tokens and does not ship a light-only panel", () => {
    expect(css).toContain("var(--dc-panel-solid)");
    expect(css).toContain("var(--dc-ink)");
    expect(css).toContain("var(--dc-accent)");
    expect(css).toContain("var(--dc-accent-text)");
    expect(css).toContain("var(--dc-tool-bar)");
    expect(css).toContain("var(--dc-on-accent)");
    expect(css).not.toMatch(/background(?:-color)?:\s*#fff\b/i);
    expect(css).not.toMatch(/color:\s*#(?:fff|ffffff|2a2118|f7f1e8)\b/i);
  });

  it("stops illustrative motion under reduced motion, including the finale", () => {
    expect(css).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)/);
    const reduced = css.slice(css.indexOf("prefers-reduced-motion"));
    expect(reduced).toMatch(/\.dc-tutorial-anim[\s\S]*animation:\s*none\s*!important/);
    expect(reduced).toMatch(/\.dc-tutorial-confetti\s*\{[^}]*display:\s*none\s*!important/);
    expect(css).toContain("var(--dc-motion-base");
    expect(css).toContain("var(--dc-motion-enter");
    expect(css).toContain("var(--dc-ease-enter");
  });

  it("reuses the shared slide swap and exposes screen-reader progress", () => {
    expect(modal).toContain("useKeyedDirection");
    expect(modal).toContain("SwapFade");
    expect(modal).toContain('role="progressbar"');
    expect(modal).toContain('role="status"');
    expect(modal).toContain('role="tablist"');
    expect(modal).toContain('role="tabpanel"');
  });

  it("draws every slide from in-house svg, with no remote image", () => {
    for (const id of [
      "dedication",
      "welcome",
      "library",
      "desk",
      "selection-hero",
      "bible-continuity",
      "ready",
    ]) {
      expect(art).toContain(`id="${id}"`);
    }
    expect(art).toContain("<svg");
    expect(art).not.toMatch(/<img\b|https?:\/\//);
    expect(slides).toContain('data-celebrate="ready"');
  });
});
