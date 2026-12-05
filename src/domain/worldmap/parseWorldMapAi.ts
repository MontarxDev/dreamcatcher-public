import { matchName } from "@/domain/analyze/normalizeName";
import type { BibleLocation } from "@/domain/bible/types";
import {
  connectLocations,
  layoutAlongPath,
  normalizeNodePositions,
  placeNodesFromSuggestion,
} from "@/domain/worldmap/layout";
import {
  newJourneyId,
  type ProjectWorldMap,
  type WorldMapEdgeKind,
} from "@/domain/worldmap/types";

const EDGE_KINDS = new Set<WorldMapEdgeKind>(["road", "sea", "portal", "other"]);

const DEFAULT_HOW: Record<WorldMapEdgeKind, string | null> = {
  road: "overland travel",
  sea: "sea crossing",
  portal: "portal gate",
  other: null, // must name the method — never silent bare "other"
};

export type LayoutNodeSuggestion = {
  name: string;
  x: number;
  y: number;
};

export type LayoutEdgeSuggestion = {
  from: string;
  to: string;
  kind: WorldMapEdgeKind;
  /** How you travel — stored as WorldMapEdge.label */
  label?: string;
};

export type LayoutSuggestion = {
  summary: string;
  nodes: LayoutNodeSuggestion[];
  edges: LayoutEdgeSuggestion[];
};

export type JourneySuggestion = {
  title: string;
  stops: string[];
  edges: LayoutEdgeSuggestion[];
  layoutAlongPath: boolean;
  /** Optional explicit node positions (arrange+journey hybrid). */
  nodes?: LayoutNodeSuggestion[];
  summary?: string;
};

export type ApplyWorldMapResult = {
  map: ProjectWorldMap;
  moved: number;
  connected: number;
  journeyApplied: boolean;
  skipped: string[];
  /** Edges dropped because kind=other had no travel how (or invalid). */
  edgesDroppedNoHow: number;
  summary: string;
};

/** Map display: "sea · coastal ferry" or just "road" when no how. */
export function formatEdgeLabel(
  kind: WorldMapEdgeKind,
  label?: string | null,
  opts?: { maxLen?: number },
): string {
  const maxLen = opts?.maxLen ?? 40;
  const how = (label ?? "").trim();
  if (!how) return kind;
  const capped =
    how.length > maxLen ? `${how.slice(0, Math.max(0, maxLen - 1))}…` : how;
  // Avoid "road · road"
  if (capped.toLowerCase() === kind) return kind;
  return `${kind} · ${capped}`;
}

/** Infer kind from free-text when model uses non-enum kinds. */
export function coerceEdgeKind(raw: unknown): WorldMapEdgeKind {
  const s = String(raw ?? "road").toLowerCase().trim();
  if (EDGE_KINDS.has(s as WorldMapEdgeKind)) return s as WorldMapEdgeKind;
  if (/\b(sea|ship|ferry|sail|ocean|boat|coast)\b/.test(s)) return "sea";
  if (/\b(portal|gate|teleport|rift|warp|mirror)\b/.test(s)) return "portal";
  if (/\b(road|trail|path|highway|overland|cart|horse)\b/.test(s)) return "road";
  if (s && s !== "road") return "other";
  return "road";
}

function pickHow(o: Record<string, unknown>): string {
  for (const key of ["how", "label", "via", "method", "by", "travel", "note"]) {
    const v = o[key];
    if (v != null && String(v).trim()) return String(v).trim();
  }
  return "";
}

/**
 * Normalize one edge suggestion: require travel how.
 * - other without how → null (dropped)
 * - road/sea/portal without how → default how phrase
 * - how that is only the kind word → treat as missing
 */
export function normalizeEdgeSuggestion(
  raw: unknown,
): LayoutEdgeSuggestion | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  const from = String(o.from ?? o.source ?? o.a ?? "").trim();
  const to = String(o.to ?? o.target ?? o.b ?? "").trim();
  if (!from || !to || from.toLowerCase() === to.toLowerCase()) return null;

  let kind = coerceEdgeKind(o.kind ?? o.type);
  // If kind field was free text like "ferry" and we coerced to sea, keep ferry as how if missing
  const kindRaw = String(o.kind ?? o.type ?? "").trim();
  let how = pickHow(o);
  if (
    !how &&
    kindRaw &&
    !EDGE_KINDS.has(kindRaw.toLowerCase() as WorldMapEdgeKind)
  ) {
    how = kindRaw;
  }

  // How that only restates the kind is not useful
  if (how && how.toLowerCase() === kind) how = "";

  if (!how) {
    const fallback = DEFAULT_HOW[kind];
    if (!fallback) return null; // other must name the method
    how = fallback;
  }

  // Cap stored how length (sidebar shows full enough; map truncates display)
  if (how.length > 80) how = how.slice(0, 80).trim();

  return { from, to, kind, label: how };
}

