import { describe, expect, it } from "vitest";
import { applySafeCreates } from "@/domain/bibleSync/applyPolicy";
import { emptyStoryBibleData, newEmptyCharacter, parseBibleData } from "@/domain/bible/types";
import { backgroundCards, latestBackgroundBatch, undoBackgroundBatch } from "@/domain/bibleScan/undoBatch";

function created() {
  const data = emptyStoryBibleData();
  data.characters = [newEmptyCharacter({ id: "char-mara", name: "Mara Voss", role: "Protagonist" })];
  const r = applySafeCreates(
    data,
    [
      { type: "create", entity: "character", role: "Supporting", name: "Tobias Crane" },
      { type: "create", entity: "faction", name: "Iron Guild" },
      { type: "create", entity: "location", name: "Gilded Heron" },
    ],
    { origin: { via: "background", documentId: "d1", batchId: "b1", at: "2026-09-25T10:00:00.000Z" } },
  );
  return r.data;
}

describe("Undo batch (background sync creates)", () => {
  it("lists background cards (unedited, survives a save/load round trip)", () => {
    const data = parseBibleData(JSON.stringify(created()));
    const cards = backgroundCards(data);
    expect(cards.map((c) => c.name).sort()).toEqual(["Gilded Heron", "Iron Guild", "Tobias Crane"]);
    expect(cards.every((c) => c.unedited)).toBe(true);
    expect(latestBackgroundBatch(data)!.batchId).toBe("b1");
  });

  it("moves only unedited cards to the Recycling Bin; edited ones and user cards stay", () => {
    const data = created();
    data.characters = data.characters.map((c) => (c.name === "Tobias Crane" ? { ...c, personality: "the user wrote this" } : c));
    data.factions = data.factions.map((f) => ({ ...f, memberIds: ["char-mara"] }));
    const r = undoBackgroundBatch(data, "b1");
    // The faction gained a member → edited → kept too.
    expect(r).toMatchObject({ removed: 1, kept: 2 });
    expect(r.data.world.locations.map((l) => l.name)).toEqual([]);
    expect(r.data.characters.map((c) => c.name).sort()).toEqual(["Mara Voss", "Tobias Crane"]);
    expect(r.data.trash.map((t) => t.title)).toContain("Gilded Heron");
  });

  it("prunes faction links of removed cards", () => {
    const data = created();
    const tobias = data.characters.find((c) => c.name === "Tobias Crane")!;
    data.factions = [...data.factions, { ...data.factions[0]!, id: "fac-user", name: "User Faction", memberIds: [tobias.id], syncOrigin: undefined }];
    const r = undoBackgroundBatch(data, "b1");
    expect(r.data.characters.some((c) => c.id === tobias.id)).toBe(false);
    expect(r.data.factions.find((f) => f.id === "fac-user")!.memberIds).toEqual([]);
  });
});
