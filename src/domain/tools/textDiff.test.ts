import { describe, expect, it } from "vitest";
import { wordDiff } from "@/domain/tools/textDiff";

describe("wordDiff", () => {
  it("marks changed words as add/del", () => {
    const parts = wordDiff("The cat sat", "The dog sat");
    const adds = parts.filter((p) => p.kind === "add").map((p) => p.text);
    const dels = parts.filter((p) => p.kind === "del").map((p) => p.text);
    expect(adds).toContain("dog");
    expect(dels).toContain("cat");
  });

  it("handles identical strings as same", () => {
    const parts = wordDiff("hello world", "hello world");
    expect(parts.every((p) => p.kind === "same" || p.text === " ")).toBe(true);
  });

  it("falls back for huge pairs instead of allocating multi-million DP cells", () => {
    const a = Array.from({ length: 400 }, (_, i) => `a${i}`).join(" ");
    const b = Array.from({ length: 400 }, (_, i) => `b${i}`).join(" ");
    // 400×400 = 160k > 50k budget → coarse fallback, still returns parts
    const parts = wordDiff(a, b);
    expect(parts.length).toBeGreaterThan(0);
    expect(parts.some((p) => p.kind === "add")).toBe(true);
  });
});

