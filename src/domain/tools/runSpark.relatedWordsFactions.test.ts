/** @vitest-environment happy-dom */
/** Related Words keeps faction names nearby (spelling, not synonyms), like other story names. */
import { describe, expect, it } from "vitest";
import { emptyStoryBibleData, newEmptyFaction } from "@/domain/bible/types";
import { relatedWordsBible } from "@/domain/tools/runSpark";

describe("relatedWordsBible factions", () => {
  it("lists a faction named (or aliased) in the lookback, with a chiclet", () => {
    const d = emptyStoryBibleData();
    d.factions.push(
      newEmptyFaction({ id: "f-iron", name: "Iron Company", aliases: ["the Company"] }),
      newEmptyFaction({ id: "f-heron", name: "Order of the Heron" }),
    );
    const res = relatedWordsBible("The Company rode out at dawn.", d);
    expect(res.block).toContain("Story names nearby (keep spelling; not synonyms): Iron Company");
    expect(res.block).not.toContain("Heron");
    expect(res.chiclets).toEqual([{ id: "faction:f-iron", label: "Iron Company", kind: "faction" }]);
  });
});
