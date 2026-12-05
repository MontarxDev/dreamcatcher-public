/** @vitest-environment happy-dom */
/**
 * Factions tab: the one-time World → Factions migration is written back once
 * when a Bible loads (never through the crash-journal save) and announced once.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bibleApi } from "@/domain/bible/api";
import { emptyStoryBibleData } from "@/domain/bible/types";
import { useBibleStore } from "@/stores/bibleStore";
import { useToastStore } from "@/stores/toastStore";

let n = 0;
const newProjectId = () => `bible-faction-mig-${++n}-${Date.now()}`;

function legacyJson(): string {
  const d = emptyStoryBibleData() as unknown as Record<string, unknown>;
  delete d.factions; // an older Bible, written before the Factions tab
  (d.world as { locations: unknown[] }).locations = [
    { id: "loc-1", name: "Harbor", notes: "A port town." },
    {
      id: "loc-2",
      name: "Iron Company",
      aliases: ["the Company"],
      notes: "Faction / organization — Sellswords from the north.",
    },
  ];
  return JSON.stringify(d);
}

beforeEach(async () => {
  localStorage.clear();
  useToastStore.setState({ toasts: [] });
  await useBibleStore.getState().loadForProject(null);
});
afterEach(() => vi.restoreAllMocks());

describe("World → Factions write-back on load", () => {
  it("saves the migrated Bible once, announces it once, and keeps other World cards", async () => {
    const p = newProjectId();
    await bibleApi.saveStoryBible(p, true, JSON.parse(legacyJson()));
    const save = vi.spyOn(bibleApi, "saveStoryBible");

    await useBibleStore.getState().loadForProject(p);
    const data = useBibleStore.getState().data;
    expect(data.world.locations.map((l) => l.name)).toEqual(["Harbor"]);
    expect(data.factions).toEqual([
      expect.objectContaining({
        id: "loc-2",
        name: "Iron Company",
        aliases: ["the Company"],
        description: "Sellswords from the north.",
        type: "company",
      }),
    ]);
    expect(save).toHaveBeenCalledTimes(1);
    const toasts = useToastStore.getState().toasts.map((t) => t.message);
    expect(toasts).toContain("Moved 1 faction card from World to the new Factions tab.");

    const stored = JSON.parse((await bibleApi.getStoryBible(p)).dataJson);
    expect(stored.factions.map((f: { name: string }) => f.name)).toEqual(["Iron Company"]);

    // Second load: already migrated — no save, no toast.
    useToastStore.setState({ toasts: [] });
    save.mockClear();
    await useBibleStore.getState().loadForProject(null);
    await useBibleStore.getState().loadForProject(p);
    expect(save).not.toHaveBeenCalled();
    expect(useToastStore.getState().toasts).toEqual([]);
    expect(useBibleStore.getState().data.factions).toHaveLength(1);
  });

  it("an older Bible without factions and without legacy cards loads without a save", async () => {
    const p = newProjectId();
    const d = emptyStoryBibleData() as unknown as Record<string, unknown>;
    delete d.factions;
    await bibleApi.saveStoryBible(p, true, d as never);
    const save = vi.spyOn(bibleApi, "saveStoryBible");
    await useBibleStore.getState().loadForProject(p);
    expect(useBibleStore.getState().data.factions).toEqual([]);
    expect(save).not.toHaveBeenCalled();
  });
});
