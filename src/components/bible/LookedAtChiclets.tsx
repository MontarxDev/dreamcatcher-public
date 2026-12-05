import { useState } from "react";
import type { BibleChiclet } from "@/domain/bible/types";

type LookedAtChicletsProps = {
  chiclets: BibleChiclet[];
  onRemove?: (id: string) => void;
};

/** Removable “Looked at” tags for History cards (Module 2). */
export function LookedAtChiclets({ chiclets, onRemove }: LookedAtChicletsProps) {
  const [expanded, setExpanded] = useState(false);

  if (chiclets.length === 0) return null;

  const shouldCollapse = chiclets.length > 3;
  if (shouldCollapse && !expanded) {
    return (
      <div className="chiclets">
        <button
          type="button"
          className="inline-flex items-center rounded-full bg-[var(--dc-tool-bar)] px-2.5 py-0.5 text-xs text-[var(--dc-ink)] ring-1 ring-[var(--dc-border)] hover:bg-[var(--dc-hover-fill)]"
          onClick={() => setExpanded(true)}
          aria-expanded={false}
          aria-label={`Looked at: ${chiclets.length}. Expand to see tags.`}
          title="Show looked-at tags"
        >
          Looked at: {chiclets.length}
        </button>
      </div>
    );
  }

  return (
    <div className="chiclets flex flex-wrap items-center gap-1.5">
      <span className="text-xs text-[var(--dc-ink-muted)]">Looked at:</span>
      {chiclets.map((chip) => (
        <button
          key={chip.id}
          type="button"
          className="inline-flex items-center gap-1 rounded-full bg-[var(--dc-tool-bar)] px-2 py-0.5 text-xs text-[var(--dc-ink)] ring-1 ring-[var(--dc-border)]"
          onClick={() => onRemove?.(chip.id)}
          title={onRemove ? "Exclude from this generation" : undefined}
        >
          {chip.label} ✓
        </button>
      ))}
      {shouldCollapse && (
        <button
          type="button"
          className="text-xs text-[var(--dc-ink-muted)] underline hover:text-[var(--dc-ink)]"
          onClick={() => setExpanded(false)}
          aria-expanded={true}
        >
          Collapse
        </button>
      )}
    </div>
  );
}
