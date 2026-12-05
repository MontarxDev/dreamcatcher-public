import { useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "@/stores/toastStore";
import { useDictationReviewStore } from "@/stores/dictationReviewStore";

const KIND_LABEL = {
  loop: "Repeating loop",
  duplicate: "Said twice",
  "near-duplicate": "Said twice (reworded)",
} as const;

/** Small note after an insert: "N repeats removed — Show / Undo". */
export function DictationNote() {
  const note = useDictationReviewStore((s) => s.note);
  const clearNote = useDictationReviewStore((s) => s.clearNote);
  const runUndo = useDictationReviewStore((s) => s.runUndo);
  const [open, setOpen] = useState(false);
  if (!note) return null;
  const n = note.removed.length;
  const canUndo = typeof note.undo === "function";
  return (
    <div
      className="fixed bottom-4 left-4 z-[var(--dc-z-toast)] w-80 max-w-[calc(100vw-2rem)] rounded-xl border border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] p-3 text-sm shadow-lg"
      role="status"
      data-testid="dictation-note"
    >
      <div className="flex items-start justify-between gap-2">
        <p>
          {n} {n === 1 ? "repeat" : "repeats"} removed
        </p>
        <button
          type="button"
          className="rounded-full p-2 hover:bg-[var(--dc-hover-fill)]"
          aria-label="Dismiss"
          onClick={clearNote}
        >
          <X className="size-4" />
        </button>
      </div>
      <div className="mt-2 flex gap-2">
        <Button type="button" size="sm" variant="outline" onClick={() => setOpen((v) => !v)}>
          {open ? "Hide" : "Show what was removed"}
        </Button>
        {canUndo && (
          <Button
            type="button"
            size="sm"
            onClick={() => {
              if (!runUndo()) {
                toast("The text was edited, so Undo can't restore it. Copy it from Settings → Voice → Set aside.", "info");
              }
            }}
          >
            Undo
          </Button>
        )}
      </div>
      {!canUndo && (
        <p className="mt-2 text-xs text-[var(--dc-ink-muted)]">
          Saved in Settings → Voice → Set aside.
        </p>
      )}
      {open && (
        <ul className="mt-2 max-h-40 space-y-1.5 overflow-auto text-xs" data-testid="dictation-note-list">
          {note.removed.map((r, i) => (
            <li key={i} className="rounded-md bg-[var(--dc-well)] p-1.5 text-[var(--dc-ink-muted)]">
              <span className="font-medium text-[var(--dc-ink)]">{KIND_LABEL[r.kind]}: </span>
              {r.text}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