/** Fence-tolerant extract of first JSON object from model text. */
export function extractJsonObject(text: string): unknown | null {
  if (!text?.trim()) return null;
  const raw = text.trim();

  // ```json ... ``` or ``` ... ```
  const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fence ? fence[1].trim() : raw;

  const tryParse = (s: string): unknown | null => {
    try {
      return JSON.parse(s);
    } catch {
      return null;
    }
  };

  const direct = tryParse(candidate);
  if (direct && typeof direct === "object") return direct;

  // First balanced-ish object slice
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start >= 0 && end > start) {
    const sliced = tryParse(candidate.slice(start, end + 1));
    if (sliced && typeof sliced === "object") return sliced;
  }
  return null;
}

function parseEdges(raw: unknown): {
  edges: LayoutEdgeSuggestion[];
  droppedNoHow: number;
} {
  if (!Array.isArray(raw)) return { edges: [], droppedNoHow: 0 };
  const edges: LayoutEdgeSuggestion[] = [];
  let droppedNoHow = 0;
  for (const item of raw) {
    const n = normalizeEdgeSuggestion(item);
    if (!n) {
      // Count only plausible edge objects that failed how validation
      if (item && typeof item === "object") {
        const o = item as Record<string, unknown>;
        const from = String(o.from ?? o.source ?? o.a ?? "").trim();
        const to = String(o.to ?? o.target ?? o.b ?? "").trim();
        if (from && to) droppedNoHow += 1;
      }
      continue;
    }
    edges.push(n);
  }
  return { edges, droppedNoHow };
}

function parseNodes(raw: unknown): LayoutNodeSuggestion[] {
  if (!Array.isArray(raw)) return [];
  const out: LayoutNodeSuggestion[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const name = String(o.name ?? o.location ?? o.place ?? "").trim();
    const x = Number(o.x);
    const y = Number(o.y);
    if (!name || !Number.isFinite(x) || !Number.isFinite(y)) continue;
    out.push({ name, x, y });
  }
  return out;
}

export function parseLayoutSuggestion(text: string): LayoutSuggestion | null {
  const obj = extractJsonObject(text);
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return null;
  const o = obj as Record<string, unknown>;
  const nodes = parseNodes(o.nodes ?? o.places ?? o.locations);
  const { edges } = parseEdges(o.edges ?? o.connections ?? o.links);
  // Need at least positions or edges to be useful
  if (nodes.length === 0 && edges.length === 0) return null;
  return {
    summary: String(o.summary ?? o.description ?? "").trim(),
    nodes,
    edges,
  };
}

export function parseJourneySuggestion(text: string): JourneySuggestion | null {
  const obj = extractJsonObject(text);
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) return null;
  const o = obj as Record<string, unknown>;

  let stops: string[] = [];
  if (Array.isArray(o.stops)) {
    for (const s of o.stops) {
      if (typeof s === "string" && s.trim()) {
        stops.push(s.trim());
      } else if (s && typeof s === "object") {
        const name = String(
          (s as Record<string, unknown>).name ??
            (s as Record<string, unknown>).location ??
            "",
        ).trim();
        if (name) stops.push(name);
      }
    }
  }

  const { edges } = parseEdges(o.edges ?? o.connections);
  const nodes = parseNodes(o.nodes);
  const title = String(o.title ?? o.journeyTitle ?? "Story journey").trim() ||
    "Story journey";

  if (stops.length < 2 && edges.length === 0 && nodes.length === 0) return null;

  // If no stops but edges form a chain, leave stops empty (caller may only want edges)
  const layoutFlag = o.layoutAlongPath ?? o.layout_along_path ?? o.arrange;
  const layoutAlongPath =
    layoutFlag === true ||
    layoutFlag === "true" ||
    layoutFlag === 1 ||
    // Default true when we have ordered stops and no explicit node coords
    (stops.length >= 2 && nodes.length === 0 && layoutFlag == null);

  return {
    title,
    stops,
    edges,
    layoutAlongPath: Boolean(layoutAlongPath),
    nodes: nodes.length ? nodes : undefined,
    summary: String(o.summary ?? "").trim() || undefined,
  };
}

function locCandidates(locations: BibleLocation[]) {
  return locations.map((l) => ({ id: l.id, name: l.name || "" }));
}

