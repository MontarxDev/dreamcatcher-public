import { describe, expect, it } from "vitest";
import { buildProposalFromMemory } from "@/domain/analyze/buildProposalFromMemory";
import { emptyEntityMemory } from "@/domain/analyze/entityMemory";
import { ALL_ANALYZE_SURFACES } from "@/domain/analyze/types";
import type { StoryBibleData } from "@/domain/bible/types";

const emptyBible = {
  overview: { braindump: "", genre: "", subgenre: "", styleSample: "" },
  characters: [],
  customCharacterRoles: [],
  world: { locations: [], magicRules: "", timeline: "" },
  factions: [],
  plot: { synopsis: "", beats: [], scenes: [], outlineChapters: [] },
  keyDetails: "",
  items: [],
  lore: [],
  styleProfile: null,
  trash: [],
} as StoryBibleData;

describe("uniquifyProposalIds via buildProposalFromMemory", () => {
  it("suffixes every proposalId with index so keys stay unique", () => {
    const memory = emptyEntityMemory();
    memory.beats = [
      { title: "The End", summary: "one" },
      { title: "the end", summary: "two" },
      { title: "Climax", summary: "three" },
    ];
    memory.characters = [
      {
        name: "Ada",
        aliases: [],
        role: "Protagonist",
        species: "",
        humanoidForm: true,
        personality: "sharp",
        appearance: "",
        relationships: [],
      },
    ];
    const proposal = buildProposalFromMemory({
      memory,
      bible: emptyBible,
      canvasCards: [],
      draftScenes: [],
      draftExtra: "",
      depth: "deep",
      surfaces: { ...ALL_ANALYZE_SURFACES },
    });
    const ids = proposal.rows.map((r) => r.proposalId);
    expect(ids.length).toBeGreaterThan(5);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => /#\d+$/.test(id))).toBe(true);
  });
});
