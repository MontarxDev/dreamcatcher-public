import { describe, expect, it } from "vitest";
import {
  connectLocations,
  layoutAlongPath,
  normalizeNodePositions,
  placeNodesFromSuggestion,
  pruneOrphanEdges,
  removeNodeFromMap,
  syncLocationsOntoMap,
  upsertNode,
  WORLD_MAP_CANVAS,
} from "@/domain/worldmap/layout";
import { emptyProjectWorldMap } from "@/domain/worldmap/types";

const locs = [
  { id: "loc-a", name: "Forest", notes: "" },
  { id: "loc-b", name: "Castle", notes: "" },
  { id: "loc-c", name: "Harbor", notes: "" },
];

describe("worldmap layout", () => {
  it("syncs missing locations onto a ring", () => {
    let map = emptyProjectWorldMap();
    map = syncLocationsOntoMap(map, locs);
    expect(map.nodes).toHaveLength(3);
    expect(new Set(map.nodes.map((n) => n.locationId)).size).toBe(3);
    map = syncLocationsOntoMap(map, locs);
    expect(map.nodes).toHaveLength(3);
  });

  it("connects, fills empty labels, upgrades kind, and prunes orphans", () => {
    let map = syncLocationsOntoMap(emptyProjectWorldMap(), locs);
    map = connectLocations(map, "loc-a", "loc-b", "road", "2 days");
    expect(map.edges).toHaveLength(1);
    map = connectLocations(map, "loc-a", "loc-b", "sea");
    expect(map.edges).toHaveLength(1);
    expect(map.edges[0].kind).toBe("sea"); // upgrade from road
    expect(map.edges[0].label).toBe("2 days"); // keep existing how
    map = connectLocations(map, "loc-b", "loc-c", "portal");
    expect(map.edges).toHaveLength(2);
    map = connectLocations(map, "loc-b", "loc-c", "portal", "moon gate");
    expect(map.edges.find((e) => e.label === "moon gate")).toBeTruthy();
    map = pruneOrphanEdges(map, locs.slice(0, 1));
    expect(map.nodes).toHaveLength(1);
    expect(map.edges).toHaveLength(0);
  });

  it("upserts and removes nodes", () => {
    let map = emptyProjectWorldMap();
    map = upsertNode(map, "loc-a", 10, 20);
    map = upsertNode(map, "loc-a", 30, 40);
    expect(map.nodes).toEqual([{ locationId: "loc-a", x: 30, y: 40 }]);
    map = connectLocations(map, "loc-a", "loc-b");
    map = upsertNode(map, "loc-b", 0, 0);
    map = removeNodeFromMap(map, "loc-a");
    expect(map.nodes.map((n) => n.locationId)).toEqual(["loc-b"]);
    expect(map.edges).toHaveLength(0);
  });

  it("placeNodesFromSuggestion moves and adds nodes", () => {
    let map = emptyProjectWorldMap();
    map = placeNodesFromSuggestion(map, [
      { locationId: "loc-a", x: 100, y: 200 },
      { locationId: "loc-b", x: 300, y: 400 },
    ]);
    expect(map.nodes).toEqual([
      { locationId: "loc-a", x: 100, y: 200 },
      { locationId: "loc-b", x: 300, y: 400 },
    ]);
    map = placeNodesFromSuggestion(map, [
      { locationId: "loc-a", x: 50, y: 60 },
    ]);
    expect(map.nodes.find((n) => n.locationId === "loc-a")).toEqual({
      locationId: "loc-a",
      x: 50,
      y: 60,
    });
  });

  it("layoutAlongPath spreads ordered stops left-to-right", () => {
    let map = emptyProjectWorldMap();
    map = layoutAlongPath(map, ["loc-a", "loc-b", "loc-c"]);
    expect(map.nodes).toHaveLength(3);
    const a = map.nodes.find((n) => n.locationId === "loc-a")!;
    const b = map.nodes.find((n) => n.locationId === "loc-b")!;
    const c = map.nodes.find((n) => n.locationId === "loc-c")!;
    expect(a.x).toBeLessThan(b.x);
    expect(b.x).toBeLessThan(c.x);
    // Not all piled on one point
    const xs = new Set(map.nodes.map((n) => Math.round(n.x)));
    expect(xs.size).toBe(3);
  });

  it("normalizeNodePositions scales into canvas bounds", () => {
    let map = emptyProjectWorldMap();
    map = placeNodesFromSuggestion(map, [
      { locationId: "loc-a", x: -5000, y: -5000 },
      { locationId: "loc-b", x: 9000, y: 9000 },
    ]);
    map = normalizeNodePositions(map);
    for (const n of map.nodes) {
      expect(n.x).toBeGreaterThanOrEqual(WORLD_MAP_CANVAS.padding);
      expect(n.x).toBeLessThanOrEqual(
        WORLD_MAP_CANVAS.width - WORLD_MAP_CANVAS.padding,
      );
      expect(n.y).toBeGreaterThanOrEqual(WORLD_MAP_CANVAS.padding);
      expect(n.y).toBeLessThanOrEqual(
        WORLD_MAP_CANVAS.height - WORLD_MAP_CANVAS.padding,
      );
    }
    const a = map.nodes.find((n) => n.locationId === "loc-a")!;
    const b = map.nodes.find((n) => n.locationId === "loc-b")!;
    expect(a.x).toBeLessThan(b.x);
    expect(a.y).toBeLessThan(b.y);
  });
});
