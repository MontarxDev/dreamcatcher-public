import { useMemo } from "react";
import { newProgression, type BibleProgression } from "@/domain/bible/progressions";
import { manuscriptOrder } from "@/domain/bible/progressionWiring";
import { useProjectStore } from "@/stores/projectStore";

/**
 * "Changes over time" for a Bible entry. Collapsed to one quiet link while
 * empty; each change applies from a chosen chapter onwards in AI prompts.
 */
export function ProgressionsEditor({
  value,
  onChange,
  entryLabel,
}: {
  value: BibleProgression[] | undefined;
  onChange: (next: BibleProgression[] | undefined) => void;
  entryLabel: string;
}) {
  const docs = useProjectStore((s) => s.documents);
  const activeId = useProjectStore((s) => s.activeDocumentId);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const chapters = useMemo(() => manuscriptOrder(), [docs]);
  const list = value ?? [];
  const set = (next: BibleProgression[]) => onChange(next.length ? next : undefined);
  const add = () => {
    const from = activeId && chapters.some((c) => c.id === activeId) ? activeId : chapters[0]?.id;
    if (from) set([...list, newProgression(from)]);
  };
  if (!chapters.length) return null;

  if (!list.length) {
    return (
      <button type="button" className="mt-2 text-xs text-[var(--dc-ink-muted)] underline" onClick={add}>
        + Add a change from a chapter
      </button>
    );
  }

  return (
    <div className="mt-3" data-testid="progressions">
      <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--dc-ink-muted)]">Changes over time</p>
      <p className="mb-2 text-xs text-[var(--dc-ink-muted)]">AI only sees a change when writing that chapter or later.</p>
      <ul className="space-y-2">
        {list.map((p) => (
          <li key={p.id} className="flex flex-wrap items-start gap-2">
            <select
              aria-label={`${entryLabel}: from chapter`}
              className="rounded border px-1 py-0.5 text-xs"
              value={p.fromDocumentId}
              onChange={(e) => set(list.map((x) => (x.id === p.id ? { ...x, fromDocumentId: e.target.value } : x)))}
            >
              {chapters.map((c, i) => (
                <option key={c.id} value={c.id}>From {c.title || `Chapter ${i + 1}`}</option>
              ))}
            </select>
            <select
              aria-label={`${entryLabel}: kind of change`}
              className="rounded border px-1 py-0.5 text-xs"
              value={p.mode}
              onChange={(e) => set(list.map((x) => (x.id === p.id ? { ...x, mode: e.target.value as BibleProgression["mode"] } : x)))}
            >
              <option value="add">adds</option>
              <option value="replace">replaces earlier changes</option>
            </select>
            <input
              aria-label={`${entryLabel}: change`}
              className="min-w-[10rem] flex-1 rounded border px-2 py-0.5 text-sm"
              placeholder="e.g. lost her left eye; now married to Sam"
              value={p.text}
              onChange={(e) => set(list.map((x) => (x.id === p.id ? { ...x, text: e.target.value } : x)))}
            />
            <button type="button" aria-label="Remove change" className="text-xs" onClick={() => set(list.filter((x) => x.id !== p.id))}>
              ✕
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className="mt-1 text-xs underline" onClick={add}>+ Add another change</button>
    </div>
  );
}
