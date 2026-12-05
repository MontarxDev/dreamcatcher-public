import { bibleScanEngine, estimateRecheckAll } from "@/domain/bibleScan/engine";
import { aiPauseLine, autoCreatesLine, chapterLine, chipText, recheckConfirmText, todayLine } from "@/domain/bibleScan/statusText";
import { latestBackgroundBatch, undoBackgroundBatch } from "@/domain/bibleScan/undoBatch";
import { useBibleScanStore } from "@/stores/bibleScanStore";
import { useBibleStore } from "@/stores/bibleStore";
import { useConfirmStore } from "@/stores/confirmStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { toast } from "@/stores/toastStore";
import { useState } from "react";

const btn =
  "inline-flex items-center whitespace-nowrap rounded-md border border-[var(--dc-border)] px-2.5 py-1.5 text-xs text-[var(--dc-ink)] hover:bg-[var(--dc-hover-fill)] disabled:opacity-50";

/**
 * Story Bible → Background sync: status, controls, today's usage, per-chapter
 * list, Undo batch. `compact` (Review open): one row with the status, Pause
 * and Show details, so the review list stays in view at 1024x640.
 */
export function BackgroundSyncPanel({ compact = false, onExpand }: { compact?: boolean; onExpand?: () => void } = {}) {
  const status = useBibleScanStore();
  const mode = useSettingsStore((s) => s.backgroundBibleScan);
  const openSettings = useSettingsStore((s) => s.openTo);
  const data = useBibleStore((s) => s.data);
  const setData = useBibleStore((s) => s.setData);
  const [busy, setBusy] = useState(false);
  const chip = chipText(status);
  const batch = latestBackgroundBatch(data);
  const undoable = batch?.cards.filter((c) => c.unedited) ?? [];
  const paused = status.state === "paused";

  if (mode === "off" || status.state === "off") {
    return (
      <p className="text-sm text-[var(--dc-ink-muted)]" data-testid="bg-sync-off">
        Background sync is off.{" "}
        <button type="button" className="underline" onClick={() => openSettings("ai")}>
          Turn it on in Settings → AI
        </button>
        .
      </p>
    );
  }

  const recheckAll = async () => {
    setBusy(true);
    try {
      const est = await estimateRecheckAll();
      const ok = await useConfirmStore.getState().ask({
        title: "Re-check all chapters with AI?",
        description: recheckConfirmText(est, status.today.cap),
        confirmLabel: est.parts > 0 ? "Re-check all" : "OK",
      });
      if (ok && est.parts > 0) {
        const n = await bibleScanEngine.recheckAll();
        toast(`Re-check queued for ${n} part${n === 1 ? "" : "s"}.`);
      }
    } finally {
      setBusy(false);
    }
  };

  const undo = async () => {
    if (!batch) return;
    const ok = await useConfirmStore.getState().ask({
      title: "Undo background sync batch?",
      description: `Moves ${undoable.length} card${undoable.length === 1 ? "" : "s"} the background sync added (and you haven't edited) to the Recycling Bin. Edited cards stay.`,
      confirmLabel: "Move to Recycling Bin",
      mode: "soft",
    });
    if (!ok) return;
    const r = undoBackgroundBatch(useBibleStore.getState().data, batch.batchId);
    if (r.removed) setData(r.data);
    toast(`Moved ${r.removed} card${r.removed === 1 ? "" : "s"} to the Recycling Bin${r.kept ? ` · kept ${r.kept} edited` : ""}.`);
  };

  const pauseBtn = (
    <button
      type="button"
      className={btn}
      data-testid="bg-sync-pause"
      onClick={() => void (paused ? bibleScanEngine.resume() : bibleScanEngine.pause())}
    >
      {paused ? "Resume" : "Pause"}
    </button>
  );

  if (compact) {
    return (
      <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm" data-testid="bg-sync-panel" data-compact="true">
        <span className="shrink-0 text-xs font-semibold uppercase tracking-wide text-[var(--dc-ink-muted)]">Background sync</span>
        <p className="min-w-0 flex-1 truncate font-medium text-[var(--dc-ink)]" data-testid="bg-sync-status" title={chip?.tooltip}>
          {chip?.text ?? "Bible background sync"}
        </p>
        {pauseBtn}
        <button type="button" className={btn} data-testid="bg-sync-details" aria-expanded={false} onClick={onExpand}>
          Show details
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-2 text-sm" data-testid="bg-sync-panel">
      <p className="font-medium text-[var(--dc-ink)]" data-testid="bg-sync-status">
        {chip?.text ?? "Bible background sync"}
      </p>
      {status.aiReason && status.state !== "paused" && (
        <p className="text-xs text-[var(--dc-ink-muted)]" data-testid="bg-sync-ai-reason">
          {aiPauseLine(status.aiReason, status)}
        </p>
      )}
      <div className="flex flex-wrap gap-1.5">
        {pauseBtn}
        {status.aiReason === "breaker" && !paused && (
          <button type="button" className={btn} data-testid="bg-sync-resume-ai" onClick={() => void bibleScanEngine.resume()}>
            Resume AI checks
          </button>
        )}
        {status.aiReason === "import_hold" && !paused && (
          <button type="button" className={btn} data-testid="bg-sync-allow-ai" onClick={() => void bibleScanEngine.allowAi()}>
            Allow AI checks
          </button>
        )}
        <button type="button" className={btn} data-testid="bg-sync-scan-now" disabled={paused} onClick={() => bibleScanEngine.scanNow()}>
          Scan now
        </button>
        <button
          type="button"
          className={btn}
          data-testid="bg-sync-recheck"
          disabled={busy || paused || mode !== "gated"}
          title={mode !== "gated" ? "AI checks are off (Settings → AI)" : undefined}
          onClick={() => void recheckAll()}
        >
          Re-check all…
        </button>
      </div>
      <p className="text-xs text-[var(--dc-ink-muted)]" data-testid="bg-sync-today">
        {todayLine(status)}
        {status.modelLabel ? ` · model: ${status.modelLabel}` : ""}
      </p>
      <p className="text-xs text-[var(--dc-ink-muted)]" data-testid="bg-sync-auto-creates">
        {autoCreatesLine(status.today)}
      </p>
      {batch && (
        <div className="flex flex-wrap items-center gap-2 text-xs" data-testid="bg-sync-batch">
          <span>
            Added by background sync ({batch.cards.length}):{" "}
            {batch.cards
              .slice(0, 6)
              .map((c) => c.name)
              .join(", ")}
            {batch.cards.length > 6 ? "…" : ""}
          </span>
          <button type="button" className={btn} disabled={!undoable.length} data-testid="bg-sync-undo" onClick={() => void undo()}>
            Undo batch{undoable.length !== batch.cards.length ? ` (${undoable.length} unedited)` : ""}
          </button>
        </div>
      )}
      {status.chapters.length > 0 && (
        <ul className="max-h-48 space-y-0.5 overflow-auto text-xs" data-testid="bg-sync-chapters">
          {status.chapters.map((c) => (
            <li key={c.docId} className="flex min-w-0 gap-2">
              <span className="min-w-0 max-w-[45%] shrink-0 truncate font-medium text-[var(--dc-ink)]">{c.title || "Untitled"}</span>
              <span className="min-w-0 truncate text-[var(--dc-ink-muted)]" data-kind={c.kind}>
                {chapterLine(c)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
