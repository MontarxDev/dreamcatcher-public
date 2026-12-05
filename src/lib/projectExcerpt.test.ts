import { describe, expect, it } from "vitest";
import { bodyToPlainText, projectExcerpt, EXCERPT_MAX_CHARS } from "@/lib/projectExcerpt";

const doc = (over: Record<string, unknown>) => ({
  kind: "document",
  body: "",
  sortOrder: 0,
  createdAt: "2026-01-01T00:00:00Z",
  deletedAt: null,
  ...over,
});

describe("projectExcerpt", () => {
  it("strips HTML and entities, joins paragraphs with a space", () => {
    expect(bodyToPlainText("<p>Tom &amp; Jerry</p><p>ran<br>off</p>")).toBe("Tom & Jerry ran off");
  });

  it("uses the first chapter (by sort order) that has text", () => {
    const text = projectExcerpt([
      doc({ sortOrder: 2, body: "<p>Second</p>" }),
      doc({ sortOrder: 0, body: "<p>   </p>" }),
      doc({ sortOrder: 1, body: "<p>Chapter one opens here.</p>" }),
    ]);
    expect(text).toBe("Chapter one opens here.");
  });

  it("ignores folders and deleted chapters", () => {
    expect(
      projectExcerpt([
        doc({ kind: "folder", body: "<p>folder</p>" }),
        doc({ deletedAt: "2026-02-01", body: "<p>gone</p>" }),
      ]),
    ).toBe("");
  });

  it("returns empty string (never invented copy) when there is no text", () => {
    expect(projectExcerpt([])).toBe("");
    expect(projectExcerpt([doc({ body: "" })])).toBe("");
  });

  it("cuts on a word boundary with an ellipsis and stays within the limit", () => {
    const long = Array.from({ length: 80 }, (_, i) => `word${i}`).join(" ");
    const out = projectExcerpt([doc({ body: long })]);
    expect(out.endsWith("…")).toBe(true);
    expect(out.length).toBeLessThanOrEqual(EXCERPT_MAX_CHARS + 1);
    expect(out.slice(0, -1).split(" ").every((w) => /^word\d+$/.test(w))).toBe(true);
  });

  it("handles legacy plain-text bodies", () => {
    expect(projectExcerpt([doc({ body: "Plain\n\ntext body" })])).toBe("Plain text body");
  });
});
