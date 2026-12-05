import { useCallback, useEffect, useRef } from "react";
import {
  createIdleBibleSyncScheduler,
  type IdleBibleSyncScheduler,
} from "@/domain/bibleSync/idleChapterSync";

/**
 * Quiet chapter Bible sync: returns a stable `notifyEdit()` for the editor's
 * onUpdate. Fires {@link IDLE_BIBLE_SYNC_MS} after the last edit. Switching
 * documents (the editor remounts per doc, Home unmounts it) hands a pending
 * update to the carry-over queue: it still runs for the chapter it was for,
 * on that chapter's saved text, subject to the same gates (live-pass r2).
 */
export function useIdleBibleSync(
  documentId: string,
  getBodyHtml: (docId: string) => string,
): () => void {
  const docIdRef = useRef(documentId);
  docIdRef.current = documentId;
  const getBodyRef = useRef(getBodyHtml);
  getBodyRef.current = getBodyHtml;
  const schedulerRef = useRef<IdleBibleSyncScheduler | null>(null);

  useEffect(() => {
    const scheduler = createIdleBibleSyncScheduler({
      getBodyHtml: (docId) => getBodyRef.current(docId),
    });
    schedulerRef.current = scheduler;
    return () => {
      scheduler.dispose();
      if (schedulerRef.current === scheduler) schedulerRef.current = null;
    };
  }, [documentId]);

  return useCallback(() => {
    schedulerRef.current?.noteEdit(docIdRef.current);
  }, []);
}
