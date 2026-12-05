import { describe, expect, it } from "vitest";
import { emptyProjectWorldMap } from "@/domain/worldmap/types";
import {
  applyArrangeSuggestion,
  applyJourneySuggestion,
  applyLayoutSuggestion,
  coerceEdgeKind,
  extractJsonObject,
  formatEdgeLabel,
  normalizeEdgeSuggestion,
  parseJourneySuggestion,
  parseLayoutSuggestion,
} from "@/domain/worldmap/parseWorldMapAi";

const locs = [
  { id: "loc-a", name: "Forest", notes: "trees" },
  { id: "loc-b", name: "Castle", notes: "keep" },
  { id: "loc-c", name: "Harbor", notes: "ships" },
];

describe("extractJsonObject", () => {
  it("parses raw JSON", () => {
    const o = extractJsonObject('{"summary":"ok","nodes":[]}');
    expect(o).toEqual({ summary: "ok", nodes: [] });
  });

  it("parses fenced JSON", () => {
    const o = extractJsonObject(`Here you go:\n\`\`\`json\n{"title":"T","stops":["A","B"]}\n\`\`\``);
    expect(o).toEqual({ title: "T", stops: ["A", "B"] });
  });

  it("extracts object from surrounding prose", () => {
    const o = extractJsonObject('Note: {"nodes":[{"name":"Forest","x":1,"y":2}]} end');
    expect(o).toMatchObject({ nodes: [{ name: "Forest", x: 1, y: 2 }] });
  });
});

describe("formatEdgeLabel / normalizeEdgeSuggestion", () => {
  it("formats kind · how", () => {
    expect(formatEdgeLabel("sea", "coastal ferry")).toBe("sea · coastal ferry");
    expect(formatEdgeLabel("road")).toBe("road");
    expect(formatEdgeLabel("road", "road")).toBe("road");
  });

  it("requires how for other; defaults for road/sea/portal", () => {
    expect(
      normalizeEdgeSuggestion({
        from: "A",
        to: "B",
        kind: "other",
      }),
    ).toBeNull();
    expect(
      normalizeEdgeSuggestion({
        from: "A",
        to: "B",
        kind: "other",
        how: "shadow-walk",
      }),
    ).toEqual({
      from: "A",
      to: "B",
      kind: "other",
      label: "shadow-walk",
    });
    expect(
      normalizeEdgeSuggestion({ from: "A", to: "B", kind: "road" })?.label,
    ).toBe("overland travel");
  });

  it("accepts how synonyms and free-text kinds", () => {
    expect(
      normalizeEdgeSuggestion({
        from: "Harbor",
        to: "Isle",
        kind: "ferry",
      }),
    ).toMatchObject({ kind: "sea", label: "ferry" });
    expect(
      normalizeEdgeSuggestion({
        from: "A",
        to: "B",
        kind: "portal",
        via: "moon gate",
      })?.label,
    ).toBe("moon gate");
    expect(coerceEdgeKind("ship route")).toBe("sea");
  });
});

describe("parseLayoutSuggestion", () => {
  it("parses nodes and edges with how", () => {
    const s = parseLayoutSuggestion(
      JSON.stringify({
        summary: "north coast",
        nodes: [
          { name: "Forest", x: 100, y: 200 },
          { name: "Castle", x: 400, y: 300 },
        ],
        edges: [
          { from: "Forest", to: "Castle", kind: "road", how: "King's Highway" },
        ],
      }),
    );
    expect(s).not.toBeNull();
    expect(s!.nodes).toHaveLength(2);
    expect(s!.edges[0].kind).toBe("road");
    expect(s!.edges[0].label).toBe("King's Highway");
    expect(s!.summary).toBe("north coast");
  });

  it("drops other edges without how", () => {
    const s = parseLayoutSuggestion(
      JSON.stringify({
        edges: [
          { from: "Forest", to: "Castle", kind: "other" },
          { from: "Harbor", to: "Forest", kind: "sea", how: "fishing boat" },
        ],
      }),
    );
    expect(s).not.toBeNull();
    expect(s!.edges).toHaveLength(1);
    expect(s!.edges[0].label).toBe("fishing boat");
  });

  it("returns null without nodes or edges", () => {
    expect(parseLayoutSuggestion('{"summary":"only"}')).toBeNull();
  });
});

