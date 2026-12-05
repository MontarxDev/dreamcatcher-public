import { runGeneration } from "@/domain/history/runGeneration";
import type { BibleLocation } from "@/domain/bible/types";
import { buildWorldMapAiContext, WORLD_MAP_CANVAS } from "@/domain/worldmap/layout";
import {
  applyArrangeSuggestion,
  applyJourneySuggestion,
  applyLayoutSuggestion,
  applyWorldMapAiContent,
  parseJourneySuggestion,
  parseLayoutSuggestion,
  type ApplyWorldMapResult,
} from "@/domain/worldmap/parseWorldMapAi";
import type { WorldMapAiApplyMode } from "@/domain/worldmap/types";
import { useBibleStore } from "@/stores/bibleStore";
import { useHistoryStore } from "@/stores/historyStore";
import { useProjectStore } from "@/stores/projectStore";
import { toast } from "@/stores/toastStore";
import { useWorldMapStore } from "@/stores/worldMapStore";

export type { WorldMapAiApplyMode };

export type WorldMapAiKind = "layout" | "journey" | "arrange";

/** True when AI results should mutate the map immediately (product default). */
export function isWorldMapAiAutoApply(mode: WorldMapAiApplyMode): boolean {
  return mode !== "history-only";
}

/** History card labels — distinguish applied vs suggestion-only. */
export function worldMapAiHistoryLabel(
  kind: WorldMapAiKind,
  mode: WorldMapAiApplyMode,
): string {
  if (mode === "history-only") {
    switch (kind) {
      case "layout":
        return "World Map • Layout suggestion";
      case "journey":
        return "World Map • Journey suggestion";
      case "arrange":
        return "World Map • Arrange suggestion";
    }
  }
  switch (kind) {
    case "layout":
      return "World Map • Layout applied";
    case "journey":
      return "World Map • Journey applied";
    case "arrange":
      return "World Map • Arrange & connect";
  }
}

function readAiApplyMode(projectId?: string | null): WorldMapAiApplyMode {
  const id =
    projectId ?? useProjectStore.getState().activeProjectId ?? null;
  return useWorldMapStore.getState().getAiApplyMode(id);
}

function requireProjectId(): string {
  const id = useProjectStore.getState().activeProjectId;
  if (!id) throw new Error("Open a project first.");
  return id;
}

/**
 * runGeneration returns a History card id, not the model text.
 * Read completed card content the same way Draft scene generation does.
 */
export function contentFromHistoryCard(cardId: string): string {
  return (
    useHistoryStore.getState().cards.find((c) => c.id === cardId)?.content ?? ""
  );
}

const WORLD_MAP_JSON_SYSTEM =
  "You are a fiction world-map layout assistant. Reply with valid JSON only — no markdown fences, no commentary outside the JSON object. Every travel edge MUST include kind and how (how you travel). If kind is other, how must name the method (never empty).";

const EDGE_HOW_RULES = `Edges (required travel how):
- Every edge MUST have "kind" and "how".
- kind: road | sea | portal | other
- how: short phrase for HOW travelers go (e.g. "King's Highway", "2-day coastal ferry", "moon gate", "shadow-walk").
- If kind is "other", how MUST name the method (sky-whale, underground rail, river barge, etc.). Never emit other without how.
- Prefer a travel NETWORK (hubs, trade roads, sea lanes, portals), not only a linear 1→2→3 chain.
- Use ONLY location names from the allowed list. Never invent places.
- Do not use labels like "1-2" or empty how.`;

/**
 * Location chiclet ids to exclude so Journey does not re-list places
 * already present in the board context.
 */
export function locationExcludeIds(locations: BibleLocation[]): string[] {
  return locations
    .map((l) => l.id)
    .filter(Boolean)
    .map((id) => `location:${id}`);
}

function locationNameList(locations: BibleLocation[]): string {
  return locations
    .map((l) => l.name?.trim())
    .filter(Boolean)
    .join(", ");
}

