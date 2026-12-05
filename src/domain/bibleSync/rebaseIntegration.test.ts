import { describe, expect, it } from "vitest";
import { applySafeCreates } from "@/domain/bibleSync/applyPolicy";
import {
  harvestNameEvidence,
  harvestProperNames,
} from "@/domain/bibleSync/harvestProperNames";
import { emptyStoryBibleData, newEmptyCharacter } from "@/domain/bible/types";

/**
 * PR #40 (M1 sentence-start stoplist + name cue, M5 exact-name skip) combined
 * with the follow-ups harvester (common-word context, titles as written) and
 * location aliases.
 */
describe("PR40 M1/M5 × follow-ups harvester", () => {
  const names = (text: string) =>
    harvestProperNames(text, new Set(), { max: 20 }).map((c) => c.name);

  it("sentence-start Much / Twice never become chips, even beside real names", () => {
    const text =
      "Much later Captain Hook returned. Twice Mrs. Hale knocked. Much of it was lost. Twice more.";
    const got = names(text);
    expect(got).not.toContain("Much");
    expect(got).not.toContain("Twice");
    expect(got).toContain("Captain Hook");
    expect(got).toContain("Mrs. Hale");
  });

  it("a sentence-start-only single word needs a cue; the cue (speech verb / possessive) admits it", () => {
    expect(names("Brightly the sun rose. Brightly it set.")).not.toContain("Brightly");
    const ev = harvestNameEvidence("Halloran said no. Halloran's truck died.", new Set());
    expect(ev.map((e) => e.name)).toContain("Halloran");
  });

  it("common-word names still need context (follow-ups rule) and sentence-start words stay out", () => {
    expect(names("Will you come? May I? Much obliged.")).toEqual([]);
    expect(names("The door opened and Will nodded. Later, said Will, it rained.")).toContain("Will");
  });

  it("exact existing names (incl. titled names and location aliases) are skipped, not queued", () => {
    const base = emptyStoryBibleData();
    base.characters = [
      newEmptyCharacter({ id: "c1", name: "Mrs. Hale", role: "Supporting" }),
    ];
    base.world.locations = [{ id: "l1", name: "Rivermark", notes: "", aliases: ["The Mark"] }];
    const res = applySafeCreates(base, [
      { type: "create", entity: "character", role: "Supporting", name: "mrs. hale" },
      { type: "create", entity: "location", name: "the mark" },
    ]);
    expect(res.addedCharacters).toBe(0);
    expect(res.addedLocations).toBe(0);
    expect(res.reviewActions).toHaveLength(0);
    expect(res.skippedExisting.map((s) => s.id).sort()).toEqual(["c1", "l1"]);
  });

  it("a conflicting title is not an exact match: Mr. Hale is not skipped as Mrs. Hale", () => {
    const base = emptyStoryBibleData();
    base.characters = [
      newEmptyCharacter({ id: "c1", name: "Mrs. Hale", role: "Supporting" }),
    ];
    const res = applySafeCreates(base, [
      { type: "create", entity: "character", role: "Supporting", name: "Mr. Hale" },
    ]);
    expect(res.skippedExisting).toHaveLength(0);
    expect(res.addedCharacters + res.reviewActions.length).toBe(1);
  });
});

describe("PR40 M1 runs after fragment folding", () => {
  it("a sentence-start-only first name still counts toward its unique full name", () => {
    const ev = harvestNameEvidence(
      "Mara waved from the window. Later, Mara Voss and Tobias met at the inn.",
      new Set(),
      { max: Number.POSITIVE_INFINITY, skipFragments: true },
    );
    const mara = ev.find((e) => e.name === "Mara Voss");
    expect(mara?.total).toBe(2);
    expect(ev.map((e) => e.name)).not.toContain("Mara");
  });

  it("an unfolded sentence-start-only single word is still dropped", () => {
    const ev = harvestNameEvidence("Brightly the sun rose. Mara Voss slept.", new Set());
    expect(ev.map((e) => e.name)).not.toContain("Brightly");
  });
});
