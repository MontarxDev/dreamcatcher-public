import { chunkChapterCached as chunkChapter } from "@/domain/bibleScan/chunkChapter";
import { scanStateApi } from "@/domain/bibleScan/scanState";
import { partSketch } from "@/domain/bibleScan/sketch";
import type { ScanChunk, ScanChunkRow } from "@/domain/bibleScan/types";
import { chapterSyncPlain } from "@/domain/bibleSync/chapterSyncText";

const norm = (s: string) => s.replace(/\s+/g, " ").trim();

/**
 * Parts of the chapter whose text lies entirely inside the tail an idle /
 * manual chapter sync sent (`chapterSyncPlain`). A chapter ≤ 3,500 words is
 * one part equal to that tail, so it is always covered.
 */
export function partsInsideTail(bodyHtmlOrPlain: string): ScanChunk[] {
  const tail = norm(chapterSyncPlain(bodyHtmlOrPlain));
  if (!tail) return [];
  return chunkChapter(bodyHtmlOrPlain).chunks.filter((c) => tail.includes(norm(c.text)));
}

/**
 * After an idle or manual chapter sync the AI answered: mark the parts it saw
 * as AI-checked so the background engine doesn't pay for them again.
 * Best effort (never throws); the idle path is otherwise untouched.
 */
export async function markTailCoverage(opts: {
  projectId: string | null | undefined;
  documentId: string;
  bodyHtmlOrPlain: string;
  model: string | null;
  at?: Date;
}): Promise<number> {
  if (!opts.projectId) return 0;
  try {
    const parts = partsInsideTail(opts.bodyHtmlOrPlain);
    if (!parts.length) return 0;
    const at = (opts.at ?? new Date()).toISOString();
    const rows: ScanChunkRow[] = parts.map((c) => ({
      projectId: opts.projectId!,
      documentId: opts.documentId,
      chunkHash: c.hash,
      ordinal: c.ordinal,
      words: c.words,
      localAt: at,
      aiAt: at,
      aiModel: opts.model,
      status: "ai",
      reason: null,
      failCount: 0,
      nextRetryAt: null,
      sketch: partSketch(c.text),
    }));
    await scanStateApi().upsert(rows);
    return rows.length;
  } catch {
    return 0;
  }
}
