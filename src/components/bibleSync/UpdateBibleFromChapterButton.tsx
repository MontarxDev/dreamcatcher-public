import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { aiOfflineHint, useCanUseAi } from "@/ai/canUseAi";
import {
  isManualBibleSyncInFlight,
  runChapterBibleSyncSingleFlight,
  subscribeBibleSyncInFlight,
} from "@/domain/bibleSync/idleChapterSync";
import { BIBLE_OFF_SYNC_MESSAGE } from "@/domain/bible/bibleOnOffCopy";
import { isExcludedFromAi } from "@/domain/projects/excludeFromAi";
import { flushPendingManuscriptSave } from "@/lib/flushPendingSaves";
import { cn } from "@/lib/utils";
import { useBibleStore } from "@/stores/bibleStore";
import { useProjectStore } from "@/stores/projectStore";
import { toast } from "@/stores/toastStore";

/**
 * “Update Bible from this chapter”: one chapter-scoped sync of the active
 * document through the shared single-flight wrapper (manual: true), so it
 * shares idle-sync de-duplication and hash recording. The result toast
 * (“Added N · M need review.”) comes from the sync itself.
 */
const IDLE_LABEL = "Update Bible from this chapter";

/**
 * Shared logic for “Update Bible from this chapter”: the button below and the
 * Story Bible “More actions” menu item both use it, so they can never disagree
 * about when the update is blocked, running, or what it says.
 */
export function useUpdateBibleFromChapter() {
  const canAi = useCanUseAi();
  const bibleOn = useBibleStore((s) => s.enabled);
  const setBibleEnabled = useBibleStore((s) => s.setEnabled);
  const doc = useProjectStore(
    (s) => s.documents.find((d) => d.id === s.activeDocumentId) ?? null,
  );
  const [clicked, setClicked] = useState(false);
  // Shared state: a manual run started from the other button (Bible modal /
  // Analyze panel) spins here too. Idle runs stay quiet (a click preempts them).
  const sharedRun = useSyncExternalStore(subscribeBibleSyncInFlight, () =>
    isManualBibleSyncInFlight(doc?.id),
  );
  const running = clicked || sharedRun;
  // Guards the async flush gap before `running` re-renders (double click).
  const inFlight = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const usable = doc && doc.kind === "document" && !doc.deletedAt;
  const blocked = !usable
    ? "Open a chapter first"
    : isExcludedFromAi(doc)
      ? "This chapter is hidden from AI"
      : !bibleOn
        ? BIBLE_OFF_SYNC_MESSAGE
        : !canAi
          ? aiOfflineHint()
          : null;

  const inactive = running || Boolean(blocked);

  const run = async () => {
    if (inactive || inFlight.current) return;
    if (!useProjectStore.getState().activeDocument()) return;
    inFlight.current = true;
    setClicked(true);
    try {
      // M1: persist the editor's pending autosave first, so the sync reads
      // (and hashes) the latest chapter text, not a debounced-stale body.
      try {
        await flushPendingManuscriptSave();
      } catch {
        // A failed disk write doesn't change the in-memory body; sync anyway.
      }
      const live = useProjectStore.getState().activeDocument();
      if (!live) return;
      const out = await runChapterBibleSyncSingleFlight({
        documentId: live.id,
        title: live.title,
        bodyHtmlOrPlain: live.body,
        excludeFromAi: live.excludeFromAi,
        manual: true,
      });
      // "synced" already toasted from runChapterBibleSync (manual) — no double toast.
      if (out.status === "error") toast("Bible update failed — try again", "error");
      else if (out.status === "aborted") toast("Bible update stopped", "info");
    } finally {
      inFlight.current = false;
      if (mounted.current) setClicked(false);
    }
  };

  return {
    doc,
    running,
    blocked,
    inactive,
    run,
    turnOnBible: () => void setBibleEnabled(true),
    title:
      blocked ??
      `Add new names from “${doc?.title || "this chapter"}” to the Story Bible; anything uncertain goes to review`,
  };
}

export function UpdateBibleFromChapterButton({
  className,
  wrapperClassName,
}: {
  /** Extra classes for the button itself. */
  className?: string;
  /** Extra classes for the wrapper holding the button + inline hint. */
  wrapperClassName?: string;
}) {
  const { running, blocked, inactive, run, turnOnBible, title } =
    useUpdateBibleFromChapter();
  const hintId = useId();

  // M4: `aria-disabled` (not `disabled`) keeps the button focusable, so
  // keyboard and screen-reader users reach it and hear why it's unavailable
  // via aria-describedby; clicks are ignored while inactive.
  // PR40 M4: the idle label is always laid out (invisible while running) so
  // the button keeps its width during "Updating…" and the toolbar doesn't
  // reflow. PR40 N1: the blocked reason is visible inline, not tooltip-only.
  const label = running ? "Updating…" : IDLE_LABEL;
  return (
    <span className={cn("inline-flex flex-col items-start gap-0.5", wrapperClassName)}>
      <button
        type="button"
        className={cn(
          "inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-[var(--dc-border)] px-3 py-2 text-sm text-[var(--dc-ink)] hover:bg-[var(--dc-hover-fill)] aria-disabled:cursor-not-allowed aria-disabled:opacity-55",
          className,
        )}
        aria-disabled={inactive || undefined}
        aria-busy={running}
        aria-describedby={blocked ? hintId : undefined}
        title={title}
        onClick={() => void run()}
      >
        {running ? (
          <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />
        ) : (
          <RefreshCw className="size-4 shrink-0" aria-hidden />
        )}
        <span className="inline-grid">
          <span
            aria-hidden="true"
            data-width-reserve=""
            className="invisible col-start-1 row-start-1"
          >
            {IDLE_LABEL}
          </span>
          <span className="col-start-1 row-start-1 text-left">{label}</span>
        </span>
      </button>
      {blocked && (
        <span
          id={hintId}
          className="max-w-[18rem] text-xs leading-snug text-[var(--dc-ink-muted)]"
        >
          {blocked}
        </span>
      )}
      {blocked === BIBLE_OFF_SYNC_MESSAGE && (
        // Offer the fix instead of a dead end. Turning the Bible on doesn't
        // start an update by itself; the writer clicks Update when ready.
        <button
          type="button"
          className="text-xs font-medium text-[var(--dc-accent-text)] underline underline-offset-2 hover:opacity-80"
          onClick={turnOnBible}
        >
          Turn on Story Bible
        </button>
      )}
    </span>
  );
}
