import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Live-pass r2 item 5: links in the manuscript editor had no visible styling
 * (Tailwind preflight resets `a` to inherit color + no underline). They now
 * use the theme's readable accent text token plus an underline (a non-color
 * cue, WCAG 1.4.1), so they show up in all 13 themes.
 */
const stylesDir = dirname(fileURLToPath(import.meta.url));
const themes = readFileSync(join(stylesDir, "themes.css"), "utf8");
const index = readFileSync(join(stylesDir, "..", "index.css"), "utf8");
const allCss = `${themes}\n${index}`;

const THEMES = [
  "blossom",
  "mint-breeze",
  "peach-cream",
  "sky-lilac",
  "butter-rose",
  "seafoam",
  "lavender-fog",
  "apricot-dawn",
  "midnight-ink",
  "charcoal-plum",
  "forest-night",
  "ocean-deep",
  "espresso",
];

function ruleBodies(css: string, selector: string): string[] {
  const out: string[] = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(css))) {
    const sels = m[1]!
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .split(",")
      .map((s) => s.trim());
    if (sels.includes(selector)) out.push(m[2]!);
  }
  return out;
}

function themeBlock(theme: string): string {
  const m = themes.match(new RegExp(`\\[data-theme="${theme}"\\]\\s*\\{([\\s\\S]*?)\\n\\}`));
  return m?.[1] ?? "";
}

function tokenHex(block: string, name: string): string | null {
  return block.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{3,8})\\b`))?.[1] ?? null;
}

function lum(hex: string): number {
  let h = hex.replace(/^#/, "");
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const n = parseInt(h.slice(0, 6), 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0]! + 0.7152 * ch[1]! + 0.0722 * ch[2]!;
}

function ratio(a: string, b: string): number {
  const x = lum(a);
  const y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

describe("editor link styling", () => {
  it("defines a theme-following --dc-link token", () => {
    const shared = ruleBodies(themes, "[data-theme]").join("\n");
    expect(shared).toMatch(/--dc-link:\s*var\(--dc-accent-text\)/);
  });

  it("styles links in the prose editor with the token and an underline", () => {
    const body = ruleBodies(allCss, ".dc-prose a").join("\n");
    expect(body).toMatch(/color:\s*var\(--dc-link/);
    expect(body).toMatch(/text-decoration(?:-line)?:\s*underline/);
  });

  it("keeps a visible hover/focus state", () => {
    const hover = ruleBodies(allCss, ".dc-prose a:hover").join("\n");
    expect(hover).toMatch(/text-decoration-thickness|color/);
  });

  it.each(THEMES)("%s: link color meets 4.5:1 on the editor panel and surface", (theme) => {
    const root = themeBlock("blossom");
    const block = themeBlock(theme);
    const link = tokenHex(block, "--dc-accent-text");
    expect(link, `${theme} --dc-accent-text`).toBeTruthy();
    const panel = tokenHex(block, "--dc-panel-solid") ?? tokenHex(root, "--dc-panel-solid")!;
    const surface = tokenHex(block, "--dc-surface") ?? tokenHex(root, "--dc-surface")!;
    expect(ratio(link!, panel), `${theme} link/panel`).toBeGreaterThanOrEqual(4.5);
    expect(ratio(link!, surface), `${theme} link/surface`).toBeGreaterThanOrEqual(4.5);
  });
});