function toastApplyResult(result: ApplyWorldMapResult): void {
  const parts: string[] = [];
  if (result.moved > 0) parts.push(`${result.moved} places moved`);
  if (result.connected > 0) parts.push(`${result.connected} connections`);
  if (result.journeyApplied) parts.push("journey set");
  const base =
    parts.length > 0
      ? `Map updated · ${parts.join(" · ")}`
      : "Map AI finished (nothing matched)";
  const skip =
    result.skipped.length > 0
      ? ` · ${result.skipped.length} name(s) not found`
      : "";
  const howDrop =
    result.edgesDroppedNoHow > 0
      ? ` · ${result.edgesDroppedNoHow} edge(s) skipped (other needs a named how)`
      : "";

  toast(`${base}${skip}${howDrop}`, parts.length > 0 ? "success" : "info", {
    action: {
      label: "Undo",
      onClick: () => {
        const projectId = useProjectStore.getState().activeProjectId;
        if (!projectId) return;
        const ok = useWorldMapStore.getState().undoLastAiMap(projectId);
        toast(ok ? "World Map restored" : "Nothing to undo", ok ? "success" : "info");
      },
    },
  });
}

function applyToStore(
  projectId: string,
  result: ApplyWorldMapResult,
): ApplyWorldMapResult {
  if (result.moved === 0 && result.connected === 0 && !result.journeyApplied) {
    toast(
      result.skipped.length
        ? `Could not match places: ${result.skipped.slice(0, 5).join(", ")}`
        : "AI response had no usable layout or connections",
      "error",
    );
    return result;
  }
  useWorldMapStore.getState().pushAiSnapshot(projectId);
  useWorldMapStore.getState().setMap(projectId, result.map);
  toastApplyResult(result);
  return result;
}

function toastHistoryOnly(result: ApplyWorldMapResult): void {
  const usable =
    result.moved > 0 || result.connected > 0 || result.journeyApplied;
  if (!usable) {
    toast(
      result.skipped.length
        ? `Saved to History · could not match places: ${result.skipped.slice(0, 5).join(", ")}`
        : "Saved to History · no usable layout/connections to re-apply",
      "info",
    );
    return;
  }
  toast(
    "Saved to History · Re-apply from History to update the map",
    "success",
  );
}

/**
 * Finish a World Map AI run: either auto-apply (+ Undo snapshot) or
 * leave map untouched (history-only mode).
 * Returns the applied result, or null when the map was not mutated.
 */
export function finishWorldMapAiApply(
  projectId: string,
  result: ApplyWorldMapResult,
  mode: WorldMapAiApplyMode = "auto",
): ApplyWorldMapResult | null {
  if (!isWorldMapAiAutoApply(mode)) {
    toastHistoryOnly(result);
    return null;
  }
  const applied = applyToStore(projectId, result);
  if (
    applied.moved === 0 &&
    applied.connected === 0 &&
    !applied.journeyApplied
  ) {
    return null;
  }
  return applied;
}

const LAYOUT_JSON_SPEC = `Respond with ONLY valid JSON (no markdown fences required):
{
  "summary": "one short paragraph of geography",
  "nodes": [
    { "name": "Exact location name from the list", "x": 0, "y": 0 }
  ],
  "edges": [
    { "from": "Name A", "to": "Name B", "kind": "road|sea|portal|other", "how": "King's Highway" }
  ]
}
Rules:
- Use ONLY location names from the list provided. Never invent places.
- Coordinates in canvas space x: 0–${WORLD_MAP_CANVAS.width}, y: 0–${WORLD_MAP_CANVAS.height}, with padding from edges.
- Spread places so they do not stack; group related regions; put distant regions farther apart.
${EDGE_HOW_RULES}`;

const JOURNEY_JSON_SPEC = `Respond with ONLY valid JSON:
{
  "title": "Journey title",
  "stops": ["Name1", "Name2", "Name3"],
  "edges": [
    { "from": "Name1", "to": "Name2", "kind": "road", "how": "mountain pass cart road" }
  ],
  "layoutAlongPath": true,
  "summary": "one sentence rationale"
}
Rules:
- stops must use ONLY existing location names from the board list, in travel order.
- At least 2 stops when possible.
- layoutAlongPath true places pins along the route.
- Include an edge with kind+how for EVERY consecutive stop pair, and extra routes if lore suggests them.
${EDGE_HOW_RULES}`;

