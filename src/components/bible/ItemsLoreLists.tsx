import type { ReactNode } from "react";
import { softDeleteItem, softDeleteLore } from "@/domain/bible/bibleTrash";
import { newId, type BibleItem, type BibleLore, type StoryBibleData } from "@/domain/bible/types";
import { HideUntilChapterSelect, ItemStatesEditor } from "@/components/bible/ChapterGateEditors";

export function ItemsLoreLists({
  data,
  onChange,
}: {
  data: StoryBibleData;
  onChange: (data: StoryBibleData) => void;
}) {
  const patchItem = (id: string, p: Partial<BibleItem>) =>
    onChange({ ...data, items: data.items.map((it) => (it.id === id ? { ...it, ...p } : it)) });
  const patchLore = (id: string, p: Partial<BibleLore>) =>
    onChange({ ...data, lore: data.lore.map((l) => (l.id === id ? { ...l, ...p } : l)) });
  return (
    <div className="space-y-4">
      <CardList
        title="Items"
        empty="No items yet. Import a file or add one."
        rows={data.items.map((item) => ({
          id: item.id,
          name: item.name,
          extra: item.kind,
          body: item.description,
        }))}
        onAdd={() =>
          onChange({
            ...data,
            items: [
              ...data.items,
              { id: newId("item"), name: "New item", kind: "", description: "", notes: "" },
            ],
          })
        }
        onPatch={(id, patch) =>
          onChange({
            ...data,
            items: data.items.map((item) =>
              item.id === id
                ? {
                    ...item,
                    name: patch.name ?? item.name,
                    kind: patch.extra ?? item.kind,
                    description: patch.body ?? item.description,
                  }
                : item,
            ),
          })
        }
        onRemove={(id) => onChange(softDeleteItem(data, id))}
        extraLabel="Kind"
        bodyLabel="Description"
        renderExtra={(id) => {
          const it = data.items.find((x) => x.id === id);
          if (!it) return null;
          return (
            <>
              <ItemStatesEditor value={it.states} entryLabel={it.name || "Item"} onChange={(states) => patchItem(id, { states })} />
              <HideUntilChapterSelect
                value={it.hiddenUntilDocumentId}
                entryLabel={it.name || "Item"}
                onChange={(hiddenUntilDocumentId) => patchItem(id, { hiddenUntilDocumentId })}
              />
            </>
          );
        }}
      />
      <CardList
        title="Lore"
        empty="No lore yet. Import a file or add one."
        rows={data.lore.map((lore) => ({
          id: lore.id,
          name: lore.name,
          extra: "",
          body: lore.summary,
        }))}
        onAdd={() =>
          onChange({
            ...data,
            lore: [...data.lore, { id: newId("lore"), name: "New lore", summary: "", notes: "" }],
          })
        }
        onPatch={(id, patch) =>
          onChange({
            ...data,
            lore: data.lore.map((lore) =>
              lore.id === id
                ? { ...lore, name: patch.name ?? lore.name, summary: patch.body ?? lore.summary }
                : lore,
            ),
          })
        }
        onRemove={(id) => onChange(softDeleteLore(data, id))}
        extraLabel=""
        bodyLabel="Summary"
        renderExtra={(id) => {
          const l = data.lore.find((x) => x.id === id);
          return l ? (
            <HideUntilChapterSelect
              value={l.hiddenUntilDocumentId}
              entryLabel={l.name || "Lore"}
              onChange={(hiddenUntilDocumentId) => patchLore(id, { hiddenUntilDocumentId })}
            />
          ) : null;
        }}
      />
    </div>
  );
}

function CardList({
  title,
  empty,
  rows,
  extraLabel,
  bodyLabel,
  onAdd,
  onPatch,
  onRemove,
  renderExtra,
}: {
  renderExtra?: (id: string) => ReactNode;
  title: string;
  empty: string;
  rows: { id: string; name: string; extra: string; body: string }[];
  extraLabel: string;
  bodyLabel: string;
  onAdd: () => void;
  onPatch: (id: string, patch: { name?: string; extra?: string; body?: string }) => void;
  onRemove: (id: string) => void;
}) {
  return (
    <div className="rounded-xl bg-[var(--dc-panel-solid,#fff)] p-4 shadow-sm">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="font-medium">{title}</h3>
        <button
          type="button"
          className="rounded-full border border-[var(--dc-border)] px-3 py-1 text-xs font-medium"
          onClick={onAdd}
        >
          Add
        </button>
      </div>
      {rows.length === 0 ? (
        <p className="text-xs text-[var(--dc-ink-muted)]">{empty}</p>
      ) : (
        <div className="space-y-3">
          {rows.map((row) => (
            <div key={row.id} className="space-y-2 rounded-lg border border-[var(--dc-border)] p-3">
              <div className="flex gap-2">
                <input
                  className="w-full rounded-lg border border-[var(--dc-border)] px-2 py-1 text-sm"
                  aria-label={`${title} name`}
                  value={row.name}
                  onChange={(e) => onPatch(row.id, { name: e.target.value })}
                />
                <button
                  type="button"
                  className="shrink-0 text-xs text-[var(--dc-ink-muted)] underline-offset-2 hover:underline"
                  onClick={() => onRemove(row.id)}
                >
                  Move to bin
                </button>
              </div>
              {extraLabel && (
                <input
                  className="w-full rounded-lg border border-[var(--dc-border)] px-2 py-1 text-sm"
                  aria-label={extraLabel}
                  placeholder={extraLabel}
                  value={row.extra}
                  onChange={(e) => onPatch(row.id, { extra: e.target.value })}
                />
              )}
              <textarea
                className="min-h-[3rem] w-full rounded-lg border border-[var(--dc-border)] px-2 py-1 text-sm"
                aria-label={bodyLabel}
                placeholder={bodyLabel}
                value={row.body}
                onChange={(e) => onPatch(row.id, { body: e.target.value })}
              />
              {renderExtra?.(row.id)}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
