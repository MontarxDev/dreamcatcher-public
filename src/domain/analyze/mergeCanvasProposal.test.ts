import { describe, expect, it } from "vitest";
import { mergeCanvasProposal } from "@/domain/analyze/mergeCanvasProposal";
import type { ProposalRow } from "@/domain/analyze/types";

describe("mergeCanvasProposal", () => {
  it("adds character and beat cards in columns", () => {
    let n = 0;
    const cards = mergeCanvasProposal(
      [],
      [
        {
          proposalId: "1",
          kind: "canvasCard",
          title: "Ada",
          summary: "",
          action: "create",
          selected: true,
          payload: { kind: "character", title: "Ada", body: "hero" },
        },
        {
          proposalId: "2",
          kind: "canvasCard",
          title: "Inciting",
          summary: "",
          action: "create",
          selected: true,
          payload: { kind: "beat", title: "Inciting", body: "boom" },
        },
      ] satisfies ProposalRow[],
      () => `id-${n++}`,
    );
    expect(cards).toHaveLength(2);
    expect(cards[0].x).toBe(40);
    expect(cards[1].x).toBe(280);
  });
});
