import { describe, expect, it } from "vitest";
import {
  docsEligibleForAi,
  isExcludedFromAi,
} from "@/domain/projects/excludeFromAi";

describe("excludeFromAi", () => {
  it("detects flag", () => {
    expect(isExcludedFromAi({ excludeFromAi: true })).toBe(true);
    expect(isExcludedFromAi({ excludeFromAi: false })).toBe(false);
    expect(isExcludedFromAi({})).toBe(false);
    expect(isExcludedFromAi(null)).toBe(false);
  });

  it("filters docs eligible for AI context", () => {
    const docs = [
      { id: "1", kind: "document", excludeFromAi: false },
      { id: "2", kind: "document", excludeFromAi: true },
      { id: "3", kind: "folder", excludeFromAi: false },
      { id: "4", kind: "document", deletedAt: "x", excludeFromAi: false },
    ];
    const ok = docsEligibleForAi(docs);
    expect(ok.map((d) => d.id)).toEqual(["1"]);
  });
});
