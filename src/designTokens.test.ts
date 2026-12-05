import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.tsx$/.test(name) && !/\.test\./.test(name)) out.push(p);
  }
  return out;
}

const TSX = walk("src");
const css = read("src/index.css");
const themes = read("src/styles/themes.css");

/** Design #3: one set of compact-control sizes, type scale and icon stroke. */
describe("design tokens (design #3)", () => {
  it("declares the control, type and stroke tokens", () => {
    for (const t of [
      "--dc-control-min",
      "--dc-control-sm",
      "--dc-control-md",
      "--dc-radius-sm",
      "--dc-radius-md",
      "--dc-radius-lg",
      "--dc-text-xs",
      "--dc-text-sm",
      "--dc-icon-stroke",
      "--dc-switch-w",
      "--dc-switch-h",
    ]) {
      expect(themes).toContain(`${t}:`);
    }
  });

  it("control sizes keep the WCAG 2.5.8 floor of 24px", () => {
    const rem = (name: string) =>
      Number(new RegExp(`${name}:\\s*([0-9.]+)rem`).exec(themes)![1]) * 16;
    expect(rem("--dc-control-min")).toBeGreaterThanOrEqual(24);
    expect(rem("--dc-control-sm")).toBeGreaterThanOrEqual(24);
    expect(rem("--dc-control-md")).toBeGreaterThanOrEqual(rem("--dc-control-sm"));
    expect(rem("--dc-switch-h")).toBeGreaterThanOrEqual(24);
    expect(rem("--dc-text-xs")).toBeGreaterThanOrEqual(12);
  });

  it("icon buttons, chrome buttons and switches read from the tokens", () => {
    expect(/\.dc-icon-btn\s*\{[^}]*var\(--dc-control-md/.test(css)).toBe(true);
    expect(/\.dc-icon-btn-sm\s*\{[^}]*var\(--dc-control-sm/.test(css)).toBe(true);
    expect(/\.dc-chrome-btn\s*\{[^}]*var\(--dc-control-min/.test(css)).toBe(true);
    expect(/\.dc-switch\s*\{[^}]*var\(--dc-switch-w/.test(css)).toBe(true);
  });

  it("applies one stroke width to every lucide icon", () => {
    expect(/svg\.lucide\s*\{[^}]*stroke-width:\s*var\(--dc-icon-stroke/.test(css)).toBe(true);
  });

  it("no source file ships text below 12px (text-[9px]/[10px]/[11px])", () => {
    const offenders = TSX.filter((f) => /text-\[(?:[0-9]|10|11)(?:\.\d+)?px\]/.test(read(f)));
    expect(offenders).toEqual([]);
  });

  it("no <button> uses ad-hoc p-0.5 / p-1 / p-1.5 / p-[5px] padding for its hit area", () => {
    const bad: string[] = [];
    for (const f of TSX) {
      const s = read(f);
      for (const m of s.matchAll(/<button\b([\s\S]*?)>/g)) {
        if (/(?<![\w-])p-(?:0\.5|1|1\.5|\[5px\])(?![\w.[-])/.test(m[1])) {
          const line = s.slice(0, m.index).split("\n").length;
          bad.push(`${f}:${line}`);
        }
      }
    }
    expect(bad).toEqual([]);
  });

  it("switches are not hand-sized", () => {
    for (const f of TSX) {
      const s = read(f);
      if (!/role="switch"/.test(s)) continue;
      expect(s, f).toMatch(/dc-switch/);
      expect(s, f).not.toMatch(/relative h-[56] w-(?:9|11)/);
    }
  });

  it("Canvas card icon buttons have accessible names", () => {
    const s = read("src/components/canvas/CanvasBoard.tsx");
    expect(s).toContain('aria-label="Edit card"');
    expect(s).toContain('aria-label="Move card to Recycling Bin"');
  });
});