describe("parseJourneySuggestion", () => {
  it("parses stops and defaults layoutAlongPath", () => {
    const s = parseJourneySuggestion(
      JSON.stringify({
        title: "Quest",
        stops: ["Harbor", "Forest", "Castle"],
      }),
    );
    expect(s).not.toBeNull();
    expect(s!.stops).toEqual(["Harbor", "Forest", "Castle"]);
    expect(s!.layoutAlongPath).toBe(true);
  });
});

describe("applyLayoutSuggestion", () => {
  it("moves pins and connects matched names", () => {
    const map = emptyProjectWorldMap();
    const result = applyLayoutSuggestion(map, locs, {
      summary: "geo",
      nodes: [
        { name: "Forest", x: 10, y: 10 },
        { name: "Castle", x: 1000, y: 800 },
        { name: "Atlantis", x: 50, y: 50 },
      ],
      edges: [
        { from: "Forest", to: "Castle", kind: "road" },
        { from: "Forest", to: "Castle", kind: "sea" }, // dedupe undirected
      ],
    });
    expect(result.moved).toBe(2);
    // Two edge ops on same pair: create then enrich/upgrade (still one edge)
    expect(result.connected).toBe(2);
    expect(result.skipped).toContain("Atlantis");
    expect(result.map.nodes).toHaveLength(2);
    expect(result.map.edges).toHaveLength(1);
    expect(result.map.edges[0].kind).toBe("sea");
    expect(result.map.edges[0].label).toBeTruthy();
    // Normalized into canvas
    for (const n of result.map.nodes) {
      expect(n.x).toBeGreaterThan(0);
      expect(n.y).toBeGreaterThan(0);
    }
  });
});

describe("applyJourneySuggestion", () => {
  it("creates journey, path edges with travel how, and spreads stops", () => {
    const map = emptyProjectWorldMap();
    const result = applyJourneySuggestion(map, locs, {
      title: "The road",
      stops: ["Harbor", "Forest", "Castle"],
      edges: [],
      layoutAlongPath: true,
    });
    expect(result.journeyApplied).toBe(true);
    expect(result.connected).toBe(2);
    expect(result.moved).toBe(3);
    expect(result.map.journeys).toHaveLength(1);
    expect(result.map.journeys[0].stopLocationIds).toEqual([
      "loc-c",
      "loc-a",
      "loc-b",
    ]);
    // Fallback chain always carries a how label (not bare road)
    for (const e of result.map.edges) {
      expect(e.label).toBeTruthy();
    }
    const xs = result.map.nodes.map((n) => n.x);
    expect(Math.min(...xs)).toBeLessThan(Math.max(...xs));
  });

  it("applies rich how labels from AI edges", () => {
    const result = applyJourneySuggestion(emptyProjectWorldMap(), locs, {
      title: "Quest",
      stops: ["Harbor", "Castle"],
      edges: [
        {
          from: "Harbor",
          to: "Castle",
          kind: "other",
          label: "sky-whale",
        },
      ],
      layoutAlongPath: false,
    });
    expect(result.map.edges).toHaveLength(1);
    expect(result.map.edges[0].kind).toBe("other");
    expect(result.map.edges[0].label).toBe("sky-whale");
  });
});

describe("applyArrangeSuggestion", () => {
  it("applies nodes+edges from text JSON", () => {
    const text = JSON.stringify({
      summary: "arranged",
      nodes: [
        { name: "Harbor", x: 0, y: 0 },
        { name: "Forest", x: 500, y: 100 },
        { name: "Castle", x: 1000, y: 200 },
      ],
      edges: [
        { from: "Harbor", to: "Forest", kind: "sea" },
        { from: "Forest", to: "Castle", kind: "road" },
      ],
      title: "Sea then land",
      stops: ["Harbor", "Forest", "Castle"],
    });
    const result = applyArrangeSuggestion(emptyProjectWorldMap(), locs, text);
    expect(result.moved).toBeGreaterThanOrEqual(3);
    expect(result.connected).toBeGreaterThanOrEqual(2);
    expect(result.journeyApplied).toBe(true);
  });
});
