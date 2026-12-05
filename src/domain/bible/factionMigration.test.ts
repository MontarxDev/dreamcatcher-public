/**
 * Factions tab: World cards typed "Faction / organization" (how group names
 * were filed before the tab existed) become Faction cards when a Bible
 * loads. One-time, idempotent, no data loss; old data without factions loads.
 */
import { describe, expect, it } from "vitest";
import {
  emptyStoryBibleData,
  newEmptyFaction,
  parseBibleData,
} from "@/domain/bible/types";
import {
  factionTypeForName,
  hasLegacyFactionWorldCards,
  migrateFactionWorldCards,
} from "@/domain/bible/factionMigration";

const legacy = () => ({
  characters: [{ id: "c1", name: "Mara Voss", role: "Protagonist" }],
  world: {
    locations: [
      {
        id: "loc-guild",
        name: "Old Guild",
        aliases: ["the Guild"],
        notes: "Faction / organization — Controls the harbor charts",
        aiHiddenFields: ["notes"],
        referenceImageId: "img-1",
      },
      { id: "loc-port", name: "Port Ashen", notes: "harbor" },
      { id: "loc-crew", name: "Grey Lanterns", notes: "Faction / organization" },
    ],
    magicRules: "",
    timeline: "",
  },
});

describe("faction migration", () => {
  it("turns World cards typed Faction / organization into Faction cards (no data loss)", () => {
    const data = parseBibleData(JSON.stringify(legacy()));
    expect(data.world.locations.map((l) => l.id)).toEqual(["loc-port"]);
    expect(data.factions).toEqual([
      {
        id: "loc-guild",
        name: "Old Guild",
        aliases: ["the Guild"],
        type: "guild",
        description: "Controls the harbor charts",
        goals: "",
        memberIds: [],
        allyIds: [],
        rivalIds: [],
        referenceImageId: "img-1",
        aiHiddenFields: ["description"],
      },
      {
        id: "loc-crew",
        name: "Grey Lanterns",
        type: "",
        description: "",
        goals: "",
        memberIds: [],
        allyIds: [],
        rivalIds: [],
      },
    ]);
  });

  it("is idempotent", () => {
    const once = parseBibleData(JSON.stringify(legacy()));
    expect(parseBibleData(JSON.stringify(once))).toEqual(once);
    expect(migrateFactionWorldCards(once).moved).toBe(0);
  });

  it("counts moved cards and keeps other World cards untouched", () => {
    const raw = legacy();
    const base = { ...emptyStoryBibleData(), world: { ...emptyStoryBibleData().world, locations: raw.world.locations } };
    const out = migrateFactionWorldCards(base);
    expect(out.moved).toBe(2);
    expect(out.data.world.locations).toEqual([raw.world.locations[1]]);
  });

  it("never drops a World card whose id is already taken by a different faction", () => {
    const d = emptyStoryBibleData();
    d.factions = [newEmptyFaction({ id: "loc-guild", name: "Tidewardens" })];
    d.world.locations = [{ id: "loc-guild", name: "Old Guild", notes: "Faction / organization" }];
    const out = migrateFactionWorldCards(d);
    expect(out.data.factions.map((f) => f.name)).toEqual(["Tidewardens", "Old Guild"]);
    expect(out.data.factions[1]!.id).not.toBe("loc-guild");
    expect(out.data.world.locations).toEqual([]);
  });

  it("does not duplicate a faction that already has the same name", () => {
    const d = emptyStoryBibleData();
    d.factions = [newEmptyFaction({ id: "f1", name: "Old Guild", description: "" })];
    d.world.locations = [{ id: "loc-guild", name: "old guild", notes: "Faction / organization — charts" }];
    const out = migrateFactionWorldCards(d);
    expect(out.data.factions).toHaveLength(1);
    expect(out.data.factions[0]!.description).toBe("charts");
    expect(out.data.world.locations).toEqual([]);
  });

  it("loads old data_json without factions", () => {
    expect(parseBibleData(JSON.stringify({ characters: [] })).factions).toEqual([]);
    expect(emptyStoryBibleData().factions).toEqual([]);
  });

  it("detects legacy cards cheaply", () => {
    expect(hasLegacyFactionWorldCards(JSON.stringify(legacy()))).toBe(true);
    expect(hasLegacyFactionWorldCards(JSON.stringify(emptyStoryBibleData()))).toBe(false);
    expect(hasLegacyFactionWorldCards("not json")).toBe(false);
  });

  it("normalizes factions and prunes dangling member / ally / rival ids and self links", () => {
    const data = parseBibleData(
      JSON.stringify({
        characters: [{ id: "c1", name: "Mara" }],
        factions: [
          { id: "f1", name: "Iron Company", aliases: [" Irons ", "irons", ""], memberIds: ["c1", "c-gone"], allyIds: ["f2", "f1", "f-gone"], rivalIds: ["f2"] },
          { id: "f2", name: "Old Guild", type: "guild", aiHiddenFields: ["goals", 3] },
          { name: 42 },
          null,
        ],
      }),
    );
    expect(data.factions.map((f) => f.id)).toEqual(["f1", "f2"]);
    expect(data.factions[0]).toMatchObject({
      aliases: ["Irons"],
      type: "",
      memberIds: ["c1"],
      allyIds: ["f2"],
      // An ally can't also be a rival: ally wins, rival dropped.
      rivalIds: [],
    });
    expect(data.factions[1]).toMatchObject({ type: "guild", aiHiddenFields: ["goals"] });
  });

  it("guesses a type from the head noun", () => {
    expect(factionTypeForName("Iron Company")).toBe("company");
    expect(factionTypeForName("House Veyle")).toBe("house");
    expect(factionTypeForName("Order of the Heron")).toBe("order");
    expect(factionTypeForName("Harbor Council")).toBe("government");
    expect(factionTypeForName("Red Hand Gang")).toBe("gang");
    expect(factionTypeForName("Tidewardens")).toBe("");
  });
});
