import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const stylesDir = dirname(fileURLToPath(import.meta.url));
const srcDir = join(stylesDir, "..");

const css = readFileSync(join(stylesDir, "themes.css"), "utf8");

function walkTsx(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walkTsx(path, out);
    else if (path.endsWith(".tsx")) out.push(path);
  }
  return out;
}

/** Same className string contains both ink fill and hardcoded white text. */
const INK_BG = /bg-\[var\(--dc-ink\)\]/;
const TEXT_WHITE = /\btext-white(?:\/\d+)?\b/;

const DARK_THEMES = [
  "midnight-ink",
  "charcoal-plum",
  "forest-night",
  "ocean-deep",
  "espresso",
] as const;

describe("theme tokens (P0/P1)", () => {
  it("defines --dc-muted as an alias of muted ink", () => {
    expect(css).toMatch(/--dc-muted:\s*var\(--dc-ink-muted\)/);
  });

  it("splits accent into fill, text, and on-accent", () => {
    expect(css).toMatch(/--dc-accent-text:/);
    expect(css).toMatch(/--dc-on-accent:/);
  });

  it("maps shadcn --primary and --ring from dc tokens", () => {
    expect(css).toMatch(/--primary:\s*var\(--dc-accent\)/);
    expect(css).toMatch(/--ring:\s*var\(--dc-accent\)/);
    expect(css).toMatch(/--primary-foreground:\s*var\(--dc-on-accent\)/);
  });

  it("defines overlay z-index and hover-fill tokens", () => {
    expect(css).toMatch(/--dc-z-overlay:/);
    expect(css).toMatch(/--dc-z-toast:/);
    expect(css).toMatch(/--dc-z-confirm:/);
    expect(css).toMatch(/--dc-hover-fill:/);
    expect(css).toMatch(/--dc-scrim:/);
  });

  it("raises dark-theme --dc-ink-muted alpha for readable muted text", () => {
    for (const theme of DARK_THEMES) {
      const block = css.match(
        new RegExp(
          `\\[data-theme="${theme}"\\]\\s*\\{([\\s\\S]*?)\\n\\}`,
        ),
      );
      expect(block, theme).toBeTruthy();
      const muted = block![1].match(
        /--dc-ink-muted:\s*rgba\([^)]+,\s*(0\.\d+)\s*\)/,
      );
      expect(muted, `${theme} --dc-ink-muted`).toBeTruthy();
      const alpha = Number(muted![1]);
      expect(alpha, `${theme} muted alpha`).toBeGreaterThanOrEqual(0.75);
    }
  });

  it("raises shared dark --dc-placeholder mix for readable placeholders", () => {
    // Shared dark block lists all five themes then sets --dc-placeholder.
    const match = css.match(
      /\[data-theme="espresso"\]\s*\{\s*[\s\S]*?--dc-placeholder:\s*color-mix\(in oklab,\s*var\(--dc-ink\)\s+(\d+)%/,
    );
    expect(match).toBeTruthy();
    const pct = Number(match![1]);
    expect(pct).toBeGreaterThanOrEqual(55);
  });

  it("light --dc-placeholder mix clears 4.5:1 and styles every placeholder", () => {
    // :root / blossom block defines the light default inherited by all pastel themes.
    const match = css.match(
      /:root,\s*\[data-theme="blossom"\]\s*\{[\s\S]*?--dc-placeholder:\s*color-mix\(in oklab,\s*var\(--dc-ink\)\s+(\d+)%/,
    );
    expect(match).toBeTruthy();
    // 70% is the floor for butter-rose ink (#4a3a2a) on white; 75% leaves margin on tinted fills.
    expect(Number(match![1])).toBeGreaterThanOrEqual(75);
    // Not only dark themes: Tailwind preflight's 50% currentColor is ~2.7:1 on light panels.
    expect(css).toMatch(/\[data-theme\]\s*::placeholder\s*\{\s*color:\s*var\(--dc-placeholder\)/);
  });
});

describe("theme contrast: ink fills use panel-solid text", () => {
  it("does not pair bg-[var(--dc-ink)] with text-white on the same className string", () => {
    const offenders: string[] = [];
    for (const file of walkTsx(srcDir)) {
      const text = readFileSync(file, "utf8");
      const rel = relative(srcDir, file);
      // Theme-blind overlays (e.g. ImageLightbox zinc chrome) may use text-white.
      if (rel.includes("ImageLightbox")) continue;

      text.split("\n").forEach((line, i) => {
        if (INK_BG.test(line) && TEXT_WHITE.test(line)) {
          offenders.push(`${rel}:${i + 1}: ${line.trim()}`);
        }
      });
    }
    expect(offenders, offenders.join("\n")).toEqual([]);
  });
});

/** Approx sRGB relative luminance (WCAG 2.x). */
function relativeLuminance(hex: string): number {
  const h = hex.replace(/^#/, "");
  const full =
    h.length === 3
      ? h
          .split("")
          .map((c) => c + c)
          .join("")
      : h;
  const n = parseInt(full, 16);
  const channels = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const a = relativeLuminance(fgHex);
  const b = relativeLuminance(bgHex);
  const hi = Math.max(a, b);
  const lo = Math.min(a, b);
  return (hi + 0.05) / (lo + 0.05);
}

function themeBlock(theme: string): string {
  const match = css.match(
    new RegExp(`\\[data-theme="${theme}"\\]\\s*\\{([\\s\\S]*?)\\n\\}`),
  );
  return match?.[1] ?? "";
}

function tokenHex(block: string, name: string): string | null {
  const m = block.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{3,8})`));
  return m?.[1] ?? null;
}

/** Themes that previously WARNed (<4.5) on primary button on-accent vs accent. */
const ON_ACCENT_WARN_THEMES = [
  "peach-cream",
  "butter-rose",
  "seafoam",
  "apricot-dawn",
  "ocean-deep",
] as const;

const ALL_NAMED_THEMES = [
  "blossom",
  "mint-breeze",
  "peach-cream",
  "sky-lilac",
  "butter-rose",
  "seafoam",
  "lavender-fog",
  "apricot-dawn",
  ...DARK_THEMES,
] as const;

describe("theme contrast: on-accent vs accent (primary button)", () => {
  it("meets ≥4.5 WCAG body contrast for former WARN themes", () => {
    const ratios: Record<string, number> = {};
    for (const theme of ON_ACCENT_WARN_THEMES) {
      const block = themeBlock(theme);
      const accent = tokenHex(block, "--dc-accent");
      const onAccent = tokenHex(block, "--dc-on-accent");
      expect(accent, `${theme} --dc-accent`).toBeTruthy();
      expect(onAccent, `${theme} --dc-on-accent`).toBeTruthy();
      const ratio = contrastRatio(onAccent!, accent!);
      ratios[theme] = Number(ratio.toFixed(2));
      expect(ratio, `${theme} on-accent/accent=${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(
        4.5,
      );
    }
    // Documented expected floor after polish (not exact hex lock).
    expect(ratios["peach-cream"]!).toBeGreaterThanOrEqual(4.5);
    expect(ratios["butter-rose"]!).toBeGreaterThanOrEqual(4.5);
    expect(ratios["seafoam"]!).toBeGreaterThanOrEqual(4.5);
    expect(ratios["apricot-dawn"]!).toBeGreaterThanOrEqual(4.5);
    expect(ratios["ocean-deep"]!).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps every named theme primary button ≥3.0 (button floor)", () => {
    for (const theme of ALL_NAMED_THEMES) {
      // blossom shares :root, [data-theme="blossom"] { ... }
      const block = themeBlock(theme);
      const accent = tokenHex(block, "--dc-accent");
      const onAccent = tokenHex(block, "--dc-on-accent");
      expect(accent && onAccent, theme).toBeTruthy();
      expect(
        contrastRatio(onAccent!, accent!),
        `${theme} button floor`,
      ).toBeGreaterThanOrEqual(3);
    }
  });
});

const LIGHT_THEMES = [
  "blossom",
  "mint-breeze",
  "peach-cream",
  "sky-lilac",
  "butter-rose",
  "seafoam",
  "lavender-fog",
  "apricot-dawn",
] as const;

function hueDeg(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [
    number,
    number,
    number,
  ];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d === 0) return 0;
  const h =
    max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

/** Composite an `rgba(r, g, b, a)` ink over a solid hex fill. */
function compositeRgba(fg: string, bgHex: string): string {
  const m = fg.match(
    /rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(0?\.\d+|1(?:\.0+)?)\s*\)/,
  );
  if (!m) throw new Error(`not rgba: ${fg}`);
  const a = Number(m[4]);
  const src = [Number(m[1]), Number(m[2]), Number(m[3])];
  const n = parseInt(bgHex.slice(1), 16);
  const dst = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  const out = src.map((v, i) => Math.round(a * v + (1 - a) * dst[i]!));
  return `#${out.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

describe("light themes stay visually distinct and meet WCAG AA", () => {
  function resolved(theme: string, name: string): string {
    return (
      tokenHex(themeBlock(theme), name) ??
      tokenHex(themeBlock("blossom"), name) ??
      ""
    );
  }

  it("every pair of light themes has accent hues at least 20 degrees apart", () => {
    const hues = LIGHT_THEMES.map((t) => [t, hueDeg(resolved(t, "--dc-accent"))] as const);
    for (let i = 0; i < hues.length; i++) {
      for (let j = i + 1; j < hues.length; j++) {
        const d = Math.abs(hues[i]![1] - hues[j]![1]);
        expect(Math.min(d, 360 - d), `${hues[i]![0]} vs ${hues[j]![0]}`).toBeGreaterThanOrEqual(
          20,
        );
      }
    }
  });

  it("no two light themes share a page background or accent", () => {
    const bgs = LIGHT_THEMES.map((t) => resolved(t, "--background").toLowerCase());
    const accs = LIGHT_THEMES.map((t) => resolved(t, "--dc-accent").toLowerCase());
    expect(new Set(bgs).size).toBe(LIGHT_THEMES.length);
    expect(new Set(accs).size).toBe(LIGHT_THEMES.length);
  });

  it("ink, muted ink, and accent text clear 4.5:1 on page, panel, and toolbar", () => {
    for (const theme of LIGHT_THEMES) {
      const block = themeBlock(theme);
      const ink = resolved(theme, "--dc-ink");
      const muted = (block.match(/--dc-ink-muted:\s*(rgba\([^)]+\))/) ??
        themeBlock("blossom").match(/--dc-ink-muted:\s*(rgba\([^)]+\))/))?.[1];
      const accentText = resolved(theme, "--dc-accent-text");
      const surfaces = ["--background", "--dc-panel-solid", "--dc-tool-bar"].map((name) =>
        resolved(theme, name),
      );
      expect(muted, `${theme} muted`).toBeTruthy();
      for (const bg of surfaces) {
        expect(contrastRatio(ink, bg), `${theme} ink on ${bg}`).toBeGreaterThanOrEqual(4.5);
        expect(
          contrastRatio(accentText, bg),
          `${theme} accent-text on ${bg}`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          contrastRatio(compositeRgba(muted!, bg), bg),
          `${theme} muted on ${bg}`,
        ).toBeGreaterThanOrEqual(4.5);
      }
      expect(
        contrastRatio(resolved(theme, "--dc-on-accent"), resolved(theme, "--dc-accent")),
        `${theme} on-accent`,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("ErrorBoundary crash UI uses theme tokens (BREAKS_DARK)", () => {
  it("does not hardcode white pre background; uses panel-solid / border / ink", () => {
    const eb = readFileSync(
      join(srcDir, "components/shell/ErrorBoundary.tsx"),
      "utf8",
    );
    expect(eb).not.toMatch(/background:\s*"#fff"/);
    expect(eb).not.toMatch(/border:\s*"1px solid #e8e0ef"/);
    expect(eb).toMatch(/--dc-panel-solid/);
    expect(eb).toMatch(/--dc-border/);
    expect(eb).toMatch(/--dc-ink/);
  });
});
