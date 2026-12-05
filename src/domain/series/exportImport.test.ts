import { describe, expect, it } from "vitest";
import {
  applySeriesImport,
  buildSeriesExportPayload,
  findSeriesCollision,
  parseSeriesExport,
  serializeSeriesExport,
  SERIES_EXPORT_FORMAT,
  SERIES_EXPORT_VERSION,
  suggestedSeriesExportFilename,
} from "@/domain/series/exportImport";
import {
  createEmptySeries,
  emptySeriesCodex,
  type SeriesRecord,
} from "@/domain/series/types";

function sampleSeries(overrides: Partial<SeriesRecord> = {}): SeriesRecord {
  const base = createEmptySeries("The Arc", {
    id: "series-arc",
    memberProjectIds: ["p1", "p2"],
  });
  return {
    ...base,
    codex: {
      ...emptySeriesCodex(),
      characters: [
        {
          id: "c1",
          name: "Ava",
          role: "Protagonist",
          species: "human",
          humanoidForm: true,
          personality: "Brave",
          appearance: "",
          relationshipLinks: [],
          alwaysInclude: true,
          protected: false,
          portraitImageIds: [],
        },
      ],
      world: {
        locations: [],
        magicRules: "soft magic",
        timeline: "year 1–3",
      },
    },
    timeline: [
      {
        id: "stl-1",
        title: "Book 1 start",
        summary: "Call to adventure",
        projectId: "p1",
        sortOrder: 0,
      },
    ],
    bookSynopses: { p1: "Opens on the isle" },
    injectCodex: true,
    injectPriorBooks: false,
    ...overrides,
  };
}

