/** Faction cards keep the underline / hover behavior World cards had. */
import { describe, expect, it } from "vitest";
import { collectBibleEntityNames } from "@/domain/bible/bibleEntityMentions";
import { blurbForFaction, blurbForMatchedName } from "@/domain/bible/bibleHoverBlurb";
import { emptyStoryBibleData, newEmptyFaction } from "@/domain/bible/types";
import { resolveAliasExpansion } from "@/domain/findReplace/aliasExpansion";

function bible() {
  const d = emptyStoryBibleData();
  d.factions.push(
    newEmptyFaction({
      id: "f-iron",
      name: "Iron Company",
      aliases: ["the Company"],
      type: "company",
      description: "Sellswords from the north.",
    }),
  );
  return d;
}

describe("faction parity", () => {
  it("faction names and aliases are underlined like other Bible names", () => {
    expect(collectBibleEntityNames(bible())).toEqual(expect.arrayContaining(["Iron Company", "the Company"]));
  });

  it("hover shows a faction blurb", () => {
    expect(blurbForMatchedName(bible(), "iron company")).toBe("Faction (company) — Sellswords from the north.");
    expect(blurbForMatchedName(bible(), "The Company")).toBe("Faction (company) — Sellswords from the north.");
    expect(blurbForFaction(newEmptyFaction({ name: "X" }))).toBe("Faction in Story Bible");
    expect(blurbForFaction(newEmptyFaction({ name: "X", type: "guild" }))).toBe("Faction (guild)");
  });

  it("hover is local UI: it shows the description even when hidden from AI (as for other cards)", () => {
    const d = bible();
    d.factions[0]!.aiHiddenFields = ["description"];
    expect(blurbForMatchedName(d, "Iron Company")).toBe("Faction (company) — Sellswords from the north.");
  });

  it("Find & Replace alias expansion knows faction aliases", () => {
    expect(resolveAliasExpansion(bible(), "Iron Company")).toEqual({
      entity: "faction",
      id: "f-iron",
      name: "Iron Company",
      extraTerms: ["the Company"],
    });
  });
});
