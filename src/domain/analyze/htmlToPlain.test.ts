import { describe, expect, it } from "vitest";
import { countPlainWords, htmlToPlain } from "@/domain/analyze/htmlToPlain";

describe("htmlToPlain", () => {
  it("strips tags and preserves paragraphs", () => {
    const out = htmlToPlain("<p>Hello <em>world</em></p><p>Next</p>");
    expect(out).toContain("Hello world");
    expect(out).toContain("Next");
  });

  it("decodes common entities", () => {
    expect(htmlToPlain("A&amp;B &quot;x&quot;")).toBe('A&B "x"');
  });

  it("counts words", () => {
    expect(countPlainWords("one two three")).toBe(3);
    expect(countPlainWords("")).toBe(0);
  });
});
