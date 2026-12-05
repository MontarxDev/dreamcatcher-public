import { runChapterBibleSyncSingleFlight } from "@/domain/bibleSync/idleChapterSync";

export type CleanedChapter = { docId: string; title: string; html: string };

export type RefreshBibleForChaptersResult = {
  /** Chapters the sync finished for. */
  updated: number;
  failed: number;
  /** New Characters / Locations / Factions added straight away. */
  added: number;
  /** Suggestions left for the Story Bible review list. */
  queued: number;
};

/**
 * After an accepted cleanup, update the Story Bible from only the chapters
 * that changed (tester round: the old path re-ran a whole-book Analyze, which
 * doubled the import's cost when it overlapped the first fill). Uses the same
 * single-flight per-chapter sync as "Update Bible from this chapter", so a
 * run already going for a chapter is shared, never duplicated.
 */
export async function refreshBibleForChapters(
  chapters: CleanedChapter[],
  opts: {
    onProgress?: (done: number, total: number, title: string) => void;
    signal?: AbortSignal;
    /** Injected for tests. */
    sync?: typeof runChapterBibleSyncSingleFlight;
  } = {},
): Promise<RefreshBibleForChaptersResult> {
  const sync = opts.sync ?? runChapterBibleSyncSingleFlight;
  const out: RefreshBibleForChaptersResult = { updated: 0, failed: 0, added: 0, queued: 0 };
  for (let i = 0; i < chapters.length; i++) {
    if (opts.signal?.aborted) break;
    const ch = chapters[i]!;
    opts.onProgress?.(i + 1, chapters.length, ch.title);
    const r = await sync({
      documentId: ch.docId,
      title: ch.title,
      bodyHtmlOrPlain: ch.html,
      manual: false,
      signal: opts.signal,
    });
    if (r.status === "synced") {
      out.updated += 1;
      out.added += r.result.addedCharacters + r.result.addedLocations + r.result.addedFactions;
      out.queued += r.result.reviewQueued;
    } else if (r.status === "error") {
      out.failed += 1;
    }
  }
  return out;
}
