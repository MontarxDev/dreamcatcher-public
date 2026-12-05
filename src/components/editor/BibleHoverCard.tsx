/**
 * Story Bible card for highlighted manuscript names (QA r4).
 * Mouse: hover a highlighted name. Keyboard: Alt+B with the caret in a name
 * (focus moves into the card; Esc returns to the manuscript).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { Editor } from "@tiptap/react";
import { hoverCardForMatchedName, type BibleHoverCard as Card } from "@/domain/bible/bibleHoverBlurb";
import { useBibleStore } from "@/stores/bibleStore";

type Shown = { card: Card; x: number; y: number; viaKeyboard: boolean };

export function isBibleCardShortcut(e: KeyboardEvent): boolean {
  return e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && (e.key.toLowerCase() === "b" || e.code === "KeyB");
}

/** The highlighted name element at the caret, if any. */
export function hitAtCaret(editor: Editor): HTMLElement | null {
  const { from } = editor.state.selection;
  for (const pos of [from, Math.max(0, from - 1)]) {
    try {
      const { node, offset } = editor.view.domAtPos(pos);
      const el = (node.nodeType === 1 ? (node as Element).childNodes[offset] ?? node : node.parentElement) as Element | null;
      const hit = (el as Element | null)?.closest?.(".dc-bible-hit") as HTMLElement | null;
      if (hit) return hit;
    } catch {
      /* position outside the doc */
    }
  }
  return null;
}

export function BibleHoverCard({ editor }: { editor: Editor | null }) {
  const [shown, setShown] = useState<Shown | null>(null);
  const [announce, setAnnounce] = useState("");
  const timer = useRef<number | undefined>(undefined);
  const cardRef = useRef<HTMLDivElement>(null);
  const openBtn = useRef<HTMLButtonElement>(null);

  const showFor = useCallback((el: HTMLElement, viaKeyboard: boolean) => {
    const bible = useBibleStore.getState();
    if (!bible.enabled) return false;
    const card = hoverCardForMatchedName(bible.data, el.textContent ?? "");
    if (!card) return false;
    const r = el.getBoundingClientRect();
    const x = Math.max(8, Math.min(r.left, window.innerWidth - 328));
    const below = r.bottom + 6;
    const y = below + 180 > window.innerHeight ? Math.max(8, r.top - 186) : below;
    setShown({ card, x, y, viaKeyboard });
    setAnnounce(
      [`Story Bible: ${card.name}`, card.subtitle, ...card.facts]
        .filter(Boolean)
        .map((t) => t.replace(/[.!?…]+$/, ""))
        .join(". ") + ".",
    );
    return true;
  }, []);

  const hide = useCallback((refocus: boolean) => {
    setShown(null);
    if (refocus && editor && !editor.isDestroyed) editor.commands.focus();
  }, [editor]);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const dom = editor.view.dom as HTMLElement;
    const over = (e: MouseEvent) => {
      const target = e.target as Element | null;
      if (target?.closest?.('[data-testid="bible-hover-card"]')) return;
      const hit = (dom.contains(target) ? target?.closest?.(".dc-bible-hit") : null) as HTMLElement | null;
      window.clearTimeout(timer.current);
      if (hit) timer.current = window.setTimeout(() => showFor(hit, false), 280);
      else timer.current = window.setTimeout(() => setShown((s) => (s && !s.viaKeyboard ? null : s)), 200);
    };
    const key = (e: KeyboardEvent) => {
      if (!isBibleCardShortcut(e) || !dom.contains(e.target as Node)) return;
      e.preventDefault();
      const hit = hitAtCaret(editor);
      if (!hit || !showFor(hit, true)) setAnnounce("No Story Bible name at the cursor.");
    };
    document.addEventListener("mouseover", over);
    window.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("mouseover", over);
      window.removeEventListener("keydown", key);
      window.clearTimeout(timer.current);
    };
  }, [editor, showFor]);

  useEffect(() => {
    if (shown?.viaKeyboard) openBtn.current?.focus();
  }, [shown]);

  return (
    <>
      <div className="sr-only" aria-live="polite" data-testid="bible-card-live">{announce}</div>
      {shown && (
        <div
          ref={cardRef}
          role="dialog"
          aria-label={`Story Bible: ${shown.card.name}`}
          data-testid="bible-hover-card"
          className="fixed z-[var(--dc-z-popover,60)] w-80 rounded-xl border border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] p-3 text-sm text-[var(--dc-ink)] shadow-lg"
          style={{ left: shown.x, top: shown.y }}
          onMouseEnter={() => window.clearTimeout(timer.current)}
          onMouseLeave={() => { if (!shown.viaKeyboard) timer.current = window.setTimeout(() => hide(false), 200); }}
          onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); hide(true); } }}
        >
          <p className="text-xs uppercase tracking-wide text-[var(--dc-ink-muted)]">{shown.card.kind}</p>
          <p className="dc-serif text-base font-semibold">{shown.card.name}</p>
          {shown.card.subtitle && <p className="text-xs text-[var(--dc-ink-muted)]">{shown.card.subtitle}</p>}
          {shown.card.facts.length > 0 ? (
            <ul className="mt-2 space-y-1">{shown.card.facts.map((f) => <li key={f}>{f}</li>)}</ul>
          ) : (
            <p className="mt-2 text-[var(--dc-ink-muted)]">No details yet — add some in the Story Bible.</p>
          )}
          {shown.card.aliases.length > 0 && <p className="mt-2 text-xs text-[var(--dc-ink-muted)]">Also: {shown.card.aliases.join(", ")}</p>}
          <div className="mt-3 flex items-center justify-between gap-2">
            <button
              ref={openBtn}
              type="button"
              className="rounded-lg px-2 py-1 text-xs font-medium ring-1 ring-[var(--dc-border)] hover:bg-[var(--dc-hover-fill)] focus-visible:ring-2 focus-visible:ring-[var(--dc-accent)]"
              onClick={() => { const tab = shown.card.tab; hide(false); useBibleStore.getState().openModal(tab); }}
            >
              Open in Story Bible
            </button>
            <span className="text-xs text-[var(--dc-ink-muted)]">Alt+B · Esc</span>
          </div>
        </div>
      )}
    </>
  );
}
