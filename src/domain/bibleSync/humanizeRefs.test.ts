import { describe, expect, it } from "vitest";
import {
  emptyStoryBibleData,
  newEmptyCharacter,
  newEmptyFaction,
} from "@/domain/bible/types";
import { buildBibleSyncSeed, humanizeSyncRefs } from "@/domain/bibleSync/chapterSync";

function fixture() {
  const d = emptyStoryBibleData();
  d.characters.push(newEmptyCharacter({ id: "c-a", name: "Elias Varga" }));
  d.characters.push(newEmptyCharacter({ id: "c-b", name: "Orsk Thorne" }));
  d.world.locations.push({ id: "l-a", name: "Harrow Bay", notes: "" });
  d.world.locations.push({ id: "l-b", name: "Sunder Reef", notes: "" });
  d.factions.push(newEmptyFaction({ id: "f-a", name: "Tide Guild" }));
  d.factions.push(newEmptyFaction({ id: "f-b", name: "Order of the Quiet Lamp" }));
  return d;
}

describe("humanizeSyncRefs", () => {
  it("replaces prompt refs (C#/L#/F#) in 'other' reasons with the card names", () => {
    const d = fixture();
    const { refs } = buildBibleSyncSeed(d);
    const out = humanizeSyncRefs(
      [
        { type: "other", reason: "F2 monks keep old beacons; L2 creeps north yearly" },
        { type: "other", reason: "C2 offered money to falsify measurements of L2." },
      ],
      refs,
      d,
    );
    expect(out[0]).toEqual({
      type: "other",
      reason: "Order of the Quiet Lamp monks keep old beacons; Sunder Reef creeps north yearly",
    });
    expect(out[1]).toEqual({
      type: "other",
      reason: "Orsk Thorne offered money to falsify measurements of Sunder Reef.",
    });
  });

  it("leaves unknown refs, words and non-'other' actions untouched", () => {
    const d = fixture();
    const { refs } = buildBibleSyncSeed(d);
    const upd = { type: "update" as const, entity: "faction" as const, id: "F1", patch: {} };
    const out = humanizeSyncRefs(
      [{ type: "other", reason: "C9 and F7 unknown; CF1 and L2x stay; C1's dog" }, upd],
      refs,
      d,
    );
    expect(out[0]).toEqual({
      type: "other",
      reason: "C9 and F7 unknown; CF1 and L2x stay; Elias Varga's dog",
    });
    expect(out[1]).toBe(upd);
  });
});
