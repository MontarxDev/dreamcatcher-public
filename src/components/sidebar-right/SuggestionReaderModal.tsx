import { useEffect, useMemo, useState } from "react";
import { ChangeDiff } from "@/components/ui/ChangeDiff";
import { locateHighlight, mergePartialRewrite } from "@/domain/history/partialAccept";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { OverlayDialog } from "@/components/ui/OverlayDialog";
import { MarkdownText } from "@/components/ui/MarkdownText";
import { canReplaceFromHistory, isSelectionRewriteHistoryTool } from "@/domain/history/historyApply";
import type { HistoryCard } from "@/domain/history/types";
import { useHistoryStore } from "@/stores/historyStore";
import { useSuggestionReaderStore } from "@/stores/suggestionReaderStore";

export function isSuggestionCard(card: HistoryCard): boolean {
  return (
    card.status === "complete" &&
    Boolean(card.content) &&
    (isSelectionRewriteHistoryTool(card.tool) || card.tool === "expand" || card.tool === "describe")
  );
}

/** Cards from the same run: same tool + project + source range (fallback: same tool + project). */
export function siblingSuggestions(cards: HistoryCard[], current: HistoryCard): HistoryCard[] {
  const pool = cards.filter(
    (c) => isSuggestionCard(c) && c.tool === current.tool && c.projectId === current.projectId,
  );
  const sameRun = pool.filter(
    (c) => c.sourceFrom === current.sourceFrom && c.sourceTo === current.sourceTo,
  );
  const list = current.sourceFrom != null && sameRun.length ? sameRun : pool;
  return list.includes(current) ? list : [current, ...list];
}

export function SuggestionReaderModal() {
  const openId = useSuggestionReaderStore((s) => s.openId);
  const open = useSuggestionReaderStore((s) => s.open);
  const close = useSuggestionReaderStore((s) => s.close);
  const requestReplace = useSuggestionReaderStore((s) => s.requestReplace);
  const cards = useHistoryStore((s) => s.cards);
  const current = cards.find((c) => c.id === openId) ?? null;
  const list = useMemo(() => (current ? siblingSuggestions(cards, current) : []), [cards, current]);
  const index = current ? list.indexOf(current) : -1;
  const [showChanges, setShowChanges] = useState(true);
  const [highlight, setHighlight] = useState("");
  useEffect(() => setHighlight(""), [openId]);

  const go = (d: number) => {
    if (!list.length) return;
    const next = list[(index + d + list.length) % list.length];
    if (next) open(next.id);
  };
  const goRef = { current: go };
  goRef.current = go;

  useEffect(() => {
    if (!openId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
      if (e.key === "ArrowRight") goRef.current(1);
      else if (e.key === "ArrowLeft") goRef.current(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!current) return null;
  const canReplace = canReplaceFromHistory(current.tool);
  const original = current.beforeSnippet?.trim() ? current.beforeSnippet : null;
  const diffOn = showChanges && Boolean(original);
  const loc = highlight ? locateHighlight(current.content, highlight) : null;
  const partial =
    canReplace && original && loc ? mergePartialRewrite(original, current.content, loc.start, loc.end) : null;
  const readHighlight = (box: HTMLElement) => {
    const sel = window.getSelection();
    const text = sel && !sel.isCollapsed && sel.anchorNode && box.contains(sel.anchorNode) ? sel.toString() : "";
    setHighlight(text.trim());
  };

  return (
    <OverlayDialog
      open
      onClose={close}
      titleId="dc-suggestion-reader-title"
      panelClassName="flex max-h-[92vh] w-[min(94vw,72rem)] max-w-none flex-col rounded-2xl bg-[var(--dc-panel-solid,#fff)] p-5 shadow-xl"
    >
      <header className="mb-3 flex items-baseline justify-between gap-3">
        <h2 id="dc-suggestion-reader-title" className="dc-serif text-lg">
          {current.label}
        </h2>
        <span className="text-sm text-[var(--dc-ink-muted)]" data-testid="reader-position">
          {index + 1} of {list.length}
        </span>
      </header>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm text-[var(--dc-ink-muted)]">
        <span>
          {canReplace && original
            ? "Tip: highlight only the part you like, then “Use only the highlighted part”."
            : "Read the whole suggestion here."}
        </span>
        {original ? (
          <label className="inline-flex items-center gap-2 text-[var(--dc-ink)]">
            <input type="checkbox" checked={showChanges} onChange={(e) => setShowChanges(e.target.checked)} />
            Highlight what changed
          </label>
        ) : null}
      </div>
      <div
        className="min-h-0 flex-1 overflow-auto rounded-lg border border-[var(--dc-border)] p-5 text-lg leading-relaxed"
        data-testid="reader-text"
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- scroll region must be keyboard reachable
        tabIndex={0}
        onMouseUp={(e) => readHighlight(e.currentTarget)}
        onKeyUp={(e) => readHighlight(e.currentTarget)}
      >
        {diffOn && original ? (
          <ChangeDiff before={original} after={current.content} side="after" scrollToFirstChange={false} />
        ) : (
          <MarkdownText text={current.content} className="whitespace-normal" />
        )}
      </div>
      {highlight && canReplace ? (
        <div className="mt-3 rounded-lg border-2 border-[var(--dc-accent-text)] bg-[var(--dc-toast-info-bg)] p-3 text-base" data-testid="reader-partial">
          {partial != null ? (
            <>
              <div className="mb-1 text-sm font-semibold text-[var(--dc-accent-text)]">
                Your text with only the highlighted change:
              </div>
              <div className="max-h-40 overflow-auto leading-relaxed text-[var(--dc-ink)]">
                {original ? <ChangeDiff before={original} after={partial} side="after" scrollToFirstChange={false} /> : partial}
              </div>
            </>
          ) : (
            <span className="text-[var(--dc-ink)]">
              Couldn’t match that highlight to the suggestion — highlight a few whole words inside it.
            </span>
          )}
        </div>
      ) : null}
      <footer className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          <button type="button" className="dc-btn-outline inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-sm" disabled={list.length < 2} onClick={() => go(-1)}>
            <ChevronLeft className="size-4" aria-hidden /> Previous
          </button>
          <button type="button" className="dc-btn-outline inline-flex items-center gap-1 rounded-md border px-3 py-1.5 text-sm" disabled={list.length < 2} onClick={() => go(1)}>
            Next <ChevronRight className="size-4" aria-hidden />
          </button>
        </div>
        <div className="flex gap-2">
          <button type="button" className="rounded-md px-3 py-1.5 text-sm hover:bg-[var(--dc-hover-fill)]" onClick={close}>
            Close
          </button>
          {canReplace && partial != null && (
            <button
              type="button"
              data-testid="reader-use-partial"
              className="rounded-md border-2 border-[var(--dc-accent-text)] px-3 py-1.5 text-sm font-semibold text-[var(--dc-accent-text)]"
              onClick={() => requestReplace(current.id, partial)}
            >
              Use only the highlighted part
            </button>
          )}
          {canReplace && (
            <button
              type="button"
              className="rounded-md bg-[var(--dc-ink)] px-3 py-1.5 text-sm font-semibold text-[var(--dc-panel-solid,#fff)]"
              onClick={() => requestReplace(current.id)}
            >
              Replace with this one
            </button>
          )}
        </div>
      </footer>
    </OverlayDialog>
  );
}
