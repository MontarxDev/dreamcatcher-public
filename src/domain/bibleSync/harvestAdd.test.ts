/** @vitest-environment happy-dom */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/domain/bible/api", () => ({
  bibleApi: {
    saveStoryBible: vi.fn(async () => undefined),
    getStoryBible: vi.fn(),
    parse: vi.fn(),
  },
}));

import {
  emptyStoryBibleData,
  newEmptyCharacter,
  type StoryBibleData,
} from "@/domain/bible/types";
import {
  addHarvestCandidateToBible,
  planHarvestAdd,
  unlistedHarvestCandidates,
} from "@/domain/bibleSync/harvestAdd";
import { useBibleStore } from "@/stores/bibleStore";

function bible(): StoryBibleData {
  const d = emptyStoryBibleData();
  d.characters.push(
    newEmptyCharacter({ id: "c-mara", name: "Mara Voss", role: "Protagonist" }),
  );
  d.world.locations.push({ id: "l-ash", name: "Ashfall", notes: "" });
  return d;
}

describe("planHarvestAdd (same policy as auto-create)", () => {
  it("adds a new name as a Supporting character", () => {
    const out = planHarvestAdd(bible(), { name: "Tobias", kind: "character" });
    expect(out.status).toBe("added");
    if (out.status !== "added") return;
    const c = out.data.characters.find((x) => x.name === "Tobias");
    expect(c?.role).toBe("Supporting");
    expect(out.data.characters).toHaveLength(2);
    expect(out.message).toMatch(/Supporting/);
  });

  it("adds a place candidate as a location", () => {
    const out = planHarvestAdd(bible(), { name: "Rivermark", kind: "location" });
    expect(out.status).toBe("added");
    if (out.status !== "added") return;
    expect(out.entity).toBe("location");
    expect(out.data.world.locations.map((l) => l.name)).toContain("Rivermark");
  });

  it("refuses an exact duplicate (case/accent-insensitive)", () => {
    const data = bible();
    const out = planHarvestAdd(data, { name: "ashfall", kind: "location" });
    expect(out.status).toBe("collision");
    if (out.status !== "collision") return;
    expect(out.matchNames).toEqual(["Ashfall"]);
  });

  it("refuses a fragment of an existing name", () => {
    const out = planHarvestAdd(bible(), { name: "Mara", kind: "character" });
    expect(out.status).toBe("collision");
    if (out.status !== "collision") return;
    expect(out.matchNames).toEqual(["Mara Voss"]);
    expect(out.message).toMatch(/Mara Voss/);
  });

  it("refuses an alias hit", () => {
    const data = bible();
    data.characters[0]!.aliases = ["Red"];
    expect(planHarvestAdd(data, { name: "Red", kind: "character" }).status).toBe(
      "collision",
    );
  });

  it("refuses a series Codex name", () => {
    const out = planHarvestAdd(
      bible(),
      { name: "Queen Isolde", kind: "character" },
      {
        knownExtra: [
          { characters: [{ id: "series:q", name: "Queen Isolde" }], locations: [] },
        ],
      },
    );
    expect(out.status).toBe("collision");
    if (out.status !== "collision") return;
    expect(out.matchNames).toEqual(["Queen Isolde"]);
  });

  it("rejects non-names without creating", () => {
    const out = planHarvestAdd(bible(), { name: "!!!", kind: "character" });
    expect(out.status).not.toBe("added");
  });

  it("M10: hides chips that are fragments of Bible names, keeps a person inside a place name", () => {
    const d = bible();
    d.world.locations.push({ id: "l-vic", name: "Victoria Station", notes: "" });
    expect(
      unlistedHarvestCandidates(d, [
        { name: "Mara", kind: "character" },
        { name: "Voss", kind: "character" },
        { name: "Victoria", kind: "character" },
        { name: "Tobias", kind: "character" },
      ]).map((c) => c.name),
    ).toEqual(["Victoria", "Tobias"]);
  });

  it("filters chips already in the Bible", () => {
    expect(
      unlistedHarvestCandidates(bible(), [
        { name: "Ashfall", kind: "location" },
        { name: "Tobias", kind: "character" },
      ]).map((c) => c.name),
    ).toEqual(["Tobias"]);
  });
});

describe("addHarvestCandidateToBible (live store)", () => {
  beforeEach(() => {
    useBibleStore.setState({
      projectId: "p1",
      hydrated: true,
      enabled: true,
      data: bible(),
    });
  });

  it("writes the create into the live Bible", () => {
    const out = addHarvestCandidateToBible({ name: "Tobias", kind: "character" });
    expect(out.status).toBe("added");
    expect(useBibleStore.getState().data.characters.map((c) => c.name)).toContain(
      "Tobias",
    );
  });

  it("uses live state at click time: a name added meanwhile collides", () => {
    const live = useBibleStore.getState();
    live.setData({
      ...live.data,
      characters: [...live.data.characters, newEmptyCharacter({ name: "Tobias Crane" })],
    });
    const before = useBibleStore.getState().data;
    const out = addHarvestCandidateToBible({ name: "Tobias", kind: "character" });
    expect(out.status).toBe("collision");
    expect(useBibleStore.getState().data).toBe(before);
  });

  it("refuses a chip from another project", () => {
    const out = addHarvestCandidateToBible(
      { name: "Tobias", kind: "character" },
      { projectId: "p2" },
    );
    expect(out.status).toBe("unavailable");
    expect(useBibleStore.getState().data.characters).toHaveLength(1);
  });

  it("refuses while the Story Bible is switched off", () => {
    useBibleStore.setState({ enabled: false });
    const out = addHarvestCandidateToBible({ name: "Tobias", kind: "character" });
    expect(out.status).toBe("unavailable");
    expect(useBibleStore.getState().data.characters).toHaveLength(1);
  });
});

describe("planHarvestAdd: common words (PR40 M1)", () => {
  it("refuses a sentence-start common word like “Much” (no card created)", () => {
    const data = emptyStoryBibleData();
    const out = planHarvestAdd(data, { name: "Much", kind: "character" });
    expect(out.status).toBe("invalid");
    expect(out.message).toMatch(/doesn’t look like a name/);
  });
});
