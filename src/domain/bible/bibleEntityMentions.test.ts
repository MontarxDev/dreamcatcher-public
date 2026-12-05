import { describe, expect, it } from "vitest";
import {
  collectBibleEntityNames,
  findBibleEntityRanges,
} from "@/domain/bible/bibleEntityMentions";
import { emptyStoryBibleData, newEmptyCharacter } from "@/domain/bible/types";

describe("collectBibleEntityNames", () => {
  it("collects characters, aliases, and locations (longer first, ≥2)", () => {
    const bible = emptyStoryBibleData();
    bible.characters = [
      newEmptyCharacter({
        id: "c1",
        name: "Barbara Helm",
        role: "Protagonist",
        aliases: ["Barb", "X"],
        alwaysInclude: true,
      }),
      newEmptyCharacter({
        id: "c2",
        name: "A",
        role: "Extra",
      }),
    ];
    bible.world.locations = [{ id: "l1", name: "Harbor", notes: "" }];
    const names = collectBibleEntityNames(bible);
    expect(names[0]).toBe("Barbara Helm");
    expect(names).toContain("Barb");
    expect(names).toContain("Harbor");
    expect(names).not.toContain("A");
    expect(names).not.toContain("X");
  });
});

describe("findBibleEntityRanges", () => {
  it("matches whole-token case-insensitively", () => {
    const ranges = findBibleEntityRanges("ava walks in", ["Ava"]);
    expect(ranges).toEqual([{ start: 0, end: 3, matched: "ava" }]);
  });

  it("matches multi-word names", () => {
    const ranges = findBibleEntityRanges(
      "Then Barbara Helm arrived.",
      ["Barbara Helm", "Barbara"],
    );
    expect(ranges).toEqual([
      { start: 5, end: 17, matched: "Barbara Helm" },
    ]);
  });

  it("does not match mid-word", () => {
    expect(findBibleEntityRanges("Annabelle smiled.", ["Anna"])).toEqual([]);
    expect(findBibleEntityRanges("The cabin was dark.", ["cab"])).toEqual([]);
  });

  it("prefers longer non-overlapping matches", () => {
    const ranges = findBibleEntityRanges("Barbara Helm", [
      "Barbara Helm",
      "Barbara",
      "Helm",
    ]);
    expect(ranges).toEqual([
      { start: 0, end: 12, matched: "Barbara Helm" },
    ]);
  });

  it("finds multiple non-overlapping hits", () => {
    const ranges = findBibleEntityRanges("Ava at Harbor", ["Ava", "Harbor"]);
    expect(ranges).toEqual([
      { start: 0, end: 3, matched: "Ava" },
      { start: 7, end: 13, matched: "Harbor" },
    ]);
  });

  it("returns empty for blank text or no names", () => {
    expect(findBibleEntityRanges("", ["Ava"])).toEqual([]);
    expect(findBibleEntityRanges("Ava", [])).toEqual([]);
  });
});
