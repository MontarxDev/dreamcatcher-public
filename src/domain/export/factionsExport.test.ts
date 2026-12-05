/** @vitest-environment happy-dom */
/** Factions survive project zip export/import; older archives still import. */
import { beforeEach, describe, expect, it } from "vitest";
import { buildProjectZipPayload, decodeProjectZip, encodeProjectZip } from "@/domain/export/buildProjectZip";
import { importedStoryBible } from "@/domain/export/exportImport";
import {
  emptyStoryBibleData,
  newEmptyCharacter,
  newEmptyFaction,
  type StoryBibleData,
} from "@/domain/bible/types";
import { useBibleStore } from "@/stores/bibleStore";

function withFactions(): StoryBibleData {
  const d = emptyStoryBibleData();
  d.characters.push(newEmptyCharacter({ id: "c-hook", name: "Captain Hook", role: "Supporting" }));
  d.factions.push(
    newEmptyFaction({
      id: "f-iron",
      name: "Iron Company",
      aliases: ["the Company"],
      type: "company",
      description: "Sellswords",
      goals: "Hold the pass",
      memberIds: ["c-hook"],
      rivalIds: ["f-guild"],
      aiHiddenFields: ["goals"],
    }),
    newEmptyFaction({ id: "f-guild", name: "Old Guild", type: "guild", rivalIds: ["f-iron"] }),
  );
  return d;
}

/** An export written before the Factions tab (no `factions`, group as a World card). */
function legacyData(): Record<string, unknown> {
  const d = emptyStoryBibleData() as unknown as Record<string, unknown>;
  delete d.factions;
  (d.world as { locations: unknown[] }).locations = [
    { id: "l-port", name: "Port Ashen", notes: "harbor" },
    { id: "l-guild", name: "Old Guild", notes: "Faction / organization — chartmakers", aliases: ["the Guild"] },
  ];
  return d;
}

const project = {
  id: "p1",
  name: "Test Novel",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
};
const payloadFor = (data: unknown) =>
  buildProjectZipPayload({
    project,
    documents: [],
    storyBible: { enabled: true, data: data as StoryBibleData },
    history: [],
    canvas: [],
    storyTools: { favorites: [], pinnedIds: [] },
  });

describe("project zip", () => {
  it("round-trips factions with links and hide-from-AI flags", () => {
    const { payload } = decodeProjectZip(encodeProjectZip(payloadFor(withFactions())));
    expect(importedStoryBible(payload).data.factions).toEqual(withFactions().factions);
  });

  it("an older archive without factions imports (World faction cards migrate, nothing lost)", () => {
    const { payload } = decodeProjectZip(encodeProjectZip(payloadFor(legacyData())));
    const data = importedStoryBible(payload).data;
    expect(data.world.locations.map((l) => l.name)).toEqual(["Port Ashen"]);
    expect(data.factions).toEqual([
      expect.objectContaining({ id: "l-guild", name: "Old Guild", aliases: ["the Guild"], description: "chartmakers", type: "guild" }),
    ]);
  });

  it("an archive with no factions key and no legacy cards gets an empty list", () => {
    const d = legacyData();
    (d.world as { locations: unknown[] }).locations = [];
    expect(importedStoryBible({ storyBible: { enabled: true, data: d as never } }).data.factions).toEqual([]);
  });
});

describe("Export JSON / Import (Bible dialog)", () => {
  beforeEach(async () => {
    localStorage.clear();
    await useBibleStore.getState().loadForProject(null);
    await useBibleStore.getState().loadForProject(`p-export-${Date.now()}-${Math.random()}`);
  });

  it("export contains factions and imports back identically", async () => {
    useBibleStore.getState().setData(withFactions());
    const json = useBibleStore.getState().exportJson();
    expect(JSON.parse(json).factions).toHaveLength(2);
    useBibleStore.getState().setData(emptyStoryBibleData());
    await useBibleStore.getState().importJson(json);
    expect(useBibleStore.getState().data.factions).toEqual(withFactions().factions);
  });

  it("an older export JSON without factions imports and migrates", async () => {
    await useBibleStore.getState().importJson(JSON.stringify(legacyData()));
    const data = useBibleStore.getState().data;
    expect(data.factions.map((f) => f.name)).toEqual(["Old Guild"]);
    expect(data.world.locations.map((l) => l.name)).toEqual(["Port Ashen"]);
  });

  it("a file that isn't a Story Bible export is refused and changes nothing", async () => {
    useBibleStore.getState().setData(withFactions());
    const before = useBibleStore.getState().data;
    await expect(useBibleStore.getState().importJson("not json {")).rejects.toThrow(
      /isn.t a Story Bible export/,
    );
    await expect(useBibleStore.getState().importJson('{"foo": 1}')).rejects.toThrow(
      /isn.t a Story Bible export/,
    );
    await expect(useBibleStore.getState().importJson("[1,2]")).rejects.toThrow();
    expect(useBibleStore.getState().data).toBe(before);
  });
});
