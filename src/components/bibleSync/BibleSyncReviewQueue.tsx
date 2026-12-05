import { useMemo, useState } from "react";
import { seriesNameSourceForProject } from "@/domain/bibleSync/knownNames";
import {
  describeReviewItem,
  resolveReviewItem,
  reviewItemsForProject,
  undoReviewResolve,
  type ReviewResolveAction,
} from "@/domain/bibleSync/reviewResolve";
import { cn } from "@/lib/utils";
import { useBibleStore } from "@/stores/bibleStore";
import { useBibleSyncStore } from "@/stores/bibleSyncStore";
import { toast } from "@/stores/toastStore";

/** Review items waiting for the open project. */
export function useBibleSyncReviewCount(): number {
  const projectId = useBibleStore((s) => s.projectId);
  const queue = useBibleSyncStore((s) => s.reviewQueue);
  return useMemo(() => reviewItemsForProject(queue, projectId).length, [queue, projectId]);
}

/** Accessible name for a control that opens the review queue (M2). */
export function reviewCountLabel(count: number): string {
  return count === 1
    ? "1 Story Bible item needs review"
    : `${count} Story Bible items need review`;
}

/** Small accent count pill (hidden at 0). */
export function ReviewCountBadge({
  count,
  className,
}: {
  count: number;
  className?: string;
}) {
  if (count <= 0) return null;
  return (
    <span
      className={cn(
        "inline-flex min-w-[1.25rem] items-center justify-center rounded-full bg-[var(--dc-accent)] px-1.5 text-xs font-semibold leading-5 text-[var(--dc-on-accent)]",
        className,
      )}
      aria-label={`${count} Bible update${count === 1 ? "" : "s"} to review`}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
}

const actionBtn =
  "rounded-md border border-[var(--dc-border)] px-2 py-1 text-xs text-[var(--dc-ink)] hover:bg-[var(--dc-hover-fill)]";

/**
 * Chapter-sync review queue for the open project: items that were not safe
 * to auto-apply. Apply / Create anyway / Merge act on that single item
 * against the live Bible; Dismiss uses the store's `dismiss` so the item
 * stays dismissed on later syncs. Nothing here applies silently.
 */
export function BibleSyncReviewQueue({ className }: { className?: string }) {
  const projectId = useBibleStore((s) => s.projectId);
  const data = useBibleStore((s) => s.data);
  const queue = useBibleSyncStore((s) => s.reviewQueue);
  const dismiss = useBibleSyncStore((s) => s.dismiss);
  const [notice, setNotice] = useState<{ id: string; text: string } | null>(null);

  const views = useMemo(() => {
    const series = seriesNameSourceForProject(projectId);
    const extra = series ? [series.source] : [];
    return reviewItemsForProject(queue, projectId).map((item) =>
      describeReviewItem(item, data, { knownExtra: extra }),
    );
  }, [queue, projectId, data]);

  const run = (id: string, kind: ReviewResolveAction) => {
    const out = resolveReviewItem(id, kind);
    if (out.ok) {
      setNotice(null);
      const undo = out.undo;
      toast(
        out.message,
        "success",
        undo
          ? {
              action: {
                label: "Undo",
                onClick: () => {
                  const u = undoReviewResolve(undo);
                  toast(u.message, u.ok ? "info" : "error");
                },
              },
            }
          : undefined,
      );
    } else {
      setNotice({ id, text: out.message });
    }
  };

  if (views.length === 0) {
    return (
      <p className={cn("text-xs text-[var(--dc-ink-muted)]", className)}>
        Nothing to review. When a chapter update isn’t sure about something, it lands
        here instead of changing your Bible.
      </p>
    );
  }

  return (
    <ul className={cn("space-y-2", className)} aria-label="Bible updates to review">
      {views.map((v) => (
        <li
          key={v.id}
          className="rounded-lg border border-[var(--dc-border)] bg-[var(--dc-panel-solid)] px-3 py-2 text-sm"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-[var(--dc-tool-bar)] px-2 py-0.5 text-xs text-[var(--dc-ink)] ring-1 ring-[var(--dc-border)]">
              {v.kindLabel}
            </span>
            <span className="font-medium text-[var(--dc-ink)]">{v.title}</span>
          </div>
          {v.reason && (
            <p className="mt-1 break-words text-xs text-[var(--dc-ink-muted)]">{v.reason}</p>
          )}
          {v.changes.length > 0 && (
            <ul className="mt-1 space-y-0.5 text-xs text-[var(--dc-ink)]" aria-label="Changes">
              {v.changes.map((c, i) => (
                <li key={`${c.field}:${i}`} className="break-words">
                  {c.mode === "replace"
                    ? `${c.label}: ${c.old || "(empty)"} → ${c.next}`
                    : `${c.label}: + ${c.next}`}
                </li>
              ))}
            </ul>
          )}
          {v.ignored.length > 0 && (
            <p className="mt-0.5 break-words text-xs text-[var(--dc-ink-muted)]">
              Not applied: {v.ignored.map((f) => `${f.key} “${f.value}”`).join("; ")} — no matching
              Bible field
            </p>
          )}
          {v.matchNames.length > 0 && (
            <p className="mt-0.5 text-xs text-[var(--dc-ink-muted)]">
              Matches: {v.matchNames.join(", ")}
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-1.5">
            {v.apply && (
              <button
                type="button"
                className={actionBtn}
                aria-label={`${v.apply.label}: ${v.subject}`}
                onClick={() => run(v.id, "apply")}
              >
                {v.apply.label}
              </button>
            )}
            {v.createAnyway && (
              <button
                type="button"
                className={actionBtn}
                aria-label={`${v.createAnyway.label}: ${v.subject}`}
                onClick={() => run(v.id, "createAnyway")}
              >
                {v.createAnyway.label}
              </button>
            )}
            {v.mergeInto && (
              <button
                type="button"
                className={actionBtn}
                title={`Add as an alias of ${v.mergeInto.name}`}
                aria-label={`Merge into ${v.mergeInto.name}: ${v.subject}`}
                onClick={() => run(v.id, "merge")}
              >
                Merge into {v.mergeInto.name}
              </button>
            )}
            <button
              type="button"
              className="rounded-md px-2 py-1 text-xs text-[var(--dc-ink-muted)] hover:bg-[var(--dc-hover-fill)] hover:text-[var(--dc-ink)]"
              aria-label={`Dismiss: ${v.subject}`}
              onClick={() => {
                if (notice?.id === v.id) setNotice(null);
                dismiss(v.id);
              }}
            >
              Dismiss
            </button>
          </div>
          {notice?.id === v.id && (
            <p role="status" className="mt-1 text-xs text-[var(--dc-warn-fg)]">
              {notice.text}
            </p>
          )}
        </li>
      ))}
    </ul>
  );
}
