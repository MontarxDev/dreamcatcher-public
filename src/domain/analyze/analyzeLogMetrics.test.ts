import { describe, expect, it } from "vitest";
import {
  countWords,
  formatDurationMs,
  formatMemoryCounts,
  formatMemoryDelta,
  formatProposalCounts,
  snippetRaw,
  type MemoryCounts,
} from "@/domain/analyze/analyzeLogMetrics";

const zero: MemoryCounts = {
  characters: 0,
  locations: 0,
  factions: 0,
  beats: 0,
  scenes: 0,
  themes: 0,
  travels: 0,
  styleNotes: 0,
};

describe("analyzeLogMetrics", () => {
  it("counts words", () => {
    expect(countWords("  hello world  ")).toBe(2);
    expect(countWords("")).toBe(0);
  });

  it("formats memory delta", () => {
    const after = { ...zero, characters: 2, locations: 1 };
    expect(formatMemoryDelta(zero, after)).toBe("characters+2 locations+1");
    expect(formatMemoryDelta(zero, zero)).toBe("no_delta");
  });

  it("formats counts and duration", () => {
    expect(formatMemoryCounts({ ...zero, characters: 3 })).toContain("chars=3");
    expect(formatDurationMs(450)).toBe("450ms");
    expect(formatDurationMs(1500)).toBe("1.5s");
  });

  it("snippets raw failures", () => {
    expect(snippetRaw("a".repeat(200), 10)).toBe("aaaaaaaaaa…");
  });

  it("formats proposal counts", () => {
    expect(formatProposalCounts({ character: 2, location: 1 })).toBe(
      "character=2 location=1",
    );
  });
});
