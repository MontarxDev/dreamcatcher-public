import { describe, expect, it } from "vitest";
import { resolveAliasExpansion } from "./aliasExpansion";

const bible = {
  characters: [
    { id: "c1", name: "Mara Voss", aliases: ["the Captain", "Mara"] },
    { id: "c2", name: "Tobin", aliases: [] },
    { id: "c3", name: "Seo-yeon O'Brien", aliases: ["Brien", "X"] },
  ],
  world: {
    locations: [
      { id: "l1", name: "Gilded Heron", aliases: ["the Heron"] },
      { id: "l2", name: "Old Harbor" },
      { id: "l3", name: "Ashfall", aliases: ["the Mill", "the Mill "] },
    ],
  },
};

describe("resolveAliasExpansion", () => {
  it("location name → its aliases", () => {
    expect(resolveAliasExpansion(bible, "Gilded Heron")).toEqual({
      entity: "location",
      id: "l1",
      name: "Gilded Heron",
      extraTerms: ["the Heron"],
    });
  });

  it("location alias → the name (and other aliases), via shared folding", () => {
    const r = resolveAliasExpansion(bible, "  THE   heron ");
    expect(r?.entity).toBe("location");
    expect(r?.id).toBe("l1");
    expect(r?.extraTerms).toEqual(["Gilded Heron"]);
  });

  it("character name/alias behaves the same way", () => {
    expect(resolveAliasExpansion(bible, "mara voss")?.extraTerms).toEqual([
      "the Captain",
      "Mara",
    ]);
    const viaAlias = resolveAliasExpansion(bible, "the captain");
    expect(viaAlias?.entity).toBe("character");
    expect(viaAlias?.extraTerms).toEqual(["Mara Voss", "Mara"]);
  });

  it("apostrophe variants fold like the shared name index", () => {
    expect(resolveAliasExpansion(bible, "Seo-yeon O’Brien")?.id).toBe("c3");
  });

  it("drops 1-char and duplicate (folded) names; excludes the typed term", () => {
    expect(resolveAliasExpansion(bible, "Seo-yeon O'Brien")?.extraTerms).toEqual([
      "Brien",
    ]);
    expect(resolveAliasExpansion(bible, "Ashfall")?.extraTerms).toEqual([
      "the Mill",
    ]);
  });

  it("null when the term is not exactly a Bible name/alias", () => {
    expect(resolveAliasExpansion(bible, "Heron")).toBeNull();
    expect(resolveAliasExpansion(bible, "Gilded")).toBeNull();
    expect(resolveAliasExpansion(bible, "")).toBeNull();
  });

  it("null when the entity has no other names", () => {
    expect(resolveAliasExpansion(bible, "Tobin")).toBeNull();
    expect(resolveAliasExpansion(bible, "Old Harbor")).toBeNull();
  });

  it("null when the term names two different entries (ambiguous)", () => {
    const amb = {
      characters: [{ id: "c1", name: "Raven", aliases: ["the Bird"] }],
      world: { locations: [{ id: "l1", name: "Raven", aliases: ["Raven Rock"] }] },
    };
    expect(resolveAliasExpansion(amb, "Raven")).toBeNull();
  });

  it("tolerates missing aliases/locations", () => {
    expect(
      resolveAliasExpansion({ characters: [], world: { locations: [] } }, "x"),
    ).toBeNull();
  });
});

describe("resolveAliasExpansion — derived title-free aliases (unified title rule)", () => {
  const titled = {
    characters: [
      { id: "c1", name: "Captain Hook", aliases: [] as string[] },
      { id: "c2", name: "Mr. Hale", aliases: [] as string[] },
      { id: "c3", name: "Mrs. Hale", aliases: ["Eleanor"] },
      { id: "c4", name: "Dr. Morrow", aliases: ["Morrow", "the Doctor"] },
    ],
    world: { locations: [{ id: "l1", name: "King Street", aliases: ["the Street"] }] },
  };

  it("bare surname resolves to the titled character and offers the full name", () => {
    expect(resolveAliasExpansion(titled, "hook")).toEqual({
      entity: "character",
      id: "c1",
      name: "Captain Hook",
      extraTerms: ["Captain Hook"],
    });
  });

  it("the titled name includes the derived bare form", () => {
    expect(resolveAliasExpansion(titled, "Captain Hook")?.extraTerms).toEqual(["Hook"]);
  });

  it("a bare form shared by two cards is ambiguous (hidden) and not offered", () => {
    expect(resolveAliasExpansion(titled, "Hale")).toBeNull();
    expect(resolveAliasExpansion(titled, "Mr. Hale")).toBeNull();
    expect(resolveAliasExpansion(titled, "Mrs. Hale")?.extraTerms).toEqual(["Eleanor"]);
  });

  it("a stored alias equal to the bare form is not listed twice", () => {
    expect(resolveAliasExpansion(titled, "Dr. Morrow")?.extraTerms).toEqual([
      "Morrow",
      "the Doctor",
    ]);
  });

  it("an explicit name/alias owns the bare form over a derived one", () => {
    const owned = {
      characters: [{ id: "c1", name: "Captain Hook", aliases: ["the Captain"] }],
      world: { locations: [{ id: "l1", name: "Hook", aliases: ["Hook Point"] }] },
    };
    expect(resolveAliasExpansion(owned, "Hook")?.id).toBe("l1");
    expect(resolveAliasExpansion(owned, "Captain Hook")?.extraTerms).toEqual([
      "the Captain",
    ]);
  });

  it("place names are never split into a title + bare form", () => {
    expect(resolveAliasExpansion(titled, "Street")).toBeNull();
    expect(resolveAliasExpansion(titled, "King Street")?.extraTerms).toEqual([
      "the Street",
    ]);
  });
});