function resolveLocId(
  name: string,
  locations: BibleLocation[],
): string | null {
  const m = matchName(name, locCandidates(locations));
  return m?.id ?? null;
}

function mergeEdgeList(
  map: ProjectWorldMap,
  edges: LayoutEdgeSuggestion[],
  locations: BibleLocation[],
  skipped: string[],
): { map: ProjectWorldMap; connected: number; droppedNoHow: number } {
  let next = map;
  let connected = 0;
  let droppedNoHow = 0;
  for (const e of edges) {
    // Re-normalize so apply paths always enforce travel-how rules
    const n = normalizeEdgeSuggestion({
      from: e.from,
      to: e.to,
      kind: e.kind,
      how: e.label,
      label: e.label,
    });
    if (!n) {
      droppedNoHow += 1;
      continue;
    }
    const fromId = resolveLocId(n.from, locations);
    const toId = resolveLocId(n.to, locations);
    if (!fromId) {
      skipped.push(n.from);
      continue;
    }
    if (!toId) {
      skipped.push(n.to);
      continue;
    }
    if (fromId === toId) continue;
    const before = JSON.stringify(
      next.edges.find(
        (x) =>
          (x.sourceLocationId === fromId && x.targetLocationId === toId) ||
          (x.sourceLocationId === toId && x.targetLocationId === fromId),
      ) ?? null,
    );
    const edgeCountBefore = next.edges.length;
    next = connectLocations(next, fromId, toId, n.kind, n.label);
    const after = JSON.stringify(
      next.edges.find(
        (x) =>
          (x.sourceLocationId === fromId && x.targetLocationId === toId) ||
          (x.sourceLocationId === toId && x.targetLocationId === fromId),
      ) ?? null,
    );
    if (next.edges.length > edgeCountBefore || before !== after) {
      connected += 1;
    }
  }
  return { map: next, connected, droppedNoHow };
}

/** Apply layout positions + edges. Does not invent Bible locations. */
export function applyLayoutSuggestion(
  mapIn: ProjectWorldMap,
  locations: BibleLocation[],
  suggestion: LayoutSuggestion,
  opts?: { normalize?: boolean },
): ApplyWorldMapResult {
  const skipped: string[] = [];
  let map = structuredClone(mapIn);
  const placements: Array<{ locationId: string; x: number; y: number }> = [];

  for (const n of suggestion.nodes) {
    const id = resolveLocId(n.name, locations);
    if (!id) {
      skipped.push(n.name);
      continue;
    }
    placements.push({ locationId: id, x: n.x, y: n.y });
  }

  if (placements.length > 0) {
    map = placeNodesFromSuggestion(map, placements);
  }

  const edgeResult = mergeEdgeList(map, suggestion.edges, locations, skipped);
  map = edgeResult.map;

  if (opts?.normalize !== false && placements.length > 0) {
    map = normalizeNodePositions(map);
  }

  // Unique skipped names
  const uniqueSkipped = [...new Set(skipped.filter(Boolean))];

  return {
    map,
    moved: placements.length,
    connected: edgeResult.connected,
    journeyApplied: false,
    skipped: uniqueSkipped,
    edgesDroppedNoHow: edgeResult.droppedNoHow,
    summary: suggestion.summary,
  };
}

