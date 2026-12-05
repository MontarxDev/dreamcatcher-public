import { describe, expect, it } from "vitest";
import { parseRelatedWords } from "@/domain/history/relatedWords";

describe("parseRelatedWords", () => {
  it("splits the live-test comma list into single picks", () => {
    expect(
      parseRelatedWords(
        "wary captain, salt-veined mariner, chart-wary skipper, fog-scarred commander, veteran watch-keeper",
      ),
    ).toEqual([
      "wary captain",
      "salt-veined mariner",
      "chart-wary skipper",
      "fog-scarred commander",
      "veteran watch-keeper",
    ]);
  });

  it("handles bullets, numbering, newlines, quotes and dedupes", () => {
    expect(
      parseRelatedWords('1. "gleaming"\n2. Shining;\n- lustrous\n• gleaming\n* radiant.'),
    ).toEqual(["gleaming", "Shining", "lustrous", "radiant"]);
  });

  it("strips a leading label line", () => {
    expect(parseRelatedWords("Synonyms: bright, vivid")).toEqual(["bright", "vivid"]);
  });

  it("returns [] for prose (not a word list)", () => {
    expect(
      parseRelatedWords(
        "The captain, who had sailed these waters for twenty long years, did not like being told anything at all about the sea.",
      ),
    ).toEqual([]);
    expect(parseRelatedWords("")).toEqual([]);
  });
});
