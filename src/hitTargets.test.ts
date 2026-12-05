import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");

/** Regression: GUI round 2026-09-30 found 20–22px controls (WCAG 2.5.8 wants ≥24px). */
describe("compact control hit targets", () => {
  it(".dc-chrome-btn is at least 24px", () => {
    const css = read("src/index.css");
    const rule = /\.dc-chrome-btn\s*\{[^}]*\}/.exec(css)![0];
    expect(rule).toMatch(/min-height:\s*var\(--dc-control-min,\s*1\.5rem\)/);
    expect(rule).toMatch(/min-width:\s*var\(--dc-control-min,\s*1\.5rem\)/);
  });

  it("Story Bible switches use the shared 24px .dc-switch", () => {
    expect(read("src/components/sidebar-left/LeftSidebar.tsx")).toMatch(/dc-switch/);
    expect(read("src/components/bible/BibleModal.tsx")).toMatch(/dc-switch/);
  });

  it("History All/Keepers chips use py-1", () => {
    const s = read("src/components/sidebar-right/RightSidebar.tsx");
    expect(s).not.toMatch(/rounded-full px-2\.5 py-0\.5 font-medium/);
  });
});

describe("sidebar chapter titles", () => {
  it("wrap to two lines instead of a one-line ellipsis", () => {
    const s = read("src/components/sidebar-left/LeftSidebar.tsx");
    expect(s).toMatch(/min-w-0 line-clamp-2 break-words/);
    expect(s).not.toMatch(/"min-w-0 truncate",\s*\n\s*doc\.excludeFromAi/);
  });
});

describe("Home import formats helper", () => {
  it("sits in a 12px (text-xs) caption, not 11px", () => {
    const s = read("src/components/homepage/Homepage.tsx");
    const m = /<p className="([^"]+)">\s*\{filtered\.length\} project/.exec(s)!;
    expect(m[1]).toContain("text-xs");
    expect(m[1]).not.toContain("text-[11px]");
    expect(s).toContain('id="dc-import-formats"');
  });
});
