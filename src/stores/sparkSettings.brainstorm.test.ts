import { describe, expect, it } from "vitest";
import {
  BRAINSTORM_CATEGORIES,
  type BrainstormCategoryId,
} from "./sparkSettings";

const EXPECTED_IDS: BrainstormCategoryId[] = [
  "dialogue",
  "characters",
  "world-building",
  "plot-points",
  "names",
  "places",
  "objects",
  "descriptions",
  "something-else",
];

describe("BRAINSTORM_CATEGORIES", () => {
  it("exposes fiction brainstorm categories without article-ideas or tweets", () => {
    const ids = BRAINSTORM_CATEGORIES.map((c) => c.id);
    expect(ids).toEqual(EXPECTED_IDS);
    expect(ids).not.toContain("article-ideas");
    expect(ids).not.toContain("tweets");
  });

  it("gives each category a concrete output contract (not a one-liner)", () => {
    for (const cat of BRAINSTORM_CATEGORIES) {
      expect(cat.prompt.length, cat.id).toBeGreaterThan(60);
      expect(cat.prompt.toLowerCase(), cat.id).toMatch(
        /return|output|include|format|card/,
      );
    }
  });

  it("marks Something Else as wide", () => {
    const other = BRAINSTORM_CATEGORIES.find((c) => c.id === "something-else");
    expect(other?.wide).toBe(true);
  });
});
