/**
 * Review fix C1 (unified title rule): the card name keeps the title as first
 * written ("Captain Hook", "Mrs. Hale"); the title-free form is matched as an
 * alias/fragment of the same card; titles of conflicting gender never merge.
 */
import { describe, expect, it } from "vitest";
import { harvestNameEvidence } from "@/domain/bibleSync/harvestProperNames";
import {
  heuristicActionsFromPlain,
  mergeSyncActions,
  parseChapterSyncResult,
} from "@/domain/bibleSync/chapterSync";
import { applySafeCreates, type SyncAction } from "@/domain/bibleSync/applyPolicy";
import {
  NameIndex,
  titleFreeVariant,
  titlesConflict,
} from "@/domain/bibleSync/names";
import { emptyStoryBibleData, newEmptyCharacter } from "@/domain/bible/types";
import { collectBibleEntityNames } from "@/domain/bible/bibleEntityMentions";
import { buildHoverLookup } from "@/domain/bible/bibleHoverBlurb";
import { shouldIncludeCharacter } from "@/domain/prompt/formatBibleForPrompt";

const names = (text: string, known: string[] = []) =>
  harvestNameEvidence(text, new Set(known), { skipFragments: true }).map((e) => e.name);

function bibleWith(...cardNames: string[]) {
  const d = emptyStoryBibleData();
  d.characters = cardNames.map((n, i) => ({
    ...newEmptyCharacter({ name: n, role: "Supporting" }),
    id: `c${i + 1}`,
  }));
  return d;
}

describe("title rule: names as written", () => {
  it("the first written form names the card; the bare form folds into it", () => {
    expect(names("Captain Hook paced the deck. Hook said nothing. Hook smiled.")).toEqual([
      "Captain Hook",
    ]);
    expect(names("Smee nodded. Later Mr. Smee laughed. Smee smiled.")).toEqual(["Smee"]);
  });

  it("Mr. and Mrs. with one surname stay two people; a bare surname stays ambiguous", () => {
    const list = names("Mr. Hale waved. Mrs. Hale laughed. Later Mrs. Hale smiled at Mr. Hale.");
    expect(list).toEqual(["Mr. Hale", "Mrs. Hale"]);
    const withBare = names("Mr. Bennet sighed. Mrs. Bennet talked. Everyone liked Bennet.");
    expect(withBare).toEqual(["Mr. Bennet", "Mrs. Bennet", "Bennet"]);
  });

  it("a bare surname folds into the only gendered variant", () => {
    expect(names("Mrs. Hale waved. Later she thanked Hale and Hale smiled.")).toEqual([
      "Mrs. Hale",
    ]);
  });

  it("offline sync creates Mr. and Mrs. as separate cards, never one merged card", () => {
    const actions = heuristicActionsFromPlain(
      "Later Mr. Bennet argued with Mrs. Bennet. Then Mrs. Bennet wept and Mr. Bennet left.",
      new Set(),
    );
    const res = applySafeCreates(emptyStoryBibleData(), actions);
    expect(res.data.characters.map((c) => c.name)).toEqual(["Mr. Bennet", "Mrs. Bennet"]);
  });

  it("the AI's titled name is kept as written", () => {
    const { actions } = parseChapterSyncResult(
      JSON.stringify({
        actions: [
          { type: "create", entity: "character", role: "Supporting", name: "Mrs. Hale" },
          { type: "create", entity: "character", role: "Supporting", name: "Captain Reyes" },
        ],
      }),
    );
    expect(actions.map((a) => (a as { name: string }).name)).toEqual(["Mrs. Hale", "Captain Reyes"]);
  });

  it("a person-rank title before a place-word surname is a person ('Captain Park')", () => {
    const ev = harvestNameEvidence("She saluted Captain Park. Later Captain Park nodded.", new Set());
    expect(ev.map((e) => [e.name, e.kind])).toEqual([["Captain Park", "character"]]);
    const street = harvestNameEvidence("They walked down King Street.", new Set());
    expect(street.map((e) => [e.name, e.kind])).toEqual([["King Street", "location"]]);
  });
});

