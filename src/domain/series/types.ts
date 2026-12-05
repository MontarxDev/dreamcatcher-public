/**
 * Multi-book series (Q10): shared Codex, timeline, cross-book continuity.
 * Stored in seriesStore (localStorage); not SQLite schema.
 */

import {
  migrateCharacter,
  migrateLocation,
  newId,
  type BibleCharacter,
  type BibleLocation,
} from "@/domain/bible/types";

/** Shared Characters + World slice at series level. */
export type SeriesCodex = {
  characters: BibleCharacter[];
  customCharacterRoles: string[];
  world: {
    locations: BibleLocation[];
    magicRules: string;
    /** Freeform series-wide timeline notes. */
    timeline: string;
  };
};

/** Ordered series beat / timeline row (simple shared outline). */
export type SeriesTimelineEntry = {
  id: string;
  title: string;
  summary: string;
  /** Optional member project this beat belongs to. */
  projectId?: string;
  sortOrder: number;
};

export type SeriesRecord = {
  id: string;
  name: string;
  /** Ordered book/project ids (reading order). */
  memberProjectIds: string[];
  codex: SeriesCodex;
  timeline: SeriesTimelineEntry[];
  /** Per-member book synopsis for cross-book continuity (projectId → text). */
  bookSynopses: Record<string, string>;
  /** When true (default), inject series Codex into formatBibleForPrompt. */
  injectCodex: boolean;
  /** When true (default), inject prior-book synopsis/timeline into Write. */
  injectPriorBooks: boolean;
  createdAt: string;
  updatedAt: string;
};

export function emptySeriesCodex(): SeriesCodex {
  return {
    characters: [],
    customCharacterRoles: [],
    world: {
      locations: [],
      magicRules: "",
      timeline: "",
    },
  };
}

export function createEmptySeries(
  name: string,
  opts?: { id?: string; memberProjectIds?: string[] },
): SeriesRecord {
  const now = new Date().toISOString();
  return {
    id: opts?.id ?? newId("series"),
    name: name.trim(),
    memberProjectIds: opts?.memberProjectIds ?? [],
    codex: emptySeriesCodex(),
    timeline: [],
    bookSynopses: {},
    injectCodex: true,
    injectPriorBooks: true,
    createdAt: now,
    updatedAt: now,
  };
}

export function newSeriesTimelineEntry(
  patch: Partial<SeriesTimelineEntry> = {},
): SeriesTimelineEntry {
  return {
    id: patch.id ?? newId("stl"),
    title: patch.title ?? "",
    summary: patch.summary ?? "",
    projectId: patch.projectId,
    sortOrder: patch.sortOrder ?? 0,
  };
}

/** Parse/normalize a codex blob (e.g. from persisted store). */
export function migrateSeriesCodex(raw: unknown): SeriesCodex {
  const empty = emptySeriesCodex();
  if (!raw || typeof raw !== "object") return empty;
  const o = raw as Partial<SeriesCodex> & {
    characters?: unknown[];
    world?: Partial<SeriesCodex["world"]> & { locations?: unknown[] };
  };
  const characters = Array.isArray(o.characters)
    ? o.characters.map((c) => migrateCharacter(c as Parameters<typeof migrateCharacter>[0]))
    : [];
  const locations = Array.isArray(o.world?.locations)
    ? o.world!.locations.map((l) =>
        migrateLocation(l as Parameters<typeof migrateLocation>[0]),
      )
    : [];
  return {
    characters,
    customCharacterRoles: Array.isArray(o.customCharacterRoles)
      ? o.customCharacterRoles.map(String)
      : [],
    world: {
      locations,
      magicRules:
        typeof o.world?.magicRules === "string" ? o.world.magicRules : "",
      timeline: typeof o.world?.timeline === "string" ? o.world.timeline : "",
    },
  };
}

export function migrateSeriesRecord(
  raw: unknown,
  fallbackId?: string,
): SeriesRecord | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Partial<SeriesRecord>;
  const name = typeof o.name === "string" ? o.name.trim() : "";
  if (!name && !o.id) return null;
  const id =
    typeof o.id === "string" && o.id
      ? o.id
      : fallbackId ?? newId("series");
  const memberProjectIds = Array.isArray(o.memberProjectIds)
    ? o.memberProjectIds.filter((x): x is string => typeof x === "string")
    : [];
  const timeline = Array.isArray(o.timeline)
    ? o.timeline
        .filter((t): t is SeriesTimelineEntry => Boolean(t && typeof t === "object"))
        .map((t, i) => ({
          id: typeof t.id === "string" ? t.id : newId("stl"),
          title: typeof t.title === "string" ? t.title : "",
          summary: typeof t.summary === "string" ? t.summary : "",
          projectId:
            typeof t.projectId === "string" && t.projectId
              ? t.projectId
              : undefined,
          sortOrder:
            typeof t.sortOrder === "number" ? t.sortOrder : i,
        }))
    : [];
  const bookSynopses: Record<string, string> = {};
  if (o.bookSynopses && typeof o.bookSynopses === "object") {
    for (const [k, v] of Object.entries(o.bookSynopses)) {
      if (typeof v === "string") bookSynopses[k] = v;
    }
  }
  const now = new Date().toISOString();
  return {
    id,
    name: name || "Untitled series",
    memberProjectIds,
    codex: migrateSeriesCodex(o.codex),
    timeline,
    bookSynopses,
    injectCodex: o.injectCodex !== false,
    injectPriorBooks: o.injectPriorBooks !== false,
    createdAt: typeof o.createdAt === "string" ? o.createdAt : now,
    updatedAt: typeof o.updatedAt === "string" ? o.updatedAt : now,
  };
}

/**
 * Legacy v1 persist shape: `{ byProject: Record<projectId, seriesName> }`.
 * Convert to full series entities (one series per unique name).
 */
export function migrateLegacyByProject(
  byProject: Record<string, string>,
): { seriesById: Record<string, SeriesRecord>; projectToSeriesId: Record<string, string> } {
  const seriesById: Record<string, SeriesRecord> = {};
  const projectToSeriesId: Record<string, string> = {};
  const nameToId = new Map<string, string>();

  for (const [projectId, rawName] of Object.entries(byProject)) {
    const name = (rawName ?? "").trim();
    if (!projectId || !name) continue;
    const key = name.toLowerCase();
    let seriesId = nameToId.get(key);
    if (!seriesId) {
      const series = createEmptySeries(name);
      seriesId = series.id;
      nameToId.set(key, seriesId);
      seriesById[seriesId] = series;
    }
    const series = seriesById[seriesId]!;
    if (!series.memberProjectIds.includes(projectId)) {
      series.memberProjectIds = [...series.memberProjectIds, projectId];
      series.updatedAt = new Date().toISOString();
    }
    projectToSeriesId[projectId] = seriesId;
  }

  return { seriesById, projectToSeriesId };
}
