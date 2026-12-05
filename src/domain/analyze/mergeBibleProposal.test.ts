import { describe, expect, it } from "vitest";
import { mergeBibleProposal } from "@/domain/analyze/mergeBibleProposal";
import type { ProposalRow } from "@/domain/analyze/types";
import {
  emptyStoryBibleData,
  newEmptyCharacter,
} from "@/domain/bible/types";

function row(partial: Partial<ProposalRow> & Pick<ProposalRow, "kind" | "payload">): ProposalRow {
  return {
    proposalId: partial.proposalId ?? "x",
    title: partial.title ?? "t",
    summary: partial.summary ?? "",
    action: partial.action ?? "create",
    selected: partial.selected ?? true,
    kind: partial.kind,
    payload: partial.payload,
  };
}

describe("mergeBibleProposal", () => {
  it("creates characters and fills empty styleSample", () => {
    const bible = emptyStoryBibleData();
    const next = mergeBibleProposal(bible, [
      row({
        kind: "character",
        payload: {
          name: "Ada",
          aliases: [],
          role: "Protagonist",
          species: "human",
          humanoidForm: null,
          personality: "brilliant",
          appearance: "",
          relationships: [],
        },
      }),
      row({
        kind: "overviewField",
        payload: { field: "styleSample", value: "wry clipped prose" },
      }),
    ]);
    expect(next.characters).toHaveLength(1);
    expect(next.characters[0].name).toBe("Ada");
    expect(next.characters[0].personality).toBe("brilliant");
    expect(next.overview.styleSample).toBe("wry clipped prose");
  });

  it("does not overwrite non-empty styleSample", () => {
    const bible = emptyStoryBibleData();
    bible.overview.styleSample = "existing voice";
    const next = mergeBibleProposal(bible, [
      row({
        kind: "overviewField",
        payload: { field: "styleSample", value: "new voice" },
      }),
    ]);
    expect(next.overview.styleSample).toBe("existing voice");
  });

  it("merges relationships by target name and respects protected", () => {
    const bible = emptyStoryBibleData();
    bible.characters.push(
      newEmptyCharacter({
        id: "c1",
        name: "Ada",
        protected: true,
        personality: "smart",
      }),
      newEmptyCharacter({ id: "c2", name: "Charles" }),
    );
    const next = mergeBibleProposal(bible, [
      row({
        kind: "character",
        payload: {
          name: "Ada",
          aliases: [],
          role: "",
          species: "",
          humanoidForm: null,
          personality: "curious",
          appearance: "dark hair",
          relationships: [{ targetName: "Charles", note: "colleagues" }],
        },
      }),
    ]);
    const ada = next.characters.find((c) => c.name === "Ada")!;
    expect(ada.protected).toBe(true);
    expect(ada.personality).toContain("smart");
    expect(ada.personality).toContain("curious");
    expect(ada.appearance).toBe("dark hair");
    expect(ada.relationshipLinks.some((l) => l.targetId === "c2")).toBe(true);
  });

  it("skips unselected rows", () => {
    const bible = emptyStoryBibleData();
    const next = mergeBibleProposal(bible, [
      row({
        selected: false,
        kind: "location",
        payload: { name: "London", notes: "fog" },
      }),
    ]);
    expect(next.world.locations).toHaveLength(0);
  });
});
