import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * App-wide theme cascade (fix/app-wide-dark-theme).
 * index.css loads after themes.css; its shadcn tokens must be zero-specificity
 * defaults so every [data-theme] declaration wins regardless of order.
 */
const stylesDir = dirname(fileURLToPath(import.meta.url));
const srcDir = join(stylesDir, "..");
const themes = readFileSync(join(stylesDir, "themes.css"), "utf8");
const index = readFileSync(join(srcDir, "index.css"), "utf8");

const DARK = ["midnight-ink", "charcoal-plum", "forest-night", "ocean-deep", "espresso"];
const LIGHT = [
  "blossom",
  "mint-breeze",
  "peach-cream",
  "sky-lilac",
  "butter-rose",
  "seafoam",
  "lavender-fog",
  "apricot-dawn",
];
const SHADCN = [
  "--primary",
  "--primary-foreground",
  "--accent",
  "--accent-foreground",
  "--secondary",
  "--secondary-foreground",
  "--muted",
  "--muted-foreground",
  "--card",
  "--card-foreground",
  "--popover",
  "--popover-foreground",
  "--border",
  "--input",
  "--ring",
];

/** Body of the first rule whose selector list contains `selector` (exact). */
function rulesContaining(css: string, selector: string): string[] {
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

function hex(block: string, name: string): string | null {
  return block.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})\\b`))?.[1] ?? null;
}

function lum(h: string): number {
  const n = parseInt(h.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}
const ratio = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

describe("theme cascade: index.css defaults never beat a theme", () => {
  it("declares the shadcn light palette only under zero-specificity :where(:root)", () => {
    expect(index).toMatch(/:where\(:root\)\s*\{[^}]*--background:[^}]*--foreground:/);
    // No plain `:root {` (or `html {`) block may declare theme tokens in index.css.
    for (const sel of [":root", "html", "body"]) {
      for (const body of rulesContaining(index, sel)) {
        expect(body, `${sel} in index.css`).not.toMatch(/--(background|foreground|primary|accent|secondary|muted|card|popover|border|input|ring)\s*:/);
      }
    }
  });

  it("every theme defines its own --background/--foreground", () => {
    for (const t of [...LIGHT, ...DARK]) {
      const bodies = rulesContaining(themes, `[data-theme="${t}"]`).join("\n");
      expect(bodies, t).toMatch(/--background:/);
      expect(bodies, t).toMatch(/--foreground:/);
    }
  });

  it("maps every shadcn surface token for each dark theme", () => {
    for (const t of DARK) {
      const bodies = rulesContaining(themes, `[data-theme="${t}"]`).join("\n");
      for (const token of SHADCN) {
        expect(bodies, `${t} ${token}`).toMatch(new RegExp(`${token}:\\s*var\\(--dc-`));
      }
    }
  });

  it("does not remap the shadcn palette for pastel themes (they keep the shipped look)", () => {
    for (const t of LIGHT.filter((x) => x !== "blossom")) {
      const bodies = rulesContaining(themes, `[data-theme="${t}"]`).join("\n");
      for (const token of SHADCN) {
        expect(bodies, `${t} ${token}`).not.toMatch(new RegExp(`(^|[\\s;])${token}:`));
      }
    }
  });

  it("drops the PR40 dialog-scoped workaround (.dc-theme-scope)", () => {
    expect(themes).not.toMatch(/\.dc-theme-scope/);
  });

  it("gives every theme readable placeholders and dark themes React Flow chrome", () => {
    // One rule for all 13 themes (light ones need it too: preflight's 50% currentColor is ~2.7:1).
    expect(themes).toMatch(/\[data-theme\]\s*::placeholder\s*\{\s*color:\s*var\(--dc-placeholder\)/);
    for (const t of DARK) {
      expect(themes).toContain(`[data-theme="${t}"] .react-flow`);
    }
    expect(themes).toMatch(/--xy-controls-button-background-color-default:\s*var\(--dc-panel-solid\)/);
    expect(themes).toMatch(/--xy-controls-button-color-default:\s*var\(--dc-ink\)/);
  });
});

describe("semantic chrome tokens", () => {
  const dark = rulesContaining(themes, '[data-theme="espresso"]').join("\n");

  it("dark text tokens clear 4.5:1 on every dark panel", () => {
    for (const t of DARK) {
      const panel = hex(rulesContaining(themes, `[data-theme="${t}"]`).join("\n"), "--dc-panel-solid")!;
      for (const token of ["--dc-caution-text", "--dc-info-text", "--dc-rec-fg", "--dc-rec-soft-fg", "--dc-edit-chip-fg"]) {
        const fg = hex(dark, token);
        expect(fg, token).toBeTruthy();
        expect(ratio(fg!, panel), `${t} ${token}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("struck diff words are not opacity-dimmed below contrast", () => {
    const del = index.match(/\.dc-diff-del\s*\{([^}]*)\}/)?.[1] ?? "";
    expect(del).toMatch(/color:\s*var\(--dc-ink-muted/);
    expect(del).not.toMatch(/opacity:/);
  });
});

/** A token as a theme resolves it: its own rules, else the :root defaults. */
function themeHex(t: string, name: string): string | null {
  return (
    hex(rulesContaining(themes, `[data-theme="${t}"]`).join("\n"), name) ??
    hex(rulesContaining(themes, ":root").join("\n"), name)
  );
}

describe("inline rewrite Preview (purple) is readable in every theme", () => {
  const ALL = [...LIGHT, ...DARK];

  it("covers all 13 themes", () => {
    expect(ALL).toHaveLength(13);
  });

  it.each(ALL)("%s: solid purple text on a solid purple fill, >= 4.5:1", (t) => {
    const fg = themeHex(t, "--dc-rewrite-fg");
    const bg = themeHex(t, "--dc-rewrite-bg");
    expect(fg, "--dc-rewrite-fg").toBeTruthy();
    expect(bg, "--dc-rewrite-bg").toBeTruthy();
    expect(ratio(fg!, bg!)).toBeGreaterThanOrEqual(4.5);
  });

  it.each(ALL)("%s: the Preview stands out from the page (fill + 3:1 underline)", (t) => {
    const paper = themeHex(t, "--dc-panel-solid")!;
    expect(paper).toBeTruthy();
    expect(ratio(themeHex(t, "--dc-rewrite-bg")!, paper)).toBeGreaterThanOrEqual(1.2);
    const edge = themeHex(t, "--dc-rewrite-edge");
    expect(edge, "--dc-rewrite-edge").toBeTruthy();
    expect(ratio(edge!, paper)).toBeGreaterThanOrEqual(3);
  });

  it("the widget uses the tokens and the hidden original takes no space", () => {
    const rule = index.match(/\.dc-rewrite-preview\s*\{([^}]*)\}/)?.[1] ?? "";
    expect(rule).toMatch(/color:\s*var\(--dc-rewrite-fg/);
    expect(rule).toMatch(/background:\s*var\(--dc-rewrite-bg/);
    expect(rule).toMatch(/--dc-rewrite-edge/);
    expect(rule).toMatch(/box-decoration-break:\s*clone/);
    expect(index).toMatch(
      /\.dc-rewrite-preview-source,\s*\.dc-rewrite-preview-source-block\s*\{[^}]*display:\s*none/,
    );
  });

  it("a multi-paragraph Preview joins its first and last paragraph on one line, keeping the paragraph gap", () => {
    const join = index.match(/\.dc-prose \.dc-rewrite-preview-join\s*\{([^}]*)\}/)?.[1] ?? "";
    expect(join).toMatch(/display:\s*inline/);
    expect(join).toMatch(/margin:\s*0/);
    const end = index.match(/\.dc-prose \.dc-rewrite-preview-join-end::after\s*\{([^}]*)\}/)?.[1] ?? "";
    expect(end).toMatch(/content:\s*""/);
    expect(end).toMatch(/display:\s*block/);
    expect(end).toMatch(/margin-bottom:\s*0\.85em/);
  });

  it("with Indent paragraphs on, the joined line keeps its first-line indent (inline paragraphs ignore text-indent)", () => {
    const rule = themes.match(
      /html\.dc-indent-paragraphs \.dc-prose \.dc-rewrite-preview-join:not\(\.dc-rewrite-preview-join-end\):not\(:first-child\)::before\s*\{([^}]*)\}/,
    )?.[1] ?? "";
    expect(rule).toMatch(/content:\s*""/);
    expect(rule).toMatch(/display:\s*inline-block/);
    expect(rule).toMatch(/width:\s*1\.5em/);
  });
});

