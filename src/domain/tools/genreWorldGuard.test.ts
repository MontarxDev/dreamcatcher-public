import { describe, expect, it } from "vitest";
import {
  GENRE_WORLD_GUARD_LINE,
  GUARD_WORLD_RULES_MAX_CHARS,
  buildGenreWorldGuard,
} from "@/domain/tools/genreWorldGuard";

describe("genreWorldGuard", () => {
  it("always includes shared craft line", () => {
    const g = buildGenreWorldGuard({ bibleEnabled: false });
    expect(g).toBe(GENRE_WORLD_GUARD_LINE);
  });

  it("Bible off: no Genre or World rules even when data has them", () => {
    const g = buildGenreWorldGuard({
      bibleEnabled: false,
      genre: "Fantasy",
      worldRules: "No firearms.",
    });
    expect(g).not.toContain("Fantasy");
    expect(g).not.toContain("No firearms.");
  });

  it("Bible on, block without them: includes Genre and capped World rules", () => {
    const long = "Magic costs blood. ".repeat(80);
    const g = buildGenreWorldGuard({
      bibleEnabled: true,
      genre: "Secondary-world fantasy",
      subgenre: "Grimdark",
      worldRules: long,
      bibleBlock: "",
    });
    expect(g).toContain("Genre: Secondary-world fantasy / Grimdark");
    const line = g.split("\n").find((l) => l.startsWith("World rules: "))!;
    expect(line.length - "World rules: ".length).toBeLessThanOrEqual(
      GUARD_WORLD_RULES_MAX_CHARS,
    );
  });

  it("Bible on, block already has Genre / World rules: no duplication", () => {
    const g = buildGenreWorldGuard({
      bibleEnabled: true,
      genre: "Fantasy",
      worldRules: "No firearms.",
      bibleBlock:
        "Context from Story Bible:\nWorld rules: No firearms.\nGenre: Fantasy",
    });
    expect(g).toBe(GENRE_WORLD_GUARD_LINE);
  });
});
