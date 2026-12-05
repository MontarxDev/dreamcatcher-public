import { describe, expect, it } from "vitest";
import { evidencedGenre, genreHasEvidence } from "@/domain/analyze/genreEvidence";

const LIGHTHOUSE =
  "Elias Varga climbed the steps of the Greywater lighthouse and lit the lamp. The Gannet, Captain Thorne's ship, " +
  "dropped anchor outside the harbour wall where no customs boat would look, riding low with smuggled cargo. " +
  "Harbormaster Pell kept a ledger; a letter bore the Tide Guild's seal. The cartographer surveyed the reef.";

const WIZARDS =
  "The wizard Orlan raised his wand and the spell crackled. A dragon circled the tower while the elves sang an old incantation.";

describe("genre needs evidence in the text", () => {
  it("does not call a lighthouse smuggling story Fantasy; leaves it blank", () => {
    expect(genreHasEvidence("Fantasy", LIGHTHOUSE)).toBe(false);
    expect(evidencedGenre("Fantasy", LIGHTHOUSE)).toBe("");
    expect(evidencedGenre("High Fantasy", LIGHTHOUSE)).toBe("");
  });

  it("keeps Fantasy when the text has magic, dragons, wizards", () => {
    expect(evidencedGenre("Fantasy", WIZARDS)).toBe("Fantasy");
  });

  it("keeps a mystery label for a story with smuggling, a ledger and a letter", () => {
    expect(evidencedGenre("Mystery", LIGHTHOUSE)).toBe("Mystery");
  });

  it("drops Science Fiction / Horror / Romance / Western with no telltale words", () => {
    for (const g of ["Science Fiction", "Sci-Fi", "Horror", "Romance", "Western"]) {
      expect(evidencedGenre(g, LIGHTHOUSE)).toBe("");
    }
  });

  it("labels we have no rule for pass through; blank stays blank", () => {
    expect(evidencedGenre("Literary", LIGHTHOUSE)).toBe("Literary");
    expect(evidencedGenre("  ", LIGHTHOUSE)).toBe("");
  });
});

import { dropUnevidencedGenre } from "@/domain/analyze/genreEvidence";
import { emptyEntityMemory } from "@/domain/analyze/entityMemory";
import { emptySynthesisExtract } from "@/domain/analyze/types";

describe("dropUnevidencedGenre", () => {
  it("blanks Fantasy in hints and synthesis for the lighthouse text, keeps Mystery", () => {
    const mem = emptyEntityMemory();
    mem.overviewHints.genre = "Fantasy";
    mem.overviewHints.subgenre = "Nautical Mystery";
    mem.synthesis = { ...emptySynthesisExtract(), genre: "Fantasy", subgenre: "Mystery" };
    const out = dropUnevidencedGenre(mem, LIGHTHOUSE);
    expect(out.overviewHints.genre).toBe("");
    expect(out.synthesis!.genre).toBe("");
    expect(out.synthesis!.subgenre).toBe("Mystery");
    expect(out.overviewHints.subgenre).toBe("Nautical Mystery");
    expect(mem.overviewHints.genre).toBe("Fantasy"); // input untouched
  });
});

import { analyzedCharacterRole } from "@/domain/analyze/genreEvidence";
import { buildProposalFromMemory } from "@/domain/analyze/buildProposalFromMemory";
import { mergeChunkIntoMemory } from "@/domain/analyze/entityMemory";
import { ALL_ANALYZE_SURFACES, emptyChunkExtract } from "@/domain/analyze/types";
import { emptyStoryBibleData } from "@/domain/bible/types";

describe("minor characters get a sensible role, not Other", () => {
  it("analyzedCharacterRole", () => {
    expect(analyzedCharacterRole("Other")).toBe("Supporting");
    expect(analyzedCharacterRole("")).toBe("Supporting");
    expect(analyzedCharacterRole(" other ")).toBe("Supporting");
    expect(analyzedCharacterRole("Antagonist")).toBe("Antagonist");
    expect(analyzedCharacterRole("Harbormaster")).toBe("Harbormaster");
  });

  it("Pell and Tamsin (model said Other / nothing) become Supporting in the proposal; real roles are kept", () => {
    let mem = emptyEntityMemory();
    const ex = emptyChunkExtract();
    const base = { aliases: [], species: "human", humanoidForm: null, personality: "", appearance: "", relationships: [] };
    ex.characters.push({ ...base, name: "Harbormaster Pell", role: "Other" });
    ex.characters.push({ ...base, name: "Tamsin", role: "" });
    ex.characters.push({ ...base, name: "Elias Varga", role: "Protagonist" });
    mem = mergeChunkIntoMemory(mem, ex);
    const proposal = buildProposalFromMemory({
      memory: mem, bible: emptyStoryBibleData(), canvasCards: [], draftScenes: [], draftExtra: "",
      depth: "quick", surfaces: ALL_ANALYZE_SURFACES,
    });
    const role = (n: string) =>
      (proposal.rows.find((r) => r.kind === "character" && r.title === n)!.payload as { role: string }).role;
    expect(role("Harbormaster Pell")).toBe("Supporting");
    expect(role("Tamsin")).toBe("Supporting");
    expect(role("Elias Varga")).toBe("Protagonist");
  });
});