function walkTsx(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walkTsx(path, out);
    else if (path.endsWith(".tsx") && !path.endsWith(".test.tsx")) out.push(path);
  }
  return out;
}

describe("components use theme tokens, not fixed light/dark palette colours", () => {
  // Neutral greys, black/white fills and `dark:` (OS media query, not data-theme)
  // break in one theme family. Theme-blind overlays (ImageLightbox) are exempt.
  const BANNED =
    /\b(?:bg|text|ring|border)-(?:slate|gray|zinc|stone|neutral)-\d{2,3}\b|\bbg-(?:white|black)(?:\/[\d.[\]]+)?\b|\btext-black\b|\bborder-black\/|\bdark:[a-z]|\btext-(?:amber|sky|violet|rose)-(?:7|8|9)\d\d\b|\bbg-(?:violet|rose|sky|amber)-(?:50|100|200)\b/;

  it("has no banned fixed-palette classes outside ImageLightbox", () => {
    const offenders: string[] = [];
    for (const file of walkTsx(srcDir)) {
      const rel = relative(srcDir, file);
      if (rel.includes("ImageLightbox")) continue;
      readFileSync(file, "utf8")
        .split("\n")
        .forEach((line, i) => {
          if (BANNED.test(line)) offenders.push(`${rel}:${i + 1}: ${line.trim()}`);
        });
    }
    expect(offenders, offenders.join("\n")).toEqual([]);
  });
});
