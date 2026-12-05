import type { BibleLocation } from "@/domain/bible/types";
import {
  emptyProjectWorldMap,
  newEdgeId,
  type ProjectWorldMap,
  type WorldMapEdge,
  type WorldMapEdgeKind,
  type WorldMapJourney,
  type WorldMapNode,
} from "@/domain/worldmap/types";

const RING_RADIUS = 220;
const RING_CX = 400;
const RING_CY = 300;

/** Place missing Bible locations on a ring around the origin. */
export function syncLocationsOntoMap(
  map: ProjectWorldMap,
  locations: BibleLocation[],
): ProjectWorldMap {
  const existing = new Set(map.nodes.map((n) => n.locationId));
  const missing = locations.filter((l) => !existing.has(l.id));
  if (missing.length === 0) {
    return pruneOrphanEdges(map, locations);
  }

  const startIndex = map.nodes.length;
  const total = startIndex + missing.length;
  const nodes: WorldMapNode[] = [...map.nodes];

  missing.forEach((loc, i) => {
    const idx = startIndex + i;
    const angle = (2 * Math.PI * idx) / Math.max(total, 1) - Math.PI / 2;
    nodes.push({
      locationId: loc.id,
      x: RING_CX + RING_RADIUS * Math.cos(angle),
      y: RING_CY + RING_RADIUS * Math.sin(angle),
    });
  });

  return pruneOrphanEdges({ ...map, nodes }, locations);
}

export function pruneOrphanEdges(
  map: ProjectWorldMap,
  locations: BibleLocation[],
): ProjectWorldMap {
  const ids = new Set(locations.map((l) => l.id));
  const nodes = map.nodes.filter((n) => ids.has(n.locationId));
  const nodeIds = new Set(nodes.map((n) => n.locationId));
  const edges = map.edges.filter(
    (e) => nodeIds.has(e.sourceLocationId) && nodeIds.has(e.targetLocationId),
  );
  const journeys = map.journeys.map((j) => ({
    ...j,
    stopLocationIds: j.stopLocationIds.filter((id) => nodeIds.has(id)),
  }));
  return { ...map, nodes, edges, journeys };
}

export function upsertNode(
  map: ProjectWorldMap,
  locationId: string,
  x: number,
  y: number,
): ProjectWorldMap {
  const idx = map.nodes.findIndex((n) => n.locationId === locationId);
  if (idx < 0) {
    return {
      ...map,
      nodes: [...map.nodes, { locationId, x, y }],
    };
  }
  const nodes = map.nodes.map((n) =>
    n.locationId === locationId ? { ...n, x, y } : n,
  );
  return { ...map, nodes };
}

export function removeNodeFromMap(
  map: ProjectWorldMap,
  locationId: string,
): ProjectWorldMap {
  const nodes = map.nodes.filter((n) => n.locationId !== locationId);
  const edges = map.edges.filter(
    (e) =>
      e.sourceLocationId !== locationId && e.targetLocationId !== locationId,
  );
  const journeys = map.journeys.map((j) => ({
    ...j,
    stopLocationIds: j.stopLocationIds.filter((id) => id !== locationId),
  }));
  return { ...map, nodes, edges, journeys };
}

function undirectedMatch(
  e: { sourceLocationId: string; targetLocationId: string },
  a: string,
  b: string,
): boolean {
  return (
    (e.sourceLocationId === a && e.targetLocationId === b) ||
    (e.sourceLocationId === b && e.targetLocationId === a)
  );
}

/**
 * Add a connection, or enrich an existing undirected pair (fill empty label / upgrade kind).
 * Returns { map, added: true } when a new edge was created; added false when merged/no-op.
 */
