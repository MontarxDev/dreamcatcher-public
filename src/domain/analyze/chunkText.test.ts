import { describe, expect, it } from "vitest";
import {
  chunkCorpus,
  shouldUseHierarchical,
} from "@/domain/analyze/chunkText";
import type { SourceCorpus } from "@/domain/analyze/types";

function words(n: number): string {
  return Array.from({ length: n }, (_, i) => `w${i}`).join(" ");
}

describe("chunkCorpus", () => {
  it("does not splice two chapters", () => {
    const corpus: SourceCorpus = {
      chapters: [
        { documentId: "a", title: "A", text: words(50) },
        { documentId: "b", title: "B", text: words(50) },
      ],
      totalWords: 100,
    };
    const chunks = chunkCorpus(corpus, { depth: "deep", chunkWords: 40 });
    expect(chunks.every((c) => c.documentId === "a" || c.documentId === "b")).toBe(
      true,
    );
    expect(chunks.some((c) => c.documentId === "a")).toBe(true);
    expect(chunks.some((c) => c.documentId === "b")).toBe(true);
    // No chunk should mix — each has single doc id already
    for (const c of chunks) {
      expect(["a", "b"]).toContain(c.documentId);
    }
  });

  it("splits long chapter with overlap", () => {
    const corpus: SourceCorpus = {
      chapters: [{ documentId: "a", title: "A", text: words(200) }],
      totalWords: 200,
    };
    const chunks = chunkCorpus(corpus, {
      depth: "deep",
      chunkWords: 80,
      overlapWords: 10,
    });
    expect(chunks.length).toBeGreaterThan(1);
    expect(chunks[0].wordCount).toBeLessThanOrEqual(80);
  });

  it("hierarchical threshold", () => {
    expect(
      shouldUseHierarchical({
        chapters: Array.from({ length: 30 }, (_, i) => ({
          documentId: String(i),
          title: `C${i}`,
          text: "hi",
        })),
        totalWords: 30,
      }),
    ).toBe(true);
    expect(
      shouldUseHierarchical({
        chapters: [{ documentId: "1", title: "A", text: "hi" }],
        totalWords: 100,
      }),
    ).toBe(false);
  });
});
