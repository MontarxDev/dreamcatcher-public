import { useMemo } from "react";
import { EyeOff } from "lucide-react";
import { ITEM_STATES, newItemStateChange, type ItemState, type ItemStateChange } from "@/domain/bible/chapterGates";
import { manuscriptOrder } from "@/domain/bible/progressionWiring";
import { useProjectStore } from "@/stores/projectStore";

function useChapters() {
  const docs = useProjectStore((s) => s.documents);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => manuscriptOrder(), [docs]);
}

const chapterLabel = (c: { title: string }, i: number) => c.title || `Chapter ${i + 1}`;

/**
 * "Hide from AI until chapter N" (spoiler-safe at the source). The card stays
 * in the Story Bible for you; AI prompts leave it out before that chapter.
 */
export function HideUntilChapterSelect({
  value,
  onChange,
  entryLabel,
}: {
  value: string | undefined;
  onChange: (next: string | undefined) => void;
  entryLabel: string;
}) {
  const chapters = useChapters();
  if (!chapters.length) return null;
  return (
    <label
      className="mt-2 flex flex-wrap items-center gap-2 text-sm"
      data-testid="hide-until"
      data-tooltip="Keep a secret out of every AI request until the chapter where it is revealed. You still see the card here."
    >
      <EyeOff className="size-4 text-[var(--dc-ink-muted)]" aria-hidden />
      <span>AI can use this</span>
      <select
        aria-label={`${entryLabel}: hide from AI until`}
        className="rounded border border-[var(--dc-border)] px-1.5 py-0.5 text-sm"
        value={value ?? ""}
        onChange={(e) => onChange(e.target.value || undefined)}
      >
        <option value="">from the start</option>
        {chapters.map((c, i) => (
          <option key={c.id} value={c.id}>
            only from {chapterLabel(c, i)} on
          </option>
        ))}
      </select>
    </label>
  );
}

const STATE_LABEL: Record<ItemState, string> = { active: "in play", lost: "lost", destroyed: "destroyed" };

/** Item tracker: what happened to this item, chapter by chapter. */
export function ItemStatesEditor({
  value,
  onChange,
  entryLabel,
}: {
  value: ItemStateChange[] | undefined;
  onChange: (next: ItemStateChange[] | undefined) => void;
  entryLabel: string;
}) {
  const chapters = useChapters();
  const activeId = useProjectStore((s) => s.activeDocumentId);
  if (!chapters.length) return null;
  const list = value ?? [];
  const set = (next: ItemStateChange[]) => onChange(next.length ? next : undefined);
  const add = () => {
    const from = activeId && chapters.some((c) => c.id === activeId) ? activeId : chapters[0]!.id;
    set([...list, newItemStateChange(from)]);
  };
  const patch = (id: string, p: Partial<ItemStateChange>) => set(list.map((x) => (x.id === id ? { ...x, ...p } : x)));
  return (
    <div className="mt-1" data-testid="item-states">
      {list.length > 0 && (
        <>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-[var(--dc-ink-muted)]">Item tracker</p>
          <ul className="space-y-2">
            {list.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-2">
                <select
                  aria-label={`${entryLabel}: from chapter`}
                  className="rounded border border-[var(--dc-border)] px-1 py-0.5 text-sm"
                  value={s.fromDocumentId}
                  onChange={(e) => patch(s.id, { fromDocumentId: e.target.value })}
                >
                  {chapters.map((c, i) => (
                    <option key={c.id} value={c.id}>From {chapterLabel(c, i)}</option>
                  ))}
                </select>
                <select
                  aria-label={`${entryLabel}: state`}
                  className="rounded border border-[var(--dc-border)] px-1 py-0.5 text-sm"
                  value={s.state}
                  onChange={(e) => patch(s.id, { state: e.target.value as ItemState })}
                >
                  {ITEM_STATES.map((st) => (
                    <option key={st} value={st}>{STATE_LABEL[st]}</option>
                  ))}
                </select>
                <input
                  aria-label={`${entryLabel}: what happened`}
                  className="min-w-[10rem] flex-1 rounded border border-[var(--dc-border)] px-2 py-0.5 text-sm"
                  placeholder="What happened (optional), e.g. snapped by the troll"
                  value={s.note ?? ""}
                  onChange={(e) => patch(s.id, { note: e.target.value || undefined })}
                />
                <button type="button" aria-label="Remove state change" className="text-sm" onClick={() => set(list.filter((x) => x.id !== s.id))}>
                  ✕
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <button
        type="button"
        className="mt-1 text-sm text-[var(--dc-accent-text)] underline"
        data-tooltip="Mark the item lost or destroyed from a chapter on. The AI is told, and the canon check warns if it turns up again."
        onClick={add}
      >
        + Track what happens to it
      </button>
    </div>
  );
}
