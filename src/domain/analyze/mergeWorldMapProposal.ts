import { matchName, normalizeName } from "@/domain/analyze/normalizeName";
import type {
  MapEdgePayload,
  MapJourneyPayload,
  ProposalRow,
} from "@/domain/analyze/types";
import type { BibleLocation } from "@/domain/bible/types";
import { syncLocationsOntoMap } from "@/domain/worldmap/layout";
import {
  newEdgeId,
  newJourneyId,
  type ProjectWorldMap,
  type WorldMapEdge,
  type WorldMapJourney,
} from "@/domain/worldmap/types";

function locIdByName(
  name: string,
  locations: BibleLocation[],
): string | null {
  const m = matchName(
    name,
    locations.map((l) => ({ id: l.id, name: l.name })),
  );
  return m?.id ?? null;
}

function edgesEqual(a: WorldMapEdge, b: WorldMapEdge): boolean {
  return (
    a.kind === b.kind &&
    ((a.sourceLocationId === b.sourceLocationId &&
      a.targetLocationId === b.targetLocationId) ||
      (a.sourceLocationId === b.targetLocationId &&
        a.targetLocationId === b.sourceLocationId))
  );
}

export type MergeWorldMapResult = {
  map: ProjectWorldMap;
  /**
   * Always empty — Bible locations are never silently auto-created for map
   * endpoints. Missing endpoints must come from selected location proposal rows
   * (or already exist in the Bible).
   */
  addedLocations: BibleLocation[];
  /** Map edge rows skipped because an endpoint was missing from the Bible. */
  skippedEdges: number;
  /** Journey stops skipped because the location was missing from the Bible. */
  skippedJourneyStops: number;
};

/**
 * Sync Bible locations onto map, then merge selected edges/journeys by name.
 *
 * Trust: only resolves endpoints that already exist in `locationsIn`.
 * Does NOT silently inject placeholder Bible locations — prefer explicit
 * location create proposal rows (see buildProposalFromMemory map endpoints).
 */
export function mergeWorldMapProposal(
  mapIn: ProjectWorldMap,
  locationsIn: BibleLocation[],
  rows: ProposalRow[],
): ProjectWorldMap {
  return mergeWorldMapProposalDetailed(mapIn, locationsIn, rows).map;
}

export function mergeWorldMapProposalDetailed(
  mapIn: ProjectWorldMap,
  locationsIn: BibleLocation[],
  rows: ProposalRow[],
): MergeWorldMapResult {
  const locations = [...locationsIn];
  let map = syncLocationsOntoMap(structuredClone(mapIn), locations);
  let skippedEdges = 0;
  let skippedJourneyStops = 0;

  const edgeRows = rows.filter((r) => r.selected && r.kind === "mapEdge");
  const journeyRows = rows.filter((r) => r.selected && r.kind === "mapJourney");

  const edges = [...map.edges];
  for (const row of edgeRows) {
    const p = row.payload as MapEdgePayload;
    // Existing Bible locations only — no silent ensureLoc.
    const fromId = locIdByName(p.fromName, locations);
    const toId = locIdByName(p.toName, locations);
    if (!fromId || !toId || fromId === toId) {
      skippedEdges += 1;
      continue;
    }
    const candidate: WorldMapEdge = {
      id: newEdgeId(),
      sourceLocationId: fromId,
      targetLocationId: toId,
      kind: p.kind,
      label: p.label.trim() || undefined,
    };
    const existing = edges.find((e) => edgesEqual(e, candidate));
    if (existing) {
      if (!existing.label && candidate.label) existing.label = candidate.label;
    } else {
      edges.push(candidate);
    }
  }

  const journeys: WorldMapJourney[] = map.journeys.map((j) => ({
    ...j,
    stopLocationIds: [...j.stopLocationIds],
    stops: j.stops?.map((s) => ({ ...s })),
  }));

  for (const row of journeyRows) {
    const p = row.payload as MapJourneyPayload;
    const stopIds: string[] = [];
    const stops: NonNullable<WorldMapJourney["stops"]> = [];
    for (const s of p.stops) {
      const id = locIdByName(s.locationName, locations);
      if (!id) {
        skippedJourneyStops += 1;
        continue;
      }
      stopIds.push(id);
      stops.push({ locationId: id, note: s.note.trim() || undefined });
    }
    if (stopIds.length === 0) continue;

    const title = p.title.trim() || "Journey";
    const existing = journeys.find(
      (j) => normalizeName(j.title) === normalizeName(title),
    );
    if (existing) {
      for (const id of stopIds) {
        if (!existing.stopLocationIds.includes(id)) {
          existing.stopLocationIds.push(id);
        }
      }
      if (stops.length) existing.stops = stops;
    } else {
      journeys.push({
        id: newJourneyId(),
        title,
        stopLocationIds: stopIds,
        stops,
      });
    }
  }

  return {
    map: { ...map, edges, journeys },
    addedLocations: [],
    skippedEdges,
    skippedJourneyStops,
  };
}