export function connectLocations(
  map: ProjectWorldMap,
  sourceLocationId: string,
  targetLocationId: string,
  kind: WorldMapEdgeKind = "road",
  label?: string,
): ProjectWorldMap {
  if (sourceLocationId === targetLocationId) return map;
  const idx = map.edges.findIndex((e) =>
    undirectedMatch(e, sourceLocationId, targetLocationId),
  );
  if (idx >= 0) {
    const existing = map.edges[idx];
    const nextLabel = existing.label?.trim()
      ? existing.label
      : label?.trim() || undefined;
    // Prefer more specific kind when existing is plain road and AI offers something else
    const nextKind =
      existing.kind === "road" && kind !== "road" ? kind : existing.kind;
    if (nextLabel === existing.label && nextKind === existing.kind) return map;
    const edges = map.edges.map((e, i) =>
      i === idx ? { ...e, kind: nextKind, label: nextLabel } : e,
    );
    return { ...map, edges };
  }
  const edge: WorldMapEdge = {
    id: newEdgeId(),
    sourceLocationId,
    targetLocationId,
    kind,
    label: label?.trim() || undefined,
  };
  return { ...map, edges: [...map.edges, edge] };
}

/** Find undirected edge between two location ids. */
export function findEdgeBetween(
  map: ProjectWorldMap,
  a: string,
  b: string,
): WorldMapEdge | undefined {
  return map.edges.find((e) => undirectedMatch(e, a, b));
}

export function updateEdge(
  map: ProjectWorldMap,
  edgeId: string,
  patch: Partial<Pick<WorldMapEdge, "kind" | "label">>,
): ProjectWorldMap {
  return {
    ...map,
    edges: map.edges.map((e) => (e.id === edgeId ? { ...e, ...patch } : e)),
  };
}

export function removeEdge(map: ProjectWorldMap, edgeId: string): ProjectWorldMap {
  return { ...map, edges: map.edges.filter((e) => e.id !== edgeId) };
}

export function ensureMap(map: ProjectWorldMap | undefined): ProjectWorldMap {
  if (!map) return emptyProjectWorldMap();
  return {
    ...emptyProjectWorldMap(),
    ...map,
    nodes: map.nodes ?? [],
    edges: map.edges ?? [],
    journeys: map.journeys ?? [],
    viewport: map.viewport ?? { x: 0, y: 0, zoom: 1 },
    backgroundOpacity: map.backgroundOpacity ?? 0.45,
    backgroundLocked: map.backgroundLocked ?? true,
    showJourney: map.showJourney ?? true,
  };
}

export function upsertJourney(
  map: ProjectWorldMap,
  journey: WorldMapJourney,
): ProjectWorldMap {
  const idx = map.journeys.findIndex((j) => j.id === journey.id);
  if (idx < 0) {
    return {
      ...map,
      journeys: [...map.journeys, journey],
      activeJourneyId: map.activeJourneyId ?? journey.id,
    };
  }
  return {
    ...map,
    journeys: map.journeys.map((j) => (j.id === journey.id ? journey : j)),
  };
}

export function removeJourney(
  map: ProjectWorldMap,
  journeyId: string,
): ProjectWorldMap {
  const journeys = map.journeys.filter((j) => j.id !== journeyId);
  return {
    ...map,
    journeys,
    activeJourneyId:
      map.activeJourneyId === journeyId
        ? journeys[0]?.id
        : map.activeJourneyId,
  };
}

/** Default canvas bounds for AI-normalized layouts. */
export const WORLD_MAP_CANVAS = {
  width: 2400,
  height: 1600,
  padding: 80,
} as const;

/** Place or move nodes from explicit coordinates (AI layout). */
export function placeNodesFromSuggestion(
  map: ProjectWorldMap,
  placements: Array<{ locationId: string; x: number; y: number }>,
): ProjectWorldMap {
  let next = map;
  for (const p of placements) {
    if (!p.locationId) continue;
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue;
    next = upsertNode(next, p.locationId, p.x, p.y);
  }
  return next;
}

/**
 * Place ordered stops along a gentle left-to-right arc so journey routes read clearly.
 */
