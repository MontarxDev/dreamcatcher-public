import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(join(here, "fonts.css"), "utf8");
const themes = readFileSync(join(here, "..", "..", "styles", "themes.css"), "utf8");

describe("bundled fonts (audit F19)", () => {
  it("every @font-face file exists next to fonts.css and nothing points at a CDN", () => {
    const urls = [...css.matchAll(/url\("\.\/([^"]+)"\)/g)].map((m) => m[1]);
    expect(urls).toHaveLength(4);
    expect(urls.every((u) => u.includes("-latin-wght-") && !u.includes("latin-ext"))).toBe(true);
    for (const u of urls) expect(existsSync(join(here, u)), u).toBe(true);
    expect(css).not.toMatch(/https?:\/\//);
  });
  it("ships the OFL licences", () => {
    expect(existsSync(join(here, "LICENSE-Literata-OFL.txt"))).toBe(true);
    expect(existsSync(join(here, "LICENSE-SourceSans3-OFL.txt"))).toBe(true);
  });
  it("the theme stacks lead with the bundled faces and keep system fallbacks", () => {
    expect(themes).toMatch(/--dc-serif:\s*"Literata Variable",\s*"Iowan Old Style"/);
    expect(themes).toMatch(/--dc-sans:\s*"Source Sans 3 Variable",\s*"Segoe UI"/);
  });
});