export type WorldMapAiApplyResult = {
  content: string;
  applied: ApplyWorldMapResult | null;
};

/** Suggest layout positions + connections; default auto-apply to the map. */
export async function suggestWorldMapLayout(): Promise<WorldMapAiApplyResult> {
  const projectId = requireProjectId();
  const mode = readAiApplyMode();
  const locations = useBibleStore.getState().data.world.locations;
  if (locations.length < 1) {
    throw new Error("Add Story Bible locations (or Sync) before arranging the map.");
  }
  const map = useWorldMapStore.getState().getMap(projectId);
  const ctx = buildWorldMapAiContext(locations, map);
  const names = locationNameList(locations);

  const cardId = await runGeneration({
    tool: "worldmap",
    label: worldMapAiHistoryLabel("layout", mode),
    useBible: false,
    system: WORLD_MAP_JSON_SYSTEM,
    temperature: 0.45,
    maxTokens: Math.min(2400, 1000 + locations.length * 60),
    userPrompt: `You arrange story locations on a 2D world map for an author.

Board:
${ctx}

Allowed names (use exactly): ${names || "(none)"}

${LAYOUT_JSON_SPEC}`,
  });
  const content = contentFromHistoryCard(cardId);

  const parsed = parseLayoutSuggestion(content);
  if (!parsed) {
    toast("Layout saved to History but could not parse JSON to apply", "error");
    return { content, applied: null };
  }
  const result = applyLayoutSuggestion(map, locations, parsed);
  const applied = finishWorldMapAiApply(projectId, result, mode);
  return { content, applied };
}

/** Suggest journey + path edges + layout; default auto-apply. */
export async function suggestWorldMapJourney(): Promise<WorldMapAiApplyResult> {
  const projectId = requireProjectId();
  const mode = readAiApplyMode();
  const locations = useBibleStore.getState().data.world.locations;
  if (locations.length < 2) {
    throw new Error("Need at least 2 locations for a journey.");
  }
  const map = useWorldMapStore.getState().getMap(projectId);
  const plot = useBibleStore.getState().data.plot;
  const ctx = buildWorldMapAiContext(locations, map);
  const names = locationNameList(locations);

  const sceneHints = plot.scenes
    .map((s) => `- ${s.title}${s.location ? ` @ ${s.location}` : ""}`)
    .join("\n");

  const cardId = await runGeneration({
    tool: "worldmap",
    label: worldMapAiHistoryLabel("journey", mode),
    useBible: true,
    bibleFormat: { mode: "slim", maxWords: 600 },
    excludeIds: locationExcludeIds(locations),
    system: WORLD_MAP_JSON_SYSTEM,
    temperature: 0.5,
    maxTokens: Math.min(2200, 900 + locations.length * 50),
    userPrompt: `Propose a story journey across existing locations.

Board:
${ctx}

Allowed names (use exactly): ${names}

Scenes:
${sceneHints || "(none listed)"}

Synopsis: ${plot.synopsis || "(empty)"}

${JOURNEY_JSON_SPEC}`,
  });
  const content = contentFromHistoryCard(cardId);

  const parsed = parseJourneySuggestion(content);
  if (!parsed) {
    toast("Journey saved to History but could not parse JSON to apply", "error");
    return { content, applied: null };
  }
  const result = applyJourneySuggestion(map, locations, parsed);
  const applied = finishWorldMapAiApply(projectId, result, mode);
  return { content, applied };
}

/**
 * Primary one-shot: readable layout + story-relevant connections (+ optional journey).
 * Default auto-apply; history-only mode writes History until Re-apply.
 */
