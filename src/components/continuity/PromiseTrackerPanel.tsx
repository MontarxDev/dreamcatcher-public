import { useEscapeToClose } from "@/components/ui/useEscapeToClose";
import {
  EMPTY_PROMISE_ITEMS,
  usePromiseTrackerStore,
} from "@/stores/promiseTrackerStore";
import { useProjectStore } from "@/stores/projectStore";
import { Check, ListTodo, Trash2, X } from "lucide-react";

/** AC-6: advisory open-thread / promise checklist (project-local). */
export function PromiseTrackerPanel() {
  const open = usePromiseTrackerStore((s) => s.panelOpen);
  const setOpen = usePromiseTrackerStore((s) => s.setPanelOpen);
  const projectId = useProjectStore((s) => s.activeProjectId);
  // Select stable slice only — never `getItems()` which can return new [] (React #185).
  const items = usePromiseTrackerStore((s) =>
    projectId
      ? (s.byProject[projectId] ?? EMPTY_PROMISE_ITEMS)
      : EMPTY_PROMISE_ITEMS,
  );
  const toggle = usePromiseTrackerStore((s) => s.toggleResolved);
  const remove = usePromiseTrackerStore((s) => s.remove);
  const clearResolved = usePromiseTrackerStore((s) => s.clearResolved);

  useEscapeToClose(open, () => setOpen(false));

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label="Promise tracker"
      className="fixed bottom-4 right-4 z-[var(--dc-z-overlay)] flex max-h-[min(70vh,28rem)] w-[min(92vw,22rem)] flex-col rounded-2xl border border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] shadow-xl">
      <div className="flex items-center justify-between border-b border-[var(--dc-border)] px-3 py-2">
        <div className="flex items-center gap-1.5 text-sm font-medium">
          <ListTodo className="size-4" />
          Promise tracker
        </div>
        <button
          type="button"
          className="dc-icon-btn-sm opacity-60 hover:opacity-100"
          onClick={() => setOpen(false)}
          aria-label="Close"
        >
          <X className="size-4" />
        </button>
      </div>
      <p className="px-3 pt-2 text-xs text-[var(--dc-muted)]">
        Advisory only — never edits the manuscript. Add threads from Continuity
        History.
      </p>
      <ul className="min-h-0 flex-1 space-y-1 overflow-auto p-3">
        {items.length === 0 ? (
          <li className="py-6 text-center text-sm text-[var(--dc-muted)]">
            No open threads yet.
          </li>
        ) : (
          items.map((item) => (
            <li
              key={item.id}
              className="flex items-start gap-2 rounded-lg border border-[var(--dc-border)] px-2 py-1.5 text-sm"
            >
              <button
                type="button"
                className="dc-icon-btn-sm mt-0.5 shrink-0 border border-[var(--dc-border)]"
                title={item.status === "open" ? "Mark resolved" : "Reopen"}
                onClick={() => projectId && toggle(projectId, item.id)}
              >
                <Check
                  className={
                    item.status === "resolved"
                      ? "size-3.5 text-green-600"
                      : "size-3.5 opacity-30"
                  }
                />
              </button>
              <span
                className={
                  item.status === "resolved"
                    ? "min-w-0 flex-1 line-through opacity-50"
                    : "min-w-0 flex-1"
                }
              >
                {item.text}
              </span>
              <button
                type="button"
                className="dc-icon-btn-sm shrink-0 opacity-50 hover:opacity-100"
                onClick={() => projectId && remove(projectId, item.id)}
                aria-label="Remove"
              >
                <Trash2 className="size-3.5" />
              </button>
            </li>
          ))
        )}
      </ul>
      {items.some((i) => i.status === "resolved") && projectId && (
        <button
          type="button"
          className="border-t border-[var(--dc-border)] px-3 py-2 text-xs text-[var(--dc-muted)] hover:bg-[var(--dc-surface)]"
          onClick={() => clearResolved(projectId)}
        >
          Clear resolved
        </button>
      )}
    </div>
  );
}
