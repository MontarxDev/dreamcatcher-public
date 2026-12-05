import { describe, expect, it } from "vitest";
import { mergeDraftProposal } from "@/domain/analyze/mergeDraftProposal";

describe("mergeDraftProposal", () => {
  it("replaces empty draft with scenes", () => {
    let n = 0;
    const next = mergeDraftProposal(
      { scenes: [], extraInstructions: "" },
      [
        {
          proposalId: "1",
          kind: "draftScene",
          title: "Opening",
          summary: "",
          action: "create",
          selected: true,
          payload: {
            title: "Opening",
            pov: "Ada",
            tense: "Past",
            location: "London",
            beat: "arrive",
          },
        },
      ],
      () => `s-${n++}`,
    );
    expect(next.scenes).toHaveLength(1);
    expect(next.scenes[0].pov).toBe("Ada");
  });

  it("appends extra instructions", () => {
    const next = mergeDraftProposal(
      { scenes: [], extraInstructions: "keep short" },
      [
        {
          proposalId: "e",
          kind: "draftExtra",
          title: "extra",
          summary: "",
          action: "append",
          selected: true,
          payload: { text: "past tense" },
        },
      ],
    );
    expect(next.extraInstructions).toContain("keep short");
    expect(next.extraInstructions).toContain("past tense");
  });
});
