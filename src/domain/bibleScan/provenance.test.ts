import { describe, expect, it } from "vitest";
import { newEmptyCharacter, parseBibleData, emptyStoryBibleData, newEmptyFaction } from "@/domain/bible/types";
import { cardFingerprint, parseSyncOrigin, stampSyncOrigin, unchangedSinceSync } from "@/domain/bibleScan/provenance";

describe("background-sync provenance", () => {
  const origin = { via: "background" as const, documentId: "d1", at: "2026-09-25T15:00:00.000Z", batchId: "b1" };

  it("fingerprint ignores id, provenance and empty defaults", () => {
    const c = newEmptyCharacter({ name: "Tobias Crane", role: "Supporting" });
    const same = { ...c, id: "other", portraitImageIds: [], aliases: [] };
    expect(cardFingerprint(same)).toBe(cardFingerprint(c));
    expect(cardFingerprint({ ...c, personality: "gruff" })).not.toBe(cardFingerprint(c));
  });

  it("stamped cards stay 'unchanged' through a save/load round trip, and not after an edit", () => {
    const data = emptyStoryBibleData();
    const c = stampSyncOrigin(newEmptyCharacter({ name: "Tobias Crane", role: "Supporting" }), origin);
    const f = stampSyncOrigin(newEmptyFaction({ name: "Iron Guild", type: "guild" }), origin);
    const loc = stampSyncOrigin({ id: "loc-1", name: "Gilded Heron", notes: "" }, origin);
    data.characters.push(c);
    data.factions.push(f);
    data.world.locations.push(loc);
    const back = parseBibleData(JSON.stringify(data));
    expect(back.characters[0]!.syncOrigin).toEqual(c.syncOrigin);
    expect(back.factions[0]!.syncOrigin).toEqual(f.syncOrigin);
    expect(back.world.locations[0]!.syncOrigin).toEqual(loc.syncOrigin);
    expect(unchangedSinceSync(back.characters[0]!)).toBe(true);
    expect(unchangedSinceSync(back.factions[0]!)).toBe(true);
    expect(unchangedSinceSync(back.world.locations[0]!)).toBe(true);
    expect(unchangedSinceSync({ ...back.characters[0]!, appearance: "tall" })).toBe(false);
    expect(unchangedSinceSync(newEmptyCharacter({ name: "Plain" }))).toBe(false);
  });

  it("malformed provenance is dropped on load", () => {
    expect(parseSyncOrigin({ via: "idle", batchId: "b", fp: "x" })).toBeNull();
    expect(parseSyncOrigin({ via: "background", batchId: "", fp: "x" })).toBeNull();
    expect(parseSyncOrigin(null)).toBeNull();
  });
});
