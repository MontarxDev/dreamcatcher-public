import { useMemo, useState } from "react";
import { AiProgress } from "@/components/ui/AiProgress";
import { ChangeDiff, changeSummary } from "@/components/ui/ChangeDiff";
import { manuscriptAiRoute } from "@/ai/manuscriptAiRoute";
import { htmlToPlain } from "@/domain/analyze/htmlToPlain";
import { cleanupOfferDescription } from "@/domain/cleanup/cleanupOfferCopy";
import { Button } from "@/components/ui/button";
import { OverlayDialog } from "@/components/ui/OverlayDialog";
import {
  useFirstTimeCleanupStore,
  type CleanupReviewEntry,
} from "@/stores/firstTimeCleanupStore";

export function FirstTimeCleanupModal() {
  const phase = useFirstTimeCleanupStore((s) => s.phase);
  if (phase === "idle" || phase === "done") return null;
  return <FirstTimeCleanupModalBody />;
}

function FirstTimeCleanupModalBody() {
  const phase = useFirstTimeCleanupStore((s) => s.phase);
  const progressIndex = useFirstTimeCleanupStore((s) => s.progressIndex);
  const progressTotal = useFirstTimeCleanupStore((s) => s.progressTotal);
  const entries = useFirstTimeCleanupStore((s) => s.entries);
  const decline = useFirstTimeCleanupStore((s) => s.decline);
  const start = useFirstTimeCleanupStore((s) => s.start);
  const cancelRunning = useFirstTimeCleanupStore((s) => s.cancelRunning);
  const accept = useFirstTimeCleanupStore((s) => s.accept);
  const skip = useFirstTimeCleanupStore((s) => s.skip);
  const undecide = useFirstTimeCleanupStore((s) => s.undecide);
  const acceptAllRemaining = useFirstTimeCleanupStore(
    (s) => s.acceptAllRemaining,
  );
  const skipAll = useFirstTimeCleanupStore((s) => s.skipAll);
  const submit = useFirstTimeCleanupStore((s) => s.submit);
  const backToReview = useFirstTimeCleanupStore((s) => s.backToReview);
  const discard = useFirstTimeCleanupStore((s) => s.discard);
  const finishReview = useFirstTimeCleanupStore((s) => s.finishReview);
  const [aiSecondPass, setAiSecondPass] = useState(false);
  const aiAvailable = manuscriptAiRoute().kind !== "unavailable";

  const pending = useMemo(
    () => entries.filter((e) => e.status === "pending"),
    [entries],
  );

  const accepted = entries.filter((e) => e.status === "accepted");
  const kept = entries.filter((e) => e.status === "skipped" && e.afterHtml !== e.beforeHtml);

  const onClose = () => {
    if (phase === "offer") decline();
    else if (phase === "running") cancelRunning();
    // Closing the review writes nothing and refreshes nothing.
    else if (phase === "review" || phase === "confirm") discard();
    // refreshing: ignore dismiss
  };

  const title =
    phase === "offer"
      ? "Clean up manuscript?"
      : phase === "running"
        ? "Cleaning chapters…"
        : phase === "refreshing"
          ? "Applying cleanup…"
          : phase === "confirm"
            ? "Apply these cleanups?"
            : "Review chapter cleanup";

  return (
    <OverlayDialog
      open
      onClose={phase === "refreshing" ? () => undefined : onClose}
      titleId="dc-first-cleanup-title"
      zClass="z-[var(--dc-z-modal)]"
      panelClassName="flex max-h-[90vh] w-[min(94vw,80rem)] max-w-none flex-col rounded-2xl bg-[var(--dc-panel-solid,#fff)] p-6 shadow-xl"
    >
      <h2
        id="dc-first-cleanup-title"
        className="dc-serif text-xl text-[var(--dc-ink)]"
      >
        {title}
      </h2>

      {phase === "offer" && (
        <>
          <p className="mt-2 text-sm leading-relaxed text-[var(--dc-ink-muted)]">
            {cleanupOfferDescription()}
          </p>
          {aiAvailable ? (
            <label className="mt-4 flex items-start gap-2 text-sm text-[var(--dc-ink)]">
              <input
                type="checkbox"
                className="mt-0.5"
                checked={aiSecondPass}
                onChange={(e) => setAiSecondPass(e.target.checked)}
              />
              <span>Also run an AI cleanup as a second pass</span>
            </label>
          ) : null}
          <div className="mt-6 flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={decline}>
              No
            </Button>
            <Button
              type="button"
              onClick={() => void start(aiAvailable && aiSecondPass ? { aiSecondPass: true } : undefined)}
            >
              Yes, clean up
            </Button>
          </div>
        </>
      )}

      {phase === "running" && (
        <>
          <AiProgress
            className="mt-4"
            label={`Cleaning chapter ${progressIndex || 1} of ${progressTotal || "…"}`}
          />
          <div className="mt-6 flex justify-end">
            <Button type="button" variant="outline" onClick={cancelRunning}>
              Cancel
            </Button>
          </div>
        </>
      )}

      {phase === "refreshing" && (
        <AiProgress
          className="mt-4"
          label={
            progressTotal
              ? `Updating the Story Bible from cleaned chapter ${progressIndex} of ${progressTotal}`
              : "Writing the chapters you chose…"
          }
        />
      )}

      {phase === "review" && (
        <>
          <p className="mt-2 text-sm text-[var(--dc-ink-muted)]">
            For each chapter choose <strong className="text-[var(--dc-ink)]">Use cleaned</strong> or{" "}
            <strong className="text-[var(--dc-ink)]">Keep original</strong>. Nothing is written until you press
            Submit and confirm.
          </p>
          <div data-dc-dialog-body="" className="mt-4 min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
            {entries.map((entry) => (
              <ReviewCard
                key={entry.docId}
                entry={entry}
                onAccept={() => accept(entry.docId)}
                onSkip={() => skip(entry.docId)}
                onUndecide={() => undecide(entry.docId)}
              />
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-[var(--dc-border)] pt-4">
            {pending.length > 0 ? (
              <span className="mr-auto text-sm text-[var(--dc-ink-muted)]" data-testid="cleanup-left">
                {pending.length} chapter{pending.length === 1 ? "" : "s"} still to decide
              </span>
            ) : null}
            <Button type="button" variant="outline" disabled={pending.length === 0} onClick={skipAll}>
              Keep all remaining
            </Button>
            <Button type="button" variant="outline" disabled={pending.length === 0} onClick={acceptAllRemaining}>
              Use cleaned for all remaining
            </Button>
            <Button type="button" disabled={pending.length > 0} onClick={submit} data-testid="cleanup-submit">
              Submit
            </Button>
          </div>
        </>
      )}

      {phase === "confirm" && (
        <>
          <div className="mt-3 space-y-3 text-base text-[var(--dc-ink)]" data-testid="cleanup-summary">
            {accepted.length > 0 ? (
              <>
                <p>
                  <strong>{accepted.length}</strong> chapter{accepted.length === 1 ? "" : "s"} will be replaced with
                  the cleaned text: {accepted.map((e) => e.title).join(", ")}.
                </p>
                <p className="text-sm text-[var(--dc-ink-muted)]">
                  A “Before cleanup” version of each is saved first (Chapter versions). Then the Story Bible updates
                  from {accepted.length === 1 ? "that chapter" : "those chapters"} only.
                </p>
              </>
            ) : (
              <p>No chapter will change — you kept every original.</p>
            )}
            {kept.length > 0 ? (
              <p className="text-sm text-[var(--dc-ink-muted)]">
                Kept as they are: {kept.map((e) => e.title).join(", ")}.
              </p>
            ) : null}
          </div>
          <div className="mt-6 flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={backToReview}>
              Back
            </Button>
            <Button type="button" onClick={() => void finishReview()} data-testid="cleanup-apply">
              {accepted.length > 0
                ? `Yes, apply ${accepted.length} cleanup${accepted.length === 1 ? "" : "s"}`
                : "Close"}
            </Button>
          </div>
        </>
      )}
    </OverlayDialog>
  );
}

function ReviewCard({
  entry,
  onAccept,
  onSkip,
  onUndecide,
}: {
  entry: CleanupReviewEntry;
  onAccept: () => void;
  onSkip: () => void;
  onUndecide: () => void;
}) {
  const statusLabel =
    entry.status === "accepted"
      ? "Use cleaned"
      : entry.status === "skipped"
        ? "Keep original"
        : entry.status === "failed"
          ? "Failed — kept original"
          : null;
  const before = useMemo(() => htmlToPlain(entry.beforeHtml), [entry.beforeHtml]);
  const after = useMemo(() => htmlToPlain(entry.afterHtml), [entry.afterHtml]);
  const changed = before !== after;
  const pane =
    "mt-1 max-h-72 overflow-y-auto rounded-lg border border-[var(--dc-border)] bg-[var(--dc-surface,#fff)] p-3 text-sm leading-relaxed text-[var(--dc-ink)]";

  return (
    <div
      className="rounded-xl border-2 border-[var(--dc-border)] bg-[var(--dc-panel,#fff)] p-3 data-[decided=true]:opacity-90"
      data-decided={entry.status !== "pending"}
      data-testid={`cleanup-card-${entry.docId}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="dc-serif text-lg text-[var(--dc-ink)]">{entry.title}</h3>
        <div className="flex items-center gap-2">
          {changed ? (
            <span className="text-xs text-[var(--dc-ink-muted)]">{changeSummary(before, after)}</span>
          ) : null}
          {statusLabel ? (
            <span className="shrink-0 rounded-full bg-[var(--dc-toast-info-bg)] px-2.5 py-0.5 text-sm font-semibold text-[var(--dc-accent-text)]">
              {statusLabel}
            </span>
          ) : null}
        </div>
      </div>
      {entry.error && entry.status === "failed" ? (
        <p className="mt-1 text-sm text-[var(--dc-danger-fg,#b91c1c)]">{entry.error}</p>
      ) : null}
      {changed ? (
        <div className="mt-2 grid gap-3 md:grid-cols-2">
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-[var(--dc-ink-muted)]">
              Before <span className="normal-case tracking-normal">(removed words marked)</span>
            </div>
            <ChangeDiff before={before} after={after} side="before" className={pane} />
          </div>
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-[var(--dc-ink-muted)]">
              After <span className="normal-case tracking-normal">(new words marked)</span>
            </div>
            <ChangeDiff before={before} after={after} side="after" className={pane} />
          </div>
        </div>
      ) : null}
      <div className="mt-3 flex justify-end gap-2">
        {entry.status === "pending" ? (
          <>
            <Button type="button" variant="outline" size="sm" onClick={onSkip}>
              Keep original
            </Button>
            <Button type="button" size="sm" onClick={onAccept}>
              Use cleaned
            </Button>
          </>
        ) : entry.status !== "failed" && changed ? (
          <Button type="button" variant="outline" size="sm" onClick={onUndecide}>
            Change my choice
          </Button>
        ) : null}
      </div>
    </div>
  );
}