describe("title rule: matching", () => {
  it("conflicting gendered titles never collide; neutral titles and bare forms do", () => {
    expect(titlesConflict("Mr. Hale", "Mrs. Hale")).toBe(true);
    expect(titlesConflict("Lord Ashby", "Lady Ashby")).toBe(true);
    expect(titlesConflict("Captain Hook", "Mr. Hook")).toBe(false);
    const idx = new NameIndex([
      { characters: [{ id: "c1", name: "Mr. Hale" }, { id: "c2", name: "Captain Hook" }], locations: [] },
    ]);
    expect(idx.collisions("Mrs. Hale")).toEqual([]);
    expect(idx.collisions("Hale").map((e) => e.id)).toEqual(["c1"]);
    expect(idx.collisions("Hook").map((e) => e.id)).toEqual(["c2"]);
  });

  it("a known titled card hides its bare form from the harvester (and vice versa)", () => {
    expect(names("Hook grinned and Hook left.", ["Captain Hook"])).toEqual([]);
    expect(names("Captain Hook grinned. Captain Hook left.", ["Hook"])).toEqual([]);
    // A different-gender twin is new.
    expect(names("Mrs. Hale waved and Mrs. Hale left.", ["Mr. Hale"])).toEqual(["Mrs. Hale"]);
  });

  it("sync: a bare form of a titled card is reviewed as a possible alias, not auto-created", () => {
    const data = bibleWith("Captain Hook");
    const res = applySafeCreates(data, [
      { type: "create", entity: "character", role: "Supporting", name: "Hook", source: "ai" },
    ]);
    expect(res.addedCharacters).toBe(0);
    expect(res.reviewActions).toEqual([
      expect.objectContaining({ type: "ambiguous", matchIds: ["c1"] }),
    ]);
    // Mrs. next to an existing Mr. is a new card.
    const twin = applySafeCreates(bibleWith("Mr. Bennet"), [
      { type: "create", entity: "character", role: "Supporting", name: "Mrs. Bennet", source: "ai" },
    ]);
    expect(twin.data.characters.map((c) => c.name)).toEqual(["Mr. Bennet", "Mrs. Bennet"]);
  });

  it("merge: the prose's titled form wins over the AI's bare form; Mrs. never folds into Mr.", () => {
    const heur: SyncAction[] = [
      { type: "create", entity: "character", role: "Supporting", name: "Captain Hook", source: "heuristic" },
      { type: "create", entity: "character", role: "Supporting", name: "Mrs. Hale", source: "heuristic" },
    ];
    const ai: SyncAction[] = [
      { type: "create", entity: "character", role: "Supporting", name: "Hook", source: "ai" },
      { type: "create", entity: "character", role: "Supporting", name: "Mr. Hale", source: "ai" },
    ];
    const merged = mergeSyncActions(heur, ai).map((a) => (a as { name: string }).name);
    expect(merged).toEqual(["Captain Hook", "Mr. Hale", "Mrs. Hale"]);
  });

  it("the title-free form counts for the prompt gate, hover and highlights", () => {
    const d = bibleWith("Captain Hook", "Mr. Hale", "Mrs. Hale");
    expect(titleFreeVariant("Captain Hook")).toBe("Hook");
    expect(titleFreeVariant("King Street")).toBeNull();
    expect(
      shouldIncludeCharacter(d.characters[0]!, { contextText: "Hook grinned at the sea." }),
    ).toBe(true);
    expect(buildHoverLookup(d).get("hook")).toBeTruthy();
    // Ambiguous bare surname: no hover guess.
    expect(buildHoverLookup(d).has("hale")).toBe(false);
    expect(collectBibleEntityNames(d)).toContain("Hook");
    // Explicit names always win over a derived variant.
    const d2 = bibleWith("Captain Hook", "Hook");
    expect(buildHoverLookup(d2).get("hook")).toBe(buildHoverLookup(bibleWith("Hook")).get("hook"));
  });
});
