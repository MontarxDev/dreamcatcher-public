import { describe, expect, it, vi } from "vitest";
import {
  buildParagraphIndex,
  smartSplitWithAi,
} from "@/domain/import/smartSplitWithAi";

describe("buildParagraphIndex", () => {
  it("numbers paragraphs and clips long ones", () => {
    const long = "word ".repeat(80);
    const { paragraphs, indexText } = buildParagraphIndex(
      `Alpha\n\n${long}\n\nGamma`,
      40,
    );
    expect(paragraphs).toHaveLength(3);
    expect(indexText).toContain("[0] Alpha");
    expect(indexText).toContain("[2] Gamma");
    expect(indexText).toMatch(/\[1\].*…/);
  });
});

describe("smartSplitWithAi", () => {
  it("parses model JSON into titled chapters", async () => {
    const plain = ["P0 aaa", "P1 bbb", "P2 ccc", "P3 ddd"].join("\n\n");
    const callAi = vi.fn(async () => ({
      kind: "text" as const,
      text: JSON.stringify([
        { title: "Shop Mess", startPara: 0, endPara: 1 },
        { title: "Fishing Eureka", startPara: 2, endPara: 3 },
      ]),
    }));
    const result = await smartSplitWithAi(plain, {
      defaultTitle: "Story",
      callAi: callAi as never,
    });
    expect(result.chapters).toHaveLength(2);
    expect(result.chapters[0].title).toBe("Shop Mess");
    expect(result.chapters[1].title).toBe("Fishing Eureka");
    expect(result.chapters[0].html).toContain("P0");
    expect(result.promptChars).toBeGreaterThan(50);
  });

  it("renders markdown bodies (no literal #/*) and no duplicate title H1", async () => {
    const plain = ["Alpha *Kestrel* one", "Beta two", "Gamma three"].join("\n\n");
    const callAi = vi.fn(async () => ({
      kind: "text" as const,
      text: JSON.stringify([
        { title: "Start", startPara: 0, endPara: 1 },
        { title: "End", startPara: 2, endPara: 2 },
      ]),
    }));
    const result = await smartSplitWithAi(plain, {
      defaultTitle: "Story",
      callAi: callAi as never,
      markdown: true,
    });
    expect(result.chapters[0]!.html).toContain("<em>Kestrel</em>");
    expect(result.chapters[0]!.html).not.toContain("<h1>");
  });
});
