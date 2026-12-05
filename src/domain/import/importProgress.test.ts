import { describe, expect, it } from "vitest";
import { importProgressFraction } from "@/domain/import/importProgress";

describe("importProgressFraction", () => {
  it("moves forward through every stage, chapter by chapter while the Story Bible fills", () => {
    const seq = [
      importProgressFraction("reading"),
      importProgressFraction("detecting"),
      importProgressFraction("ai-split"),
      importProgressFraction("creating"),
      importProgressFraction("analyzing", "Analyzing story for Story Bible & writing style…"),
      ...Array.from({ length: 9 }, (_, i) => importProgressFraction("analyzing", `Pass A ${i + 1}/9 · Chapter`)),
      importProgressFraction("analyzing", "Pass B · style & overview"),
      importProgressFraction("applying-bible"),
      importProgressFraction("done"),
    ] as number[];
    for (let i = 1; i < seq.length; i++) expect(seq[i]).toBeGreaterThan(seq[i - 1]!);
    expect(seq[seq.length - 1]).toBe(1);
    // "5 of 9" is visibly past the middle of the Bible fill, not frozen.
    expect(importProgressFraction("analyzing", "Pass A 5/9 · x")!).toBeGreaterThan(0.55);
  });

  it("shows no bar while waiting for the writer's answer", () => {
    expect(importProgressFraction("asking")).toBeNull();
  });
});
