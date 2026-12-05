import { describe, expect, it } from "vitest";
import { countWords } from "@/lib/wordCount";

function chapter(words: number): string {
  const sentence = "The harbor bell rang and Mara turned toward the fog. ";
  const one = sentence.trim().split(/\s+/).length;
  return Array.from({ length: Math.ceil(words / one) }, () => sentence).join("");
}

describe("word count budget", () => {
  it("counts a chapter and a long manuscript without a long task", () => {
    const tenK = chapter(10_000);
    const book = chapter(150_000);
    const start = performance.now();
    expect(countWords(tenK)).toBeGreaterThan(9_000);
    expect(countWords(book)).toBeGreaterThan(140_000);
    // Headroom for a busy CI runner. A quadratic scan of this text takes seconds.
    expect(performance.now() - start).toBeLessThan(500);
  });
});
