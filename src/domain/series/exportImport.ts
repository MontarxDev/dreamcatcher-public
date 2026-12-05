/**
 * Series-level JSON export/import (no API keys, no manuscript overwrite).
 * Non-destructive: create when free; confirm required on id/name collision.
 */

import { assertNoSecrets } from "@/domain/export/buildProjectZip";
import {
  migrateSeriesRecord,
  type SeriesRecord,
} from "@/domain/series/types";

export const SERIES_EXPORT_FORMAT = "dreamcatcher.series" as const;
export const SERIES_EXPORT_VERSION = 1 as const;

export type SeriesExportPayload = {
  format: typeof SERIES_EXPORT_FORMAT;
  version: typeof SERIES_EXPORT_VERSION;
  exportedAt: string;
  series: SeriesRecord;
  /** Optional projectId → display name at export time (hints only). */
  memberNames?: Record<string, string>;
};

export type SeriesCollision = {
  byId: SeriesRecord | null;
  byName: SeriesRecord | null;
  /** Primary series that would be replaced on confirm. */
  conflicting: SeriesRecord;
  reason: "id" | "name" | "both";
};

export type SeriesStoreSlice = {
  seriesById: Record<string, SeriesRecord>;
  projectToSeriesId: Record<string, string>;
};

export type ApplySeriesImportOptions =
  | { mode: "create" }
  | {
      mode: "replace";
      /** Local series id to overwrite (kept for membership stability). */
      targetId: string;
      /** Extra series ids to remove (e.g. name collision when id also collides). */
      alsoRemoveIds?: string[];
    };

export function buildSeriesExportPayload(
  series: SeriesRecord,
  memberNames?: Record<string, string>,
): SeriesExportPayload {
  const payload: SeriesExportPayload = {
    format: SERIES_EXPORT_FORMAT,
    version: SERIES_EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    series: {
      ...series,
      name: series.name.trim(),
      codex: series.codex,
      timeline: series.timeline,
      bookSynopses: { ...series.bookSynopses },
      memberProjectIds: [...series.memberProjectIds],
    },
  };
  if (memberNames && Object.keys(memberNames).length > 0) {
    payload.memberNames = { ...memberNames };
  }
  return payload;
}

/** Serialize and block secret-like strings (same policy as project zip export). */
export function serializeSeriesExport(payload: SeriesExportPayload): string {
  const json = JSON.stringify(payload, null, 2);
  assertNoSecrets(json);
  return json;
}

export function parseSeriesExport(json: string): SeriesExportPayload {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new Error("Invalid series export: not valid JSON.");
  }
  if (!raw || typeof raw !== "object") {
    throw new Error("Invalid series export: expected an object.");
  }
  const o = raw as Record<string, unknown>;
  if (o.format !== SERIES_EXPORT_FORMAT) {
    throw new Error(
      `Invalid series export: expected format "${SERIES_EXPORT_FORMAT}".`,
    );
  }
  const version =
    typeof o.version === "number" ? o.version : SERIES_EXPORT_VERSION;
  if (version > SERIES_EXPORT_VERSION) {
    throw new Error(
      `Unsupported series export version ${version} (max ${SERIES_EXPORT_VERSION}).`,
    );
  }
  if (!o.series || typeof o.series !== "object") {
    throw new Error("Invalid series export: missing series object.");
  }
  const rawName = (o.series as { name?: unknown }).name;
  if (typeof rawName !== "string" || !rawName.trim()) {
    throw new Error("Invalid series export: series name is required.");
  }
  const series = migrateSeriesRecord(o.series);
  if (!series || !series.name.trim()) {
    throw new Error("Invalid series export: series name is required.");
  }

  let memberNames: Record<string, string> | undefined;
  if (o.memberNames && typeof o.memberNames === "object") {
    memberNames = {};
    for (const [k, v] of Object.entries(
      o.memberNames as Record<string, unknown>,
    )) {
      if (typeof v === "string" && v.trim()) memberNames[k] = v.trim();
    }
    if (Object.keys(memberNames).length === 0) memberNames = undefined;
  }

  return {
    format: SERIES_EXPORT_FORMAT,
    version: SERIES_EXPORT_VERSION,
    exportedAt:
      typeof o.exportedAt === "string"
        ? o.exportedAt
        : new Date().toISOString(),
    series,
    memberNames,
  };
}

export function findSeriesCollision(
  incoming: SeriesRecord,
  seriesById: Record<string, SeriesRecord>,
): SeriesCollision | null {
  const byId = seriesById[incoming.id] ?? null;
  const nameKey = incoming.name.trim().toLowerCase();
  let byName: SeriesRecord | null = null;
  if (nameKey) {
    for (const s of Object.values(seriesById)) {
      if (s.id === incoming.id) continue;
      if (s.name.trim().toLowerCase() === nameKey) {
        byName = s;
        break;
      }
    }
  }
  // Same record can match both id and name
  if (byId && byId.name.trim().toLowerCase() === nameKey) {
    return {
      byId,
      byName: null,
      conflicting: byId,
      reason: "id",
    };
  }
  if (byId && byName) {
    return {
      byId,
      byName,
      conflicting: byId,
      reason: "both",
    };
  }
  if (byId) {
    return { byId, byName: null, conflicting: byId, reason: "id" };
  }
  if (byName) {
    return { byId: null, byName, conflicting: byName, reason: "name" };
  }
  return null;
}

