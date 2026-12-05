import { describe, expect, it } from "vitest";
import { hashChapterContent } from "@/domain/bibleSync/contentHash";

describe("hashChapterContent", () => {
  it("is stable for same input and changes when text changes", () => {
    expect(hashChapterContent("abc")).toBe(hashChapterContent("abc"));
    expect(hashChapterContent("abc")).not.toBe(hashChapterContent("abd"));
  });

  it("is a short string and stable across calls for long text", () => {
    const long = "Mara walked to Ashfall. ".repeat(5000);
    const a = hashChapterContent(long);
    expect(a).toBe(hashChapterContent(long));
    expect(a.length).toBeLessThanOrEqual(24);
    expect(a).not.toBe(hashChapterContent(`${long}Tobias.`));
  });

  it("ignores surrounding / repeated whitespace only", () => {
    expect(hashChapterContent("  Mara  met\n\nTobias ")).toBe(
      hashChapterContent("Mara met Tobias"),
    );
    expect(hashChapterContent("Mara met Tobias")).not.toBe(
      hashChapterContent("Mara met Tobiah"),
    );
    expect(hashChapterContent("")).toBe(hashChapterContent("   "));
  });
});