describe("series export/import", () => {
  it("serializes a series envelope without secrets fields", () => {
    const series = sampleSeries();
    const payload = buildSeriesExportPayload(series, {
      p1: "Book One",
      p2: "Book Two",
    });
    expect(payload.format).toBe(SERIES_EXPORT_FORMAT);
    expect(payload.version).toBe(SERIES_EXPORT_VERSION);
    expect(payload.series.name).toBe("The Arc");
    expect(payload.memberNames?.p1).toBe("Book One");

    const json = serializeSeriesExport(payload);
    expect(json).toContain("dreamcatcher.series");
    expect(json).not.toMatch(/api[_-]?key/i);
    expect(json).not.toContain("secrets.json");
    expect(json).toContain("Ava");
  });

  it("round-trips serialize → parse", () => {
    const series = sampleSeries();
    const json = serializeSeriesExport(buildSeriesExportPayload(series));
    const back = parseSeriesExport(json);
    expect(back.format).toBe(SERIES_EXPORT_FORMAT);
    expect(back.series.id).toBe("series-arc");
    expect(back.series.name).toBe("The Arc");
    expect(back.series.memberProjectIds).toEqual(["p1", "p2"]);
    expect(back.series.codex.characters[0]?.name).toBe("Ava");
    expect(back.series.codex.world.magicRules).toBe("soft magic");
    expect(back.series.timeline[0]?.title).toBe("Book 1 start");
    expect(back.series.bookSynopses.p1).toBe("Opens on the isle");
    expect(back.series.injectPriorBooks).toBe(false);
  });

  it("rejects invalid / non-series JSON", () => {
    expect(() => parseSeriesExport("{}")).toThrow(/series/i);
    expect(() =>
      parseSeriesExport(
        JSON.stringify({
          format: "dreamcatcher.project",
          version: 1,
          series: { name: "x" },
        }),
      ),
    ).toThrow(/format/i);
    expect(() =>
      parseSeriesExport(
        JSON.stringify({
          format: SERIES_EXPORT_FORMAT,
          version: 1,
          series: { id: "s", name: "" },
        }),
      ),
    ).toThrow(/name/i);
    expect(() => parseSeriesExport("not json")).toThrow();
  });

  it("normalizes partial series on parse via migrate", () => {
    const json = JSON.stringify({
      format: SERIES_EXPORT_FORMAT,
      version: 1,
      exportedAt: "2026-01-01T00:00:00.000Z",
      series: {
        id: "s9",
        name: "  Saga  ",
        codex: {
          characters: [{ id: "c", name: "Zed", role: "Protagonist" }],
        },
      },
    });
    const back = parseSeriesExport(json);
    expect(back.series.name).toBe("Saga");
    expect(back.series.injectCodex).toBe(true);
    expect(back.series.codex.characters[0]?.name).toBe("Zed");
  });

  it("detects no collision for fresh series", () => {
    const incoming = sampleSeries();
    expect(findSeriesCollision(incoming, {})).toBeNull();
  });

  it("detects collision by id", () => {
    const existing = sampleSeries({ name: "Old name" });
    const incoming = sampleSeries({ name: "New name" });
    const c = findSeriesCollision(incoming, { [existing.id]: existing });
    expect(c).not.toBeNull();
    expect(c!.reason).toBe("id");
    expect(c!.byId?.id).toBe(existing.id);
  });

  it("detects collision by case-insensitive name", () => {
    const existing = sampleSeries({ id: "other", name: "The Arc" });
    const incoming = sampleSeries({ id: "series-new", name: "the arc" });
    const c = findSeriesCollision(incoming, { [existing.id]: existing });
    expect(c).not.toBeNull();
    expect(c!.reason).toBe("name");
    expect(c!.byName?.id).toBe("other");
  });

  it("detects dual id+name collision on different series", () => {
    const byId = sampleSeries({ id: "series-arc", name: "Different" });
    const byName = sampleSeries({ id: "other", name: "The Arc" });
    const incoming = sampleSeries({ id: "series-arc", name: "The Arc" });
    const c = findSeriesCollision(incoming, {
      [byId.id]: byId,
      [byName.id]: byName,
    });
    expect(c).not.toBeNull();
    expect(c!.reason).toBe("both");
    expect(c!.byId?.id).toBe("series-arc");
    expect(c!.byName?.id).toBe("other");
  });

  it("apply create inserts series and maps free members", () => {
    const incoming = sampleSeries();
    const next = applySeriesImport(
      { seriesById: {}, projectToSeriesId: {} },
      incoming,
      { mode: "create" },
    );
    expect(next.seriesById[incoming.id]?.name).toBe("The Arc");
    expect(next.projectToSeriesId.p1).toBe(incoming.id);
    expect(next.projectToSeriesId.p2).toBe(incoming.id);
  });

  it("apply create does not steal members of another series", () => {
    const other = createEmptySeries("Other", {
      id: "s-other",
      memberProjectIds: ["p1"],
    });
    const incoming = sampleSeries();
    const next = applySeriesImport(
      {
        seriesById: { [other.id]: other },
        projectToSeriesId: { p1: other.id },
      },
      incoming,
      { mode: "create" },
    );
    expect(next.projectToSeriesId.p1).toBe(other.id);
    expect(next.projectToSeriesId.p2).toBe(incoming.id);
    expect(next.seriesById[incoming.id]?.memberProjectIds).toEqual(["p2"]);
  });

  it("apply replace overwrites target codex without silent second overwrite", () => {
    const existing = sampleSeries({
      name: "The Arc",
      codex: emptySeriesCodex(),
      injectPriorBooks: true,
    });
    const incoming = sampleSeries({
      name: "The Arc",
      injectPriorBooks: false,
    });
    const next = applySeriesImport(
      {
        seriesById: { [existing.id]: existing },
        projectToSeriesId: { p1: existing.id, p2: existing.id },
      },
      incoming,
      { mode: "replace", targetId: existing.id },
    );
    const rec = next.seriesById[existing.id]!;
    expect(rec.codex.characters[0]?.name).toBe("Ava");
    expect(rec.injectPriorBooks).toBe(false);
    expect(rec.timeline).toHaveLength(1);
  });

  it("apply replace on name collision keeps local id and drops dual name owner", () => {
    const local = sampleSeries({ id: "local-id", name: "The Arc" });
    const incoming = sampleSeries({
      id: "export-id",
      name: "The Arc",
    });
    const next = applySeriesImport(
      {
        seriesById: { [local.id]: local },
        projectToSeriesId: { p1: local.id },
      },
      incoming,
      { mode: "replace", targetId: local.id },
    );
    expect(next.seriesById["export-id"]).toBeUndefined();
    expect(next.seriesById["local-id"]?.codex.characters[0]?.name).toBe("Ava");
    expect(next.projectToSeriesId.p1).toBe("local-id");
  });

  it("apply replace with dual collision removes name-only series", () => {
    const byId = sampleSeries({ id: "series-arc", name: "Different" });
    const byName = sampleSeries({
      id: "name-owner",
      name: "The Arc",
      memberProjectIds: ["p3"],
    });
    const incoming = sampleSeries({ id: "series-arc", name: "The Arc" });
    const next = applySeriesImport(
      {
        seriesById: { [byId.id]: byId, [byName.id]: byName },
        projectToSeriesId: {
          p1: byId.id,
          p2: byId.id,
          p3: byName.id,
        },
      },
      incoming,
      {
        mode: "replace",
        targetId: byId.id,
        alsoRemoveIds: [byName.id],
      },
    );
    expect(next.seriesById["name-owner"]).toBeUndefined();
    expect(next.seriesById["series-arc"]?.name).toBe("The Arc");
    // p3 was only on removed series; may re-attach if in incoming members
    expect(next.projectToSeriesId.p3).toBeUndefined();
  });

  it("suggested filename sanitizes series name", () => {
    expect(suggestedSeriesExportFilename("My Cool / Series?")).toBe(
      "dreamcatcher-series-My_Cool_Series.json",
    );
  });
});