export function layoutAlongPath(
  map: ProjectWorldMap,
  orderedLocationIds: string[],
  opts?: {
    startX?: number;
    startY?: number;
    spacing?: number;
    amplitude?: number;
  },
): ProjectWorldMap {
  const ids = orderedLocationIds.filter(Boolean);
  if (ids.length === 0) return map;

  const startX = opts?.startX ?? WORLD_MAP_CANVAS.padding + 120;
  const startY = opts?.startY ?? WORLD_MAP_CANVAS.height / 2;
  const spacing = opts?.spacing ?? Math.max(
    140,
    (WORLD_MAP_CANVAS.width - WORLD_MAP_CANVAS.padding * 2 - 240) /
      Math.max(ids.length - 1, 1),
  );
  const amplitude = opts?.amplitude ?? 90;

  const placements = ids.map((locationId, i) => {
    const t = ids.length === 1 ? 0 : i / (ids.length - 1);
    const x = startX + i * spacing;
    // Mild sine arc so consecutive stops aren't collinear on one pixel row.
    const y = startY + Math.sin(t * Math.PI) * amplitude * (i % 2 === 0 ? 1 : -0.6);
    return { locationId, x, y };
  });

  return placeNodesFromSuggestion(map, placements);
}

/**
 * Scale and clamp all node positions into canvas bounds so AI coords stay usable.
 * Preserves relative layout when possible.
 */
export function normalizeNodePositions(
  map: ProjectWorldMap,
  bounds?: {
    width?: number;
    height?: number;
    padding?: number;
  },
): ProjectWorldMap {
  if (map.nodes.length === 0) return map;

  const width = bounds?.width ?? WORLD_MAP_CANVAS.width;
  const height = bounds?.height ?? WORLD_MAP_CANVAS.height;
  const padding = bounds?.padding ?? WORLD_MAP_CANVAS.padding;
  const innerW = Math.max(width - padding * 2, 1);
  const innerH = Math.max(height - padding * 2, 1);

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const n of map.nodes) {
    minX = Math.min(minX, n.x);
    maxX = Math.max(maxX, n.x);
    minY = Math.min(minY, n.y);
    maxY = Math.max(maxY, n.y);
  }

  const spanX = maxX - minX;
  const spanY = maxY - minY;

  const nodes = map.nodes.map((n) => {
    let x: number;
    let y: number;
    if (spanX < 1e-6) {
      x = padding + innerW / 2;
    } else {
      x = padding + ((n.x - minX) / spanX) * innerW;
    }
    if (spanY < 1e-6) {
      y = padding + innerH / 2;
    } else {
      y = padding + ((n.y - minY) / spanY) * innerH;
    }
    // Clamp hard in case of NaN/inf from bad input
    x = Math.min(width - padding, Math.max(padding, x));
    y = Math.min(height - padding, Math.max(padding, y));
    return { ...n, x, y };
  });

  return { ...map, nodes };
}

/** Build a short prompt for AI layout / journey suggestions. */
export function buildWorldMapAiContext(
  locations: BibleLocation[],
  map: ProjectWorldMap,
): string {
  const locLines = locations
    .map((l) => {
      const n = map.nodes.find((x) => x.locationId === l.id);
      const pos = n ? ` @(${Math.round(n.x)},${Math.round(n.y)})` : " (unplaced)";
      return `- ${l.name || "Unnamed"}${pos}: ${(l.notes || "").slice(0, 120)}`;
    })
    .join("\n");
  const edgeLines = map.edges
    .map((e) => {
      const a =
        locations.find((l) => l.id === e.sourceLocationId)?.name || e.sourceLocationId;
      const b =
        locations.find((l) => l.id === e.targetLocationId)?.name || e.targetLocationId;
      return `- ${a} —[${e.kind}${e.label ? `: ${e.label}` : ""}]→ ${b}`;
    })
    .join("\n");
  return `Locations:\n${locLines || "(none)"}\n\nConnections:\n${edgeLines || "(none)"}`;
}