function touch(series: SeriesRecord): SeriesRecord {
  return { ...series, updatedAt: new Date().toISOString() };
}

/**
 * Pure apply: never touches manuscripts/Bible/secrets.
 * Create skips members already owned by another series.
 * Replace keeps targetId; optionally removes alsoRemoveIds first.
 */
export function applySeriesImport(
  state: SeriesStoreSlice,
  incoming: SeriesRecord,
  options: ApplySeriesImportOptions,
): SeriesStoreSlice {
  if (options.mode === "create") {
    return applyCreate(state, incoming);
  }
  return applyReplace(state, incoming, options.targetId, options.alsoRemoveIds);
}

function applyCreate(
  state: SeriesStoreSlice,
  incoming: SeriesRecord,
): SeriesStoreSlice {
  if (state.seriesById[incoming.id]) {
    throw new Error(
      "Series id already exists — confirm replace instead of create.",
    );
  }
  for (const s of Object.values(state.seriesById)) {
    if (s.name.trim().toLowerCase() === incoming.name.trim().toLowerCase()) {
      throw new Error(
        "Series name already exists — confirm replace instead of create.",
      );
    }
  }

  const freeMembers = incoming.memberProjectIds.filter((pid) => {
    const owner = state.projectToSeriesId[pid];
    return !owner || owner === incoming.id;
  });

  const series: SeriesRecord = touch({
    ...incoming,
    memberProjectIds: freeMembers,
  });

  const seriesById = { ...state.seriesById, [series.id]: series };
  const projectToSeriesId = { ...state.projectToSeriesId };
  for (const pid of freeMembers) {
    projectToSeriesId[pid] = series.id;
  }
  return { seriesById, projectToSeriesId };
}

function applyReplace(
  state: SeriesStoreSlice,
  incoming: SeriesRecord,
  targetId: string,
  alsoRemoveIds?: string[],
): SeriesStoreSlice {
  let seriesById = { ...state.seriesById };
  let projectToSeriesId = { ...state.projectToSeriesId };

  const removeIds = new Set(
    (alsoRemoveIds ?? []).filter((id) => id && id !== targetId),
  );
  for (const rid of removeIds) {
    const doomed = seriesById[rid];
    if (doomed) {
      for (const pid of doomed.memberProjectIds) {
        if (projectToSeriesId[pid] === rid) delete projectToSeriesId[pid];
      }
      delete seriesById[rid];
    }
  }

  const existing = seriesById[targetId];
  if (!existing) {
    // Target gone after cleanup — fall back to create under targetId
    const created = touch({
      ...incoming,
      id: targetId,
    });
    seriesById[targetId] = created;
    const freeMembers = created.memberProjectIds.filter((pid) => {
      const owner = projectToSeriesId[pid];
      return !owner || owner === targetId;
    });
    seriesById[targetId] = { ...created, memberProjectIds: freeMembers };
    for (const pid of freeMembers) projectToSeriesId[pid] = targetId;
    return { seriesById, projectToSeriesId };
  }

  // Detach current target members, then reattach from import (without stealing)
  for (const pid of existing.memberProjectIds) {
    if (projectToSeriesId[pid] === targetId) delete projectToSeriesId[pid];
  }

  const freeMembers = incoming.memberProjectIds.filter((pid) => {
    const owner = projectToSeriesId[pid];
    return !owner || owner === targetId;
  });

  seriesById[targetId] = touch({
    ...incoming,
    id: targetId,
    memberProjectIds: freeMembers,
    createdAt: existing.createdAt,
  });

  for (const pid of freeMembers) {
    projectToSeriesId[pid] = targetId;
  }

  return { seriesById, projectToSeriesId };
}

export function suggestedSeriesExportFilename(seriesName: string): string {
  const safe = seriesName
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64);
  return `dreamcatcher-series-${safe || "untitled"}.json`;
}

/** Collision confirm copy for UI. */
export function seriesCollisionConfirmCopy(collision: SeriesCollision): {
  title: string;
  description: string;
  confirmLabel: string;
} {
  const name = collision.conflicting.name;
  if (collision.reason === "both" && collision.byName) {
    return {
      title: `Replace series “${name}”?`,
      description: `Import collides with an existing series by id (“${collision.byId?.name}”) and another by name (“${collision.byName.name}”). Confirming replaces the id match and removes the name-only series. Manuscripts and Story Bibles are not modified.`,
      confirmLabel: "Replace series data",
    };
  }
  if (collision.reason === "id") {
    return {
      title: `Replace series “${name}”?`,
      description: `A series with this export id already exists. Confirming overwrites its Codex, timeline, and membership metadata. Manuscripts and Story Bibles are not modified.`,
      confirmLabel: "Replace series data",
    };
  }
  return {
    title: `Replace series “${name}”?`,
    description: `A series named “${name}” already exists. Confirming overwrites its Codex, timeline, and membership metadata. Manuscripts and Story Bibles are not modified.`,
    confirmLabel: "Replace series data",
  };
}
