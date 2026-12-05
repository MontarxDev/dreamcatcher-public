import { bibleApi } from "@/domain/bible/api";
import { purgeAllBibleTrash } from "@/domain/bible/bibleTrash";
import { parseBibleData, type StoryBibleData } from "@/domain/bible/types";
import { isBibleTrashKind, type RecycleBinRow } from "@/domain/delete/trashTypes";
import { imageRepoApi } from "@/domain/images/imageRepo";
import { projectsApi } from "@/domain/projects/api";

export type EmptyBinAttemptResult = {
  /** Rows we attempted to clear from the snapshot. */
  attempted: number;
  failures: string[];
};

function errMsg(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function isNotFound(err: unknown): boolean {
  const m = errMsg(err).toLowerCase();
  return m.includes("not found") || m.includes("no such");
}

/** True if this failure can be ignored during bulk empty (already gone). */
export function isIgnorablePurgeError(err: unknown): boolean {
  return isNotFound(err);
}


/**
 * Permanently remove every item in a Recycling Bin snapshot, in bulk.
 * Does not touch UI state (local trash, store refresh) — caller handles that.
 *
 * Order matters: images → documents (except those under purged projects) →
 * bible trash bulk per project → projects last (cascade cleans remaining docs).
 * Continues past individual failures so one bad row cannot leave the rest stuck.
 */
export async function emptyRecycleBinRows(
  rows: RecycleBinRow[],
  opts?: {
    mutateBible?: (
      projectId: string,
      mut: (data: StoryBibleData) => StoryBibleData,
    ) => Promise<void>;
  },
): Promise<EmptyBinAttemptResult> {
  const failures: string[] = [];
  const attempted = rows.length;
  if (attempted === 0) return { attempted: 0, failures: [] };

  const mutateBible =
    opts?.mutateBible ??
    (async (projectId, mut) => {
      const rec = await bibleApi.getStoryBible(projectId);
      const data = mut(parseBibleData(rec.dataJson));
      await bibleApi.saveStoryBible(projectId, rec.enabled, data);
    });

  const projectPurgeIds = new Set(
    rows.filter((r) => r.kind === "project").map((r) => r.refId),
  );

  // 1) Images first (before project purge may remove project context)
  for (const row of rows) {
    if (row.kind !== "image" || !row.projectId) continue;
    try {
      await imageRepoApi.purge(row.projectId, row.refId);
    } catch (err) {
      if (!isIgnorablePurgeError(err)) {
        failures.push(`${row.title}: ${errMsg(err)}`);
      }
    }
  }

  // 2) Documents not owned by a project we are about to purge
  for (const row of rows) {
    if (row.kind !== "document") continue;
    if (row.projectId && projectPurgeIds.has(row.projectId)) continue;
    try {
      await projectsApi.purgeDocument(row.refId);
    } catch (err) {
      if (!isIgnorablePurgeError(err)) {
        failures.push(`${row.title}: ${errMsg(err)}`);
      }
    }
  }

  // 3) Bible trash — one clear per project (characters/locations/factions/beats/scenes)
  const bibleProjects = new Set<string>();
  for (const row of rows) {
    if (isBibleTrashKind(row.kind) && row.projectId) {
      bibleProjects.add(row.projectId);
    }
  }
  for (const projectId of bibleProjects) {
    try {
      await mutateBible(projectId, (data) => purgeAllBibleTrash(data));
    } catch (err) {
      if (!isIgnorablePurgeError(err)) {
        failures.push(`Story Bible trash (${projectId}): ${errMsg(err)}`);
      }
    }
  }

  // 4) Projects last (CASCADE removes remaining docs/bible in DB)
  // Permanent purge always detaches series membership (P2-17). Soft-delete keeps it.
  for (const row of rows) {
    if (row.kind !== "project") continue;
    try {
      try {
        const { useSeriesStore } = await import("@/stores/seriesStore");
        useSeriesStore.getState().removeProjectFromSeries(row.refId);
      } catch {
        /* series store optional during tests */
      }
      await projectsApi.purgeProject(row.refId);
    } catch (err) {
      if (!isIgnorablePurgeError(err)) {
        failures.push(`${row.title}: ${errMsg(err)}`);
      }
    }
  }

  return { attempted, failures };
}
