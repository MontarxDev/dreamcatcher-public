/**
 * Live-test regression: on wide windows the document title sat ~50px left of
 * the body paragraphs — the title's max-w-[72ch] was measured at text-2xl
 * while the body's 72ch uses the prose font size. Both now share one column.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const themes = readFileSync(join(here, "themes.css"), "utf8");
const index = readFileSync(join(here, "..", "index.css"), "utf8");
const editor = readFileSync(
  join(here, "..", "components", "editor", "DocumentEditor.tsx"),
  "utf8",
);

function block(css: string, selector: string): string {
  const re = new RegExp(`(^|\\n)${selector.replace(".", "\\.")}\\s*\\{([^}]*)\\}`, "g");
  return [...css.matchAll(re)].map((m) => m[2]).join("\n");
}

describe("title and body share one prose column", () => {
  it(".dc-prose-column matches .dc-prose width and font size", () => {
    const col = block(themes, ".dc-prose-column");
    const prose = block(index, ".dc-prose") + block(themes, ".dc-prose");
    expect(col).toMatch(/max-width:\s*72ch/);
    expect(prose).toMatch(/max-width:\s*72ch/);
    expect(col).toMatch(/font-size:\s*var\(--dc-font-size, 1\.05rem\)/);
    expect(prose).toMatch(/font-size:\s*var\(--dc-font-size, 1\.05rem\)/);
  });

  it("the title input sits in .dc-prose-column without its own ch width", () => {
    const m = editor.match(
      /<div className="dc-prose-column">\s*<input\s+aria-label="Document title"\s+title=\{title\}\s+className="([^"]+)"/,
    );
    expect(m).not.toBeNull();
    expect(m![1]).not.toMatch(/max-w-\[\d+ch\]/);
  });
});
