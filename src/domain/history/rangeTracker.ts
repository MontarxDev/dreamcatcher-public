/**
 * Live History card ranges (session-only).
 *
 * A card stores the PM range of the text it was generated from. Without help
 * that range goes stale as soon as the chapter changes — another card's
 * Insert before / after / Replace, ordinary typing, Undo — and the
 * card's Replace / Preview then refuse ("Source changed"). This module maps
 * every card anchored in the open chapter through each editor transaction
 * (`tr.mapping`), exactly: it never searches, so Replace can't relocate to
 * another occurrence (AGENTS.md Trust / Replace). Mapping rules, including
 * freezing when the anchored text's edge is removed and thawing when it comes
 * back: `src/lib/trackedRange.ts`. Edits strictly inside the anchored text are
 * mapped; the resolver's snippet check makes the card refuse until undone.
 *
 * A Preview never changes the document (it is a decoration,
 * `src/lib/rewritePreview.ts`, which maps its own range in plugin state), so
 * card ranges keep holding the original while a Preview shows.
 *
 * Older cards without a `sourceDocumentId` are tracked in the chapter where
 * their stored range holds exactly their text at the first edit (the same
 * exact check Replace already trusts for them; no search), and only while that
 * chapter is open.
 *
 * Live ranges are kept in memory here, not in the zustand store, so typing
 * never re-renders the History list. Nothing is persisted. An entry only
 * applies while the card's stored range is the one it started from.
 */
import type { Editor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import type { Transaction } from "@tiptap/pm/state";
import type { HistoryCard } from "@/domain/history/types";
import { getActiveEditorDocumentId } from "@/lib/editorRegistry";
import { EXTERNAL_REPLACE_META } from "@/lib/replaceContentExternally";
import { mapTrackedRange, trackRange, type TrackedRange } from "@/lib/trackedRange";
import { useHistoryStore } from "@/stores/historyStore";

export type LiveRange = { from: number; to: number };

type CardRef = Pick<HistoryCard, "id" | "sourceFrom" | "sourceTo" | "sourceDocumentId">;

/**
 * `base` = the stored range the entry was derived from; `docId` = the chapter
 * it is tracked in.
 */
type Entry = { range: TrackedRange; base: string; docId: string };

const live = new Map<string, Entry>();

function storedRange(
  card: Pick<HistoryCard, "sourceFrom" | "sourceTo">,
): LiveRange | null {
  const { sourceFrom: from, sourceTo: to } = card;
  return from != null && to != null && to > from ? { from, to } : null;
}

const baseOf = (card: CardRef) => `${card.sourceFrom}:${card.sourceTo}`;

/** The card's tracked entry, if it still belongs to the card's stored range. */
function entryFor(card: CardRef): Entry | null {
  const e = live.get(card.id);
  return e && e.base === baseOf(card) ? e : null;
}

/**
 * Where the card's text is now: the tracked range, else the stored
 * generation-time range (card not seen by an edit yet / other chapter).
 */
export function liveCardRange(card: CardRef): LiveRange | null {
  const e = entryFor(card);
  if (e && (card.sourceDocumentId || e.docId === getActiveEditorDocumentId())) {
    return { from: e.range.from, to: e.range.to };
  }
  return storedRange(card);
}

/** Set a card's live range after an action that knows it exactly (Insert before). */
export function setLiveCardRange(card: CardRef, range: LiveRange): void {
  const docId = card.sourceDocumentId ?? getActiveEditorDocumentId();
  if (range.to > range.from && docId) {
    live.set(card.id, { range: trackRange(range.from, range.to), base: baseOf(card), docId });
  }
}

/** Tests only. */
export function resetLiveCardRanges(): void {
  live.clear();
}

const normalize = (s: string) => s.replace(/\s+/g, " ").trim();

function holdsSnippet(doc: PMNode, r: LiveRange, snippet: string): boolean {
  if (!snippet.trim() || r.from < 0 || r.to > doc.content.size || r.to <= r.from) {
    return false;
  }
  return normalize(doc.textBetween(r.from, r.to, "\n")) === normalize(snippet);
}

/** First sighting of a card in `documentId` (null: not tracked here). */
function startEntry(c: HistoryCard, documentId: string, before: PMNode): Entry | null {
  const r = storedRange(c);
  if (!r) return null;
  // Older card without a document id: only where its stored range holds
  // exactly its text (never a search, never another chapter's positions).
  if (!c.sourceDocumentId && !holdsSnippet(before, r, c.beforeSnippet ?? "")) return null;
  return { range: trackRange(r.from, r.to), base: baseOf(c), docId: documentId };
}

/** Map every card anchored in `documentId` through `tr`; forget removed cards. */
export function mapHistoryRangesThroughTransaction(
  tr: Transaction,
  documentId: string,
): void {
  if (!tr.docChanged) return;
  if (tr.getMeta(EXTERNAL_REPLACE_META)) return;
  const cards = useHistoryStore.getState().cards;
  const alive = new Set<string>();
  for (const c of cards) {
    alive.add(c.id);
    if (c.sourceDocumentId && c.sourceDocumentId !== documentId) continue;
    const known = entryFor(c);
    if (known && known.docId !== documentId) continue;
    const start = known ?? startEntry(c, documentId, tr.before);
    if (!start) continue;
    const snippet = c.beforeSnippet ?? "";
    const range = mapTrackedRange(start.range, tr.mapping, (from, to) =>
      holdsSnippet(tr.doc, { from, to }, snippet),
    );
    live.set(c.id, { ...start, range });
  }
  for (const id of live.keys()) if (!alive.has(id)) live.delete(id);
}

/**
 * The one transaction listener for an editor instance (DocumentEditor is
 * keyed per chapter, so the document id is fixed). Returns the unsubscribe.
 */
export function attachHistoryRangeTracking(
  editor: Pick<Editor, "on" | "off">,
  documentId: string,
): () => void {
  const onTransaction = ({ transaction }: { transaction: Transaction }) =>
    mapHistoryRangesThroughTransaction(transaction, documentId);
  editor.on("transaction", onTransaction);
  return () => {
    editor.off("transaction", onTransaction);
  };
}
