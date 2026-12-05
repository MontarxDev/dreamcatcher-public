import { describe, expect, it } from "vitest";
import {
  NameIndex,
  foldName,
  nameTokens,
  resolvableMatchIds,
} from "@/domain/bibleSync/names";

describe("names", () => {
  it("foldName lowercases, strips accents, unifies apostrophes", () => {
    expect(foldName("  O’Brien ")).toBe("o'brien");
    expect(foldName("Zoë  Álvarez")).toBe("zoe alvarez");
    expect(foldName("Mary‑Jane")).toBe("mary-jane");
  });

  it("nameTokens drops particles/suffixes and adds hyphen/apostrophe parts", () => {
    expect([...nameTokens("Maria de la Cruz")]).toEqual(["maria", "cruz"]);
    expect([...nameTokens("John Smith Jr.")]).toEqual(["john", "smith"]);
    expect([...nameTokens("Mary-Jane")]).toEqual(["mary-jane", "mary", "jane"]);
    expect([...nameTokens("O'Brien")]).toEqual(["o'brien", "brien"]);
    expect([...nameTokens("The Hawk")]).toEqual(["hawk"]);
    // Capitalized "Al" is a first name, not the al- particle.
    expect([...nameTokens("Al Moreno")]).toEqual(["al", "moreno"]);
  });

  it("NameIndex.collisions: exact, token subset and superset", () => {
    const idx = new NameIndex([
      {
        characters: [{ id: "c1", name: "Mara Voss", aliases: ["The Hawk"] }],
        locations: [{ id: "l1", name: "Old Harbor" }],
      },
    ]);
    expect(idx.collisions("mara voss").map((e) => e.id)).toEqual(["c1"]);
    expect(idx.collisions("Voss").map((e) => e.id)).toEqual(["c1"]);
    expect(idx.collisions("Hawk").map((e) => e.id)).toEqual(["c1"]);
    expect(idx.collisions("Harbor").map((e) => e.id)).toEqual(["l1"]);
    expect(idx.collisions("Mara Voss Jr.").map((e) => e.id)).toEqual(["c1"]);
    expect(idx.collisions("Marek")).toEqual([]);
  });

  it("resolvableMatchIds drops pending placeholders", () => {
    expect(
      resolvableMatchIds([
        { entity: "character", id: "pending:pip" },
        { entity: "character", id: "c1" },
        { entity: "character", id: "c1" },
      ]),
    ).toEqual(["c1"]);
  });
});

import { isStopName, parseSyncName } from "@/domain/bibleSync/names";

describe("names round 3", () => {
  it("honorifics / holidays / demonyms are stop names", () => {
    for (const w of ["Mr", "Mrs", "Ms", "Miss", "Dr", "Prof", "Sgt", "Capt", "Lt", "Col", "Gen", "Rev", "St",
      "Sir", "Dame", "Lord", "Lady", "Christmas", "Easter", "Halloween", "Thanksgiving",
      "English", "French", "Spanish", "German", "Italian", "Chinese", "Japanese", "Russian", "American", "British"]) {
      expect(isStopName(w)).toBe(true);
    }
    for (const w of ["Grace", "Hope", "Mark", "Tobias", "Christian", "Roman"]) {
      expect(isStopName(w)).toBe(false);
    }
  });

  it("nameTokens drops honorifics so Mrs. Holloway ~ Holloway ~ Eleanor Holloway", () => {
    expect([...nameTokens("Mrs. Holloway")]).toEqual(["holloway"]);
    const idx = new NameIndex([
      { characters: [{ id: "c1", name: "Eleanor Holloway" }], locations: [] },
    ]);
    expect(idx.collisions("Mrs. Holloway").map((e) => e.id)).toEqual(["c1"]);
  });

  it("parseSyncName strips an appositive after a comma into paren", () => {
    expect(parseSyncName("Mara Voss, the scout")).toEqual({
      ok: true,
      name: "Mara Voss",
      paren: "the scout",
    });
    // Capitalized tail is not an appositive (e.g. "Paris, France") → soft reject.
    expect(parseSyncName("Paris, France").ok).toBe(false);
    expect(parseSyncName("John Smith, Jr.")).toMatchObject({ ok: true, name: "John Smith Jr." });
  });

  it("Mrs alone is rejected; Mrs. Holloway is a valid AI name", () => {
    expect(parseSyncName("Mrs").ok).toBe(false);
    expect(parseSyncName("Mrs. Holloway")).toMatchObject({ ok: true, name: "Mrs. Holloway" });
  });
});

import { parseSyncName as parseSyncNameM1 } from "@/domain/bibleSync/names";

describe("parseSyncName: sentence-start common words (PR40 M1)", () => {
  it("rejects lone sentence-start adverbs/determiners as common words", () => {
    for (const w of ["Much", "Twice", "Somehow", "Enough"]) {
      const p = parseSyncNameM1(w);
      expect(p.ok, w).toBe(false);
      if (!p.ok) expect(p.reason).toBe("common word");
    }
  });

  it("still accepts real names", () => {
    expect(parseSyncNameM1("Halloran").ok).toBe(true);
    expect(parseSyncNameM1("Orrin Vale").ok).toBe(true);
  });
});
