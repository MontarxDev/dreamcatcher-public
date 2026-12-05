import { describe, expect, it } from "vitest";
import {
  sampleChapterProse,
  selectStyleWritingSample,
  STYLE_SAMPLE_MIN_SELECTION_WORDS,
} from "@/domain/bible/styleWritingSample";

function words(n: number, tag = "w"): string {
  return Array.from({ length: n }, (_, i) => `${tag}${i}`).join(" ");
}

describe("sampleChapterProse", () => {
  it("returns empty for no chapters", () => {
    expect(sampleChapterProse([])).toBe("");
    expect(sampleChapterProse(["", "  "])).toBe("");
  });

  it("takes start of a single chapter up to maxWords", () => {
    const out = sampleChapterProse([words(2000, "a")], 100);
    expect(out.split(/\s+/).length).toBe(100);
    expect(out.startsWith("a0 ")).toBe(true);
  });

  it("samples start of several chapters instead of only chapter 1", () => {
    const out = sampleChapterProse([words(800, "c1"), words(800, "c2")], 400);
    expect(out).toContain("c10");
    expect(out).toContain("c20");
    // Must not dump the entire budget into chapter 1 alone
    expect(out.split(/\s+/).filter((w) => w.startsWith("c1")).length).toBeLessThan(
      400,
    );
  });
});

describe("selectStyleWritingSample", () => {
  it("uses selection when it has enough words", () => {
    const selection = words(STYLE_SAMPLE_MIN_SELECTION_WORDS, "sel");
    const result = selectStyleWritingSample({
      selectionText: selection,
      chapterPlainTexts: [words(500, "ch")],
    });
    expect(result.source).toBe("selection");
    expect(result.text).toContain("sel0");
    expect(result.text).not.toContain("ch0");
  });

  it("falls back to chapter sample when selection is short", () => {
    const result = selectStyleWritingSample({
      selectionText: "only a few words here",
      chapterPlainTexts: [words(100, "ch")],
    });
    expect(result.source).toBe("chapters");
    expect(result.text).toContain("ch0");
  });

  it("returns none when neither selection nor chapters help", () => {
    const result = selectStyleWritingSample({
      selectionText: "hi",
      chapterPlainTexts: [],
    });
    expect(result.source).toBe("none");
    expect(result.text).toBe("");
  });

  it("caps long selection at maxWords", () => {
    const result = selectStyleWritingSample({
      selectionText: words(500, "sel"),
      maxWords: 80,
    });
    expect(result.source).toBe("selection");
    expect(result.wordCount).toBe(80);
  });
});