/** Apply journey stops, path edges, optional path layout / node positions. */
export function applyJourneySuggestion(
  mapIn: ProjectWorldMap,
  locations: BibleLocation[],
  suggestion: JourneySuggestion,
  opts?: { normalize?: boolean },
): ApplyWorldMapResult {
  const skipped: string[] = [];
  let map = structuredClone(mapIn);
  let moved = 0;

  const stopIds: string[] = [];
  for (const name of suggestion.stops) {
    const id = resolveLocId(name, locations);
    if (!id) {
      skipped.push(name);
      continue;
    }
    if (!stopIds.includes(id)) stopIds.push(id);
  }

  // Explicit node positions from hybrid JSON
  if (suggestion.nodes?.length) {
    const placements: Array<{ locationId: string; x: number; y: number }> = [];
    for (const n of suggestion.nodes) {
      const id = resolveLocId(n.name, locations);
      if (!id) {
        skipped.push(n.name);
        continue;
      }
      placements.push({ locationId: id, x: n.x, y: n.y });
    }
    if (placements.length) {
      map = placeNodesFromSuggestion(map, placements);
      moved = placements.length;
    }
  } else if (suggestion.layoutAlongPath && stopIds.length >= 2) {
    map = layoutAlongPath(map, stopIds);
    moved = stopIds.length;
  }

  // Explicit edges from AI (already normalized at parse time when from JSON)
  let edges = [...suggestion.edges];
  // Auto consecutive path edges only when none provided — always with a travel how
  if (edges.length === 0 && stopIds.length >= 2) {
    for (let i = 0; i < stopIds.length - 1; i++) {
      const fromName =
        locations.find((l) => l.id === stopIds[i])?.name || stopIds[i];
      const toName =
        locations.find((l) => l.id === stopIds[i + 1])?.name || stopIds[i + 1];
      edges.push({
        from: fromName,
        to: toName,
        kind: "road",
        label: "overland travel",
      });
    }
  }

  const edgeResult = mergeEdgeList(map, edges, locations, skipped);
  map = edgeResult.map;

  let journeyApplied = false;
  if (stopIds.length >= 2) {
    const id = newJourneyId();
    const journey = {
      id,
      title: suggestion.title || "Story journey",
      stopLocationIds: stopIds,
    };
    const existingIdx = map.journeys.findIndex(
      (j) =>
        j.title.trim().toLowerCase() === journey.title.trim().toLowerCase(),
    );
    if (existingIdx >= 0) {
      map = {
        ...map,
        journeys: map.journeys.map((j, i) =>
          i === existingIdx
            ? { ...j, stopLocationIds: stopIds, title: journey.title }
            : j,
        ),
        activeJourneyId: map.journeys[existingIdx].id,
        showJourney: true,
      };
    } else {
      map = {
        ...map,
        journeys: [...map.journeys, journey],
        activeJourneyId: id,
        showJourney: true,
      };
    }
    journeyApplied = true;
  }

  if (opts?.normalize !== false && moved > 0) {
    map = normalizeNodePositions(map);
  }

  return {
    map,
    moved,
    connected: edgeResult.connected,
    journeyApplied,
    skipped: [...new Set(skipped.filter(Boolean))],
    edgesDroppedNoHow: edgeResult.droppedNoHow,
    summary: suggestion.summary || suggestion.title,
  };
}

/**
 * Full arrange: prefer layout nodes/edges; if journey fields present, apply those too.
 */
export function applyArrangeSuggestion(
  mapIn: ProjectWorldMap,
  locations: BibleLocation[],
  textOrLayout: string | LayoutSuggestion,
  opts?: { normalize?: boolean },
): ApplyWorldMapResult {
  // If raw text, try layout first then journey hybrid
  if (typeof textOrLayout === "string") {
    const layout = parseLayoutSuggestion(textOrLayout);
    const journey = parseJourneySuggestion(textOrLayout);

    if (layout && (layout.nodes.length > 0 || layout.edges.length > 0)) {
      let result = applyLayoutSuggestion(mapIn, locations, layout, opts);
      // Also apply journey if present with stops
      if (journey && journey.stops.length >= 2) {
        const jResult = applyJourneySuggestion(
          result.map,
          locations,
          {
            ...journey,
            // Don't re-layout if layout already placed nodes
            layoutAlongPath:
              layout.nodes.length > 0 ? false : journey.layoutAlongPath,
            nodes: undefined,
          },
          { normalize: false },
        );
        result = {
          map:
            opts?.normalize !== false
              ? normalizeNodePositions(jResult.map)
              : jResult.map,
          moved: result.moved + jResult.moved,
          connected: result.connected + jResult.connected,
          journeyApplied: jResult.journeyApplied,
          skipped: [...new Set([...result.skipped, ...jResult.skipped])],
          edgesDroppedNoHow:
            result.edgesDroppedNoHow + jResult.edgesDroppedNoHow,
          summary: result.summary || jResult.summary,
        };
      }
      return result;
    }

    if (journey) {
      return applyJourneySuggestion(mapIn, locations, journey, opts);
    }

    return {
      map: mapIn,
      moved: 0,
      connected: 0,
      journeyApplied: false,
      skipped: [],
      edgesDroppedNoHow: 0,
      summary: "",
    };
  }

  return applyLayoutSuggestion(mapIn, locations, textOrLayout, opts);
}

/** Best-effort apply from any World Map History card content. */
export function applyWorldMapAiContent(
  mapIn: ProjectWorldMap,
  locations: BibleLocation[],
  content: string,
): ApplyWorldMapResult | null {
  const arranged = applyArrangeSuggestion(mapIn, locations, content);
  if (
    arranged.moved > 0 ||
    arranged.connected > 0 ||
    arranged.journeyApplied
  ) {
    return arranged;
  }
  return null;
}
