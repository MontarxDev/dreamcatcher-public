import { describe, expect, it } from "vitest";
import {
  addFactionMember,
  factionRelation,
  removeFactionMember,
  setFactionRelation,
} from "@/domain/bible/factionLinks";
import {
  restoreBibleTrashItem,
  softDeleteCharacter,
  softDeleteFaction,
} from "@/domain/bible/bibleTrash";
import {
  emptyStoryBibleData,
  newEmptyCharacter,
  newEmptyFaction,
  type StoryBibleData,
} from "@/domain/bible/types";

function bible(): StoryBibleData {
  const d = emptyStoryBibleData();
  d.characters = [
    newEmptyCharacter({ id: "c-mara", name: "Mara Voss" }),
    newEmptyCharacter({ id: "c-tob", name: "Tobias Crane" }),
  ];
  d.factions = [
    newEmptyFaction({ id: "f-iron", name: "Iron Company" }),
    newEmptyFaction({ id: "f-guild", name: "Old Guild" }),
    newEmptyFaction({ id: "f-house", name: "House Veyle" }),
  ];
  return d;
}
const get = (d: StoryBibleData, id: string) => d.factions.find((f) => f.id === id)!;

describe("faction relations", () => {
  it("ally links are symmetric", () => {
    const d = setFactionRelation(bible(), "f-iron", "f-guild", "ally");
    expect(get(d, "f-iron").allyIds).toEqual(["f-guild"]);
    expect(get(d, "f-guild").allyIds).toEqual(["f-iron"]);
    expect(factionRelation(d, "f-guild", "f-iron")).toBe("ally");
  });

  it("ally and rival are exclusive; switching moves the link on both sides", () => {
    let d = setFactionRelation(bible(), "f-iron", "f-guild", "ally");
    d = setFactionRelation(d, "f-guild", "f-iron", "rival");
    expect(get(d, "f-iron").allyIds).toEqual([]);
    expect(get(d, "f-iron").rivalIds).toEqual(["f-guild"]);
    expect(get(d, "f-guild").rivalIds).toEqual(["f-iron"]);
    expect(factionRelation(d, "f-iron", "f-guild")).toBe("rival");
  });

  it("null removes the link on both sides; self links and unknown ids are ignored", () => {
    let d = setFactionRelation(bible(), "f-iron", "f-house", "rival");
    d = setFactionRelation(d, "f-house", "f-iron", null);
    expect(get(d, "f-iron").rivalIds).toEqual([]);
    expect(get(d, "f-house").rivalIds).toEqual([]);
    const same = bible();
    expect(setFactionRelation(same, "f-iron", "f-iron", "ally")).toBe(same);
    expect(setFactionRelation(same, "f-iron", "f-gone", "ally")).toBe(same);
  });

  it("adds and removes members (existing characters only, no duplicates)", () => {
    let d = addFactionMember(bible(), "f-iron", "c-mara");
    d = addFactionMember(d, "f-iron", "c-mara");
    d = addFactionMember(d, "f-iron", "c-gone");
    expect(get(d, "f-iron").memberIds).toEqual(["c-mara"]);
    d = removeFactionMember(d, "f-iron", "c-mara");
    expect(get(d, "f-iron").memberIds).toEqual([]);
  });
});

describe("faction trash", () => {
  it("soft-deletes a faction, drops links to it, and restores it from the bin", () => {
    let d = setFactionRelation(bible(), "f-iron", "f-guild", "ally");
    d = setFactionRelation(d, "f-house", "f-guild", "rival");
    const out = softDeleteFaction(d, "f-guild");
    expect(out.factions.map((f) => f.id)).toEqual(["f-iron", "f-house"]);
    expect(get(out, "f-iron").allyIds).toEqual([]);
    expect(get(out, "f-house").rivalIds).toEqual([]);
    expect(out.trash[0]).toMatchObject({ kind: "faction", title: "Old Guild" });
    const back = restoreBibleTrashItem(out, out.trash[0]!.id);
    expect(back.factions.map((f) => f.id)).toEqual(["f-iron", "f-house", "f-guild"]);
    expect(back.trash).toEqual([]);
    // Links come back on both sides.
    expect(get(back, "f-guild")).toMatchObject({ allyIds: ["f-iron"], rivalIds: ["f-house"] });
    expect(get(back, "f-iron").allyIds).toEqual(["f-guild"]);
    expect(get(back, "f-house").rivalIds).toEqual(["f-guild"]);
    // Links pointing at factions deleted meanwhile are not resurrected.
    const again = restoreBibleTrashItem(softDeleteFaction(out, "f-iron"), out.trash[0]!.id);
    expect(get(again, "f-guild").allyIds).toEqual([]);
  });

  it("unnamed factions get a readable bin title", () => {
    const d = bible();
    d.factions[0]!.name = "";
    d.factions[0]!.description = "Sellswords from the south\nmore";
    expect(softDeleteFaction(d, "f-iron").trash[0]!.title).toBe("Sellswords from the south");
  });

  it("deleting a character drops its faction memberships", () => {
    const d = addFactionMember(bible(), "f-iron", "c-mara");
    const out = softDeleteCharacter(d, "c-mara");
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(get(out.data, "f-iron").memberIds).toEqual([]);
  });

  it("restoring a deleted character brings back its faction memberships", () => {
    let d = addFactionMember(bible(), "f-iron", "c-mara");
    d = addFactionMember(d, "f-guild", "c-mara");
    const out = softDeleteCharacter(d, "c-mara");
    if (!out.ok) throw new Error("delete failed");
    expect(out.data.trash[0]).toMatchObject({ kind: "character", memberOf: ["f-iron", "f-guild"] });
    // A faction deleted meanwhile is not resurrected by the restore.
    const gone = softDeleteFaction(out.data, "f-guild");
    const charTrash = gone.trash.find((t) => t.kind === "character")!;
    const back = restoreBibleTrashItem(gone, charTrash.id);
    expect(back.characters.map((c) => c.id)).toContain("c-mara");
    expect(get(back, "f-iron").memberIds).toEqual(["c-mara"]);
    expect(back.factions.some((f) => f.id === "f-guild")).toBe(false);
  });
});
