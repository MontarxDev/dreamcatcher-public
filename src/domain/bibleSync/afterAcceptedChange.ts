import { canUseAi } from "@/ai/canUseAi";
import { runChapterBibleSyncSingleFlight, savedChapterHtml } from "@/domain/bibleSync/idleChapterSync";
import { useBibleStore } from "@/stores/bibleStore";
import { useProjectStore } from "@/stores/projectStore";

/** Let the editor's local save land before reading the chapter. */
export const AFTER_ACCEPT_DELAY_MS = 1500;

/**
 * Tester round, item 18: when the writer accepts an AI change (Replace /
 * Insert), update the Story Bible from THAT chapter only — no whole-book
 * analyze. Same single-flight per-chapter sync as the idle / manual paths, so
 * a sync already running for the chapter is shared; uses the background
 * model. Additions follow the usual rules (new names → review queue).
 */
export async function syncBibleAfterAcceptedChange(
  documentId: string | null | undefined,
  deps: {
    delayMs?: number;
    sync?: typeof runChapterBibleSyncSingleFlight;
    aiReady?: () => boolean;
  } = {},
): Promise<"synced" | "skipped" | "busy" | "error" | "aborted"> {
  if (!documentId) return "skipped";
  if (!(deps.aiReady ?? canUseAi)()) return "skipped";
  if (useBibleStore.getState().enabled === false) return "skipped";
  await new Promise((r) => setTimeout(r, deps.delayMs ?? AFTER_ACCEPT_DELAY_MS));
  const doc = useProjectStore.getState().documents.find((d) => d.id === documentId);
  if (!doc || doc.deletedAt || doc.excludeFromAi) return "skipped";
  const out = await (deps.sync ?? runChapterBibleSyncSingleFlight)({
    documentId,
    title: doc.title,
    bodyHtmlOrPlain: savedChapterHtml(documentId),
    excludeFromAi: doc.excludeFromAi,
    manual: false,
    background: true,
  });
  return out.status;
}
