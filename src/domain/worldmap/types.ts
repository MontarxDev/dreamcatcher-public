/** World Map layout types — forward-compatible with journey / background / AI. */

/**
 * How World Map AI results are written after generation.
 * - `auto` (default, product lock): mutate map + History + session Undo
 * - `history-only`: History only until user Re-applies from History
 */
export type WorldMapAiApplyMode = "auto" | "history-only";

export type WorldMapEdgeKind = "road" | "sea" | "portal" | "other";

export type WorldMapNode = {
  locationId: string;
  x: number;
  y: number;
};

export type WorldMapEdge = {
  id: string;
  sourceLocationId: string;
  targetLocationId: string;
  kind: WorldMapEdgeKind;
  label?: string;
};

export type WorldMapJourneyStop = {
  locationId: string;
  /** Optional Story Bible scene id */
  sceneId?: string;
  /** Optional beat id */
  beatId?: string;
  note?: string;
};

export type WorldMapJourney = {
  id: string;
  title: string;
  stopLocationIds: string[];
  /** Richer stops when present; stopLocationIds remains the order source of truth */
  stops?: WorldMapJourneyStop[];
};

export type WorldMapViewport = {
  x: number;
  y: number;
  zoom: number;
};

export type ProjectWorldMap = {
  nodes: WorldMapNode[];
  edges: WorldMapEdge[];
  viewport: WorldMapViewport;
  /** Phase 3 — Image Repository id for map background */
  backgroundImageId?: string;
  backgroundOpacity: number;
  backgroundLocked: boolean;
  /** Phase 2 — journey overlays */
  journeys: WorldMapJourney[];
  activeJourneyId?: string;
  showJourney: boolean;
};

/** Stable empty map for Zustand selectors — never allocate per snapshot. */
export const EMPTY_PROJECT_WORLD_MAP: ProjectWorldMap = {
  nodes: [],
  edges: [],
  viewport: { x: 0, y: 0, zoom: 1 },
  backgroundOpacity: 0.45,
  backgroundLocked: true,
  journeys: [],
  showJourney: true,
};

export function emptyProjectWorldMap(): ProjectWorldMap {
  return {
    nodes: [],
    edges: [],
    viewport: { x: 0, y: 0, zoom: 1 },
    backgroundOpacity: 0.45,
    backgroundLocked: true,
    journeys: [],
    showJourney: true,
  };
}

export function newEdgeId(): string {
  return `edge-${crypto.randomUUID()}`;
}

export function newJourneyId(): string {
  return `journey-${crypto.randomUUID()}`;
}
