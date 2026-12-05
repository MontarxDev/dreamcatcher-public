import { afterEach, describe, expect, it } from "vitest";
import {
  clearPendingProposal,
  peekPendingProposal,
  setPendingProposal,
  takePendingProposal,
} from "@/domain/analyze/pendingProposal";
import type { ProjectAnalyzeProposal } from "@/domain/analyze/types";
import { DEFAULT_ANALYZE_SURFACES_QUICK } from "@/domain/analyze/types";

const sample: ProjectAnalyzeProposal = {
  rows: [],
  depth: "quick",
  surfaces: { ...DEFAULT_ANALYZE_SURFACES_QUICK },
};

describe("pendingProposal", () => {
  afterEach(() => {
    clearPendingProposal();
  });

  it("stashes and takes once", () => {
    setPendingProposal(sample);
    expect(peekPendingProposal()).toBe(sample);
    expect(takePendingProposal()).toBe(sample);
    expect(takePendingProposal()).toBeNull();
  });
});
