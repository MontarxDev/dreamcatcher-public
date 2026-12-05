import { describe, expect, it } from "vitest";
import {
  createEmptySeries,
  migrateLegacyByProject,
  migrateSeriesRecord,
} from "@/domain/series/types";

describe("migrateLegacyByProject", () => {
  it("groups projects by series name into shared entities", () => {
    const { seriesById, projectToSeriesId } = migrateLegacyByProject({
      p1: "The Arc",
      p2: "The Arc",
      p3: "Other",
      p4: "  ",
    });
    expect(Object.keys(seriesById)).toHaveLength(2);
    expect(projectToSeriesId.p1).toBe(projectToSeriesId.p2);
    expect(projectToSeriesId.p3).toBeTruthy();
    expect(projectToSeriesId.p4).toBeUndefined();
    const arc = seriesById[projectToSeriesId.p1!]!;
    expect(arc.name).toBe("The Arc");
    expect(arc.memberProjectIds).toEqual(["p1", "p2"]);
    expect(arc.injectCodex).toBe(true);
  });
});

describe("migrateSeriesRecord", () => {
  it("normalizes partial records", () => {
    const r = migrateSeriesRecord({
      id: "s1",
      name: "  Saga  ",
      memberProjectIds: ["a"],
      injectCodex: false,
      codex: {
        characters: [{ id: "c1", name: "Zed", role: "Protagonist" }],
        world: { locations: [{ name: "Isle" }], magicRules: "runes" },
      },
    });
    expect(r?.name).toBe("Saga");
    expect(r?.injectCodex).toBe(false);
    expect(r?.codex.characters[0]?.name).toBe("Zed");
    expect(r?.codex.world.locations[0]?.name).toBe("Isle");
  });

  it("createEmptySeries defaults inject flags on", () => {
    const s = createEmptySeries("X");
    expect(s.injectCodex).toBe(true);
    expect(s.injectPriorBooks).toBe(true);
    expect(s.codex.characters).toEqual([]);
  });
});