export async function arrangeAndConnectWorldMap(): Promise<WorldMapAiApplyResult> {
  const projectId = requireProjectId();
  const mode = readAiApplyMode();
  const locations = useBibleStore.getState().data.world.locations;
  if (locations.length < 1) {
    throw new Error("Add Story Bible locations (or Sync) before arranging the map.");
  }
  const map = useWorldMapStore.getState().getMap(projectId);
  const plot = useBibleStore.getState().data.plot;
  const ctx = buildWorldMapAiContext(locations, map);
  const names = locationNameList(locations);

  const sceneHints = plot.scenes
    .map((s) => `- ${s.title}${s.location ? ` @ ${s.location}` : ""}`)
    .join("\n");

  const cardId = await runGeneration({
    tool: "worldmap",
    label: worldMapAiHistoryLabel("arrange", mode),
    useBible: true,
    bibleFormat: { mode: "slim", maxWords: 500 },
    excludeIds: locationExcludeIds(locations),
    system: WORLD_MAP_JSON_SYSTEM,
    temperature: 0.45,
    maxTokens: Math.min(2800, 1200 + locations.length * 80),
    userPrompt: `Arrange and connect all story locations on a 2D world map in one pass.

Board:
${ctx}

Allowed names (use exactly): ${names}

Scenes (travel hints):
${sceneHints || "(none)"}

Synopsis: ${plot.synopsis || "(empty)"}

Respond with ONLY valid JSON:
{
  "summary": "short geography + travel note",
  "nodes": [
    { "name": "Exact name", "x": 0, "y": 0 }
  ],
  "edges": [
    { "from": "A", "to": "B", "kind": "road|sea|portal|other", "how": "coastal ferry" }
  ],
  "title": "optional journey title if a main route exists",
  "stops": ["ordered stop names if a main journey is clear"]
}
Rules:
- Include a node for every allowed name when possible.
- Coordinates x: 0–${WORLD_MAP_CANVAS.width}, y: 0–${WORLD_MAP_CANVAS.height}; spread places; no stacking.
- stops optional (≥2) for a primary story journey order (order only — travel HOW lives on edges).
- Never invent place names not in the allowed list.
- Do NOT only emit a numbered path; build a connection graph with meaningful travel methods.
${EDGE_HOW_RULES}`,
  });
  const content = contentFromHistoryCard(cardId);

  const result = applyArrangeSuggestion(map, locations, content);
  if (result.moved === 0 && result.connected === 0 && !result.journeyApplied) {
    toast(
      mode === "history-only"
        ? "Arrange saved to History but could not parse usable nodes/edges"
        : "Arrange saved to History but could not apply (need valid JSON with nodes/edges)",
      "error",
    );
    return { content, applied: null };
  }
  const applied = finishWorldMapAiApply(projectId, result, mode);
  return { content, applied };
}

/**
 * Re-apply structured content from a History card onto the current map.
 * Always mutates (explicit user action) regardless of aiApplyMode.
 */
export function reapplyWorldMapAiContent(content: string): ApplyWorldMapResult | null {
  const projectId = requireProjectId();
  const locations = useBibleStore.getState().data.world.locations;
  const map = useWorldMapStore.getState().getMap(projectId);
  const result = applyWorldMapAiContent(map, locations, content);
  if (!result) return null;
  // Re-apply is always an explicit apply — ignore history-only preference.
  return finishWorldMapAiApply(projectId, result, "auto");
}

/** Apply a simple ordered journey from location names (best-effort match). */
export function applyJourneyFromNames(
  projectId: string,
  title: string,
  namesInOrder: string[],
  locations: BibleLocation[],
): void {
  const stopLocationIds: string[] = [];
  for (const name of namesInOrder) {
    const needle = name.trim().toLowerCase();
    const loc = locations.find(
      (l) => (l.name || "").trim().toLowerCase() === needle,
    );
    if (loc && !stopLocationIds.includes(loc.id)) {
      stopLocationIds.push(loc.id);
    }
  }
  if (stopLocationIds.length === 0) return;

  // Prefer structured journey apply (path edges + layout) when we have 2+ stops
  if (stopLocationIds.length >= 2) {
    const map = useWorldMapStore.getState().getMap(projectId);
    const stopNames = stopLocationIds.map(
      (id) => locations.find((l) => l.id === id)?.name || id,
    );
    const result = applyJourneySuggestion(map, locations, {
      title,
      stops: stopNames,
      edges: [],
      layoutAlongPath: true,
    });
    applyToStore(projectId, result);
    return;
  }

  const id = useWorldMapStore.getState().createJourney(projectId, title);
  useWorldMapStore.getState().saveJourney(projectId, {
    id,
    title,
    stopLocationIds,
  });
  useWorldMapStore.getState().setShowJourney(projectId, true);
}
