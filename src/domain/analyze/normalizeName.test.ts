import { describe, expect, it } from "vitest";
import {
  fillOrAppend,
  matchName,
  nameSimilarity,
  normalizeName,
  textContains,
} from "@/domain/analyze/normalizeName";

describe("normalizeName / matchName", () => {
  it("normalizes case and spaces", () => {
    expect(normalizeName("  Ada   Lovelace ")).toBe("ada lovelace");
  });

  it("matches exact and alias", () => {
    const cands = [
      { id: "1", name: "Ada Lovelace", aliases: ["Ada"] },
      { id: "2", name: "Charles Babbage" },
    ];
    expect(matchName("ada", cands)?.id).toBe("1");
    expect(matchName("Charles Babbage", cands)?.id).toBe("2");
  });

  it("fuzzy matches close names on longer strings", () => {
    const cands = [{ id: "1", name: "Christopher Robin" }];
    // one-letter typo on longer name clears 0.92
    expect(matchName("Christophr Robin", cands)?.id).toBe("1");
    expect(nameSimilarity("Christopher Robin", "Christophr Robin")).toBeGreaterThanOrEqual(
      0.92,
    );
  });

  it("fillOrAppend respects containment", () => {
    expect(fillOrAppend("", "brave")).toBe("brave");
    expect(fillOrAppend("brave", "brave")).toBe("brave");
    expect(fillOrAppend("brave", "witty")).toBe("brave\n\nwitty");
    expect(textContains("brave witty", "witty")).toBe(true);
  });

  it("textContains ignores light punctuation and extra whitespace", () => {
    expect(textContains("brilliant.", "brilliant")).toBe(true);
    expect(textContains("dark   hair", "dark hair")).toBe(true);
    expect(textContains("Foggy streets of London", "foggy streets")).toBe(true);
  });
});
