import { describe, expect, it } from "vitest";
import { collectStyleExcerpts } from "@/domain/analyze/collectStyleExcerpts";

describe("collectStyleExcerpts", () => {
  it("picks first mid last for 3+ chapters", () => {
    const chapters = Array.from({ length: 5 }, (_, i) => ({
      documentId: String(i),
      title: `C${i}`,
      text: Array.from({ length: 50 }, (_, j) => `w${i}_${j}`).join(" "),
    }));
    const ex = collectStyleExcerpts(
      { chapters, totalWords: 250 },
      20,
    );
    expect(ex).toHaveLength(3);
    expect(ex[0].title).toBe("C0");
    expect(ex[2].title).toBe("C4");
  });
});
