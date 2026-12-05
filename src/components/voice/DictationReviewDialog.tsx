import { Button } from "@/components/ui/button";
import { OverlayDialog } from "@/components/ui/OverlayDialog";
import { useDictationReviewStore } from "@/stores/dictationReviewStore";

const LABELS = { on: "On topic", off: "Off topic", unsure: "Unsure" } as const;

/**
 * Review of a finished dictation when the ramble filter held something back.
 * Nothing is deleted: set-aside text is kept in Settings → Voice → Set aside.
 */
export function DictationReviewDialog() {
  const pending = useDictationReviewStore((s) => s.pending);
  const setKeep = useDictationReviewStore((s) => s.setKeep);
  const confirm = useDictationReviewStore((s) => s.confirm);
  const insertAll = useDictationReviewStore((s) => s.insertAll);
  const cancel = useDictationReviewStore((s) => s.cancel);
  if (!pending) return null;
  const keptCount = pending.segments.filter((s) => s.keep).length;
  const heldCount = pending.segments.length - keptCount;
  return (
    <OverlayDialog
      open
      onClose={cancel}
      titleId="dc-dictation-review-title"
      zClass="z-[var(--dc-z-modal)]"
      panelClassName="flex max-h-[min(88vh,40rem)] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-[var(--dc-panel-solid,#fff)] shadow-2xl"
    >
      <div data-dialog-header="" className="border-b border-[var(--dc-border)] px-5 py-3">
        <h2 id="dc-dictation-review-title" className="dc-serif text-xl">
          Review your dictation
        </h2>
        <p className="mt-1 text-xs text-[var(--dc-ink-muted)]">
          {heldCount} {heldCount === 1 ? "part was" : "parts were"} held back
          because {heldCount === 1 ? "it looks" : "they look"} unrelated to your
          story. Nothing is deleted — held-back text is saved under Settings →
          Voice → Set aside.
        </p>
        {pending.recheck && pending.recheck.asked > 0 ? (
          <p className="mt-1 text-xs text-[var(--dc-ink-muted)]" data-testid="ramble-recheck">
            {pending.recheck.asked} unclear {pending.recheck.asked === 1 ? "part was" : "parts were"} re-checked
            one at a time ({pending.recheck.resolved} settled, {pending.recheck.stillUnsure} still unclear
            {pending.recheck.failed ? "; the check stopped after an error" : ""}
            {pending.recheck.skipped > 0
              ? `; ${pending.recheck.skipped} not re-checked${pending.recheck.failed ? "" : " (limit reached)"}`
              : ""}
            ).
          </p>
        ) : null}
        <p
          className={`mt-2 rounded-md px-2 py-1 text-xs ${
            pending.plan.leavesComputer
              ? "dc-banner-warn"
              : "bg-[var(--dc-well)] text-[var(--dc-ink-muted)]"
          }`}
          role="status"
          data-testid="ramble-plan"
        >
          {pending.plan.label}
        </p>
      </div>
      <ul className="min-h-0 flex-1 space-y-2 overflow-auto px-5 py-3" data-testid="ramble-segments">
        {pending.segments.map((s) => (
          <li
            key={s.id}
            className={`flex items-start gap-3 rounded-lg border p-2 text-sm ${
              s.keep
                ? "border-[var(--dc-border)]"
                : "dc-ramble-off border-[var(--dc-border)] bg-[var(--dc-well)] text-[var(--dc-ink-muted)]"
            } ${s.label !== "on" ? "border-l-4 border-l-[var(--dc-warn-fg)]" : ""}`}
            data-keep={s.keep ? "true" : "false"}
            data-label={s.label}
          >
            <div className="min-w-0 flex-1">
              <span
                className={`mb-1 inline-block rounded px-1.5 py-0.5 text-xs font-medium ${
                  s.label === "on"
                    ? "bg-[var(--dc-success-bg)] text-[var(--dc-success-fg)]"
                    : "dc-banner-warn"
                }`}
              >
                {LABELS[s.label]}
              </span>
              <p className={`whitespace-pre-wrap break-words ${s.keep ? "" : "text-[var(--dc-ink-muted)]"}`}>{s.text}</p>
            </div>
            <div className="flex shrink-0 gap-1" role="group" aria-label={`Segment ${s.id}`}>
              <Button
                type="button"
                size="sm"
                variant={s.keep ? "default" : "outline"}
                aria-pressed={s.keep}
                aria-label={`Keep segment ${s.id}`}
                onClick={() => setKeep(s.id, true)}
              >
                Keep
              </Button>
              <Button
                type="button"
                size="sm"
                variant={s.keep ? "outline" : "default"}
                aria-pressed={!s.keep}
                aria-label={`Remove segment ${s.id} (saved to Set aside)`}
                onClick={() => setKeep(s.id, false)}
              >
                Remove
              </Button>
            </div>
          </li>
        ))}
      </ul>
      <div data-dialog-footer="" className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--dc-border)] px-5 py-3">
        <Button type="button" variant="ghost" onClick={cancel}>
          Cancel — save all to Set aside
        </Button>
        <Button type="button" variant="outline" onClick={() => void insertAll()}>
          Insert everything
        </Button>
        <Button type="button" onClick={() => void confirm()} disabled={keptCount === 0}>
          Insert kept text ({keptCount})
        </Button>
      </div>
    </OverlayDialog>
  );
}
