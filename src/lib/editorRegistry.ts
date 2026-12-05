import type { Editor } from "@tiptap/react";
import { isSafeImageSrc } from "@/domain/security/urlAllowlist";
import {
  findSnippetOccurrences,
  insertAfterPlan,
  insertBeforePlan,
  resolveAnchorInDoc,
  shrinkRangeToContent,
  snapRangeToWords,
  tokenEndAfter,
  wordEndAfter,
  wordStartBefore,
  type AnchorResolution,
} from "@/lib/historyAnchor";

export type { AnchorResolution } from "@/lib/historyAnchor";
import {
  clearRewritePreviewTr,
  getRewritePreview,
  showRewritePreviewTr,
} from "@/lib/rewritePreview";
import { notePreviewCleared, notePreviewShown } from "@/stores/rewritePreviewStore";
import { proseTextBetween } from "@/domain/tools/selectionLookback";

let activeEditor: Editor | null = null;
/** Document the registered editor shows (null if unknown). */
let activeEditorDocumentId: string | null = null;

/**
 * Register the mounted manuscript editor and the document it shows. Code that
 * writes a specific chapter into the editor must check the document id: while
 * the store's active document changes, the old chapter's editor is still the
 * registered one until React remounts it (I6).
 */
export function registerActiveEditor(
  editor: Editor | null,
  documentId: string | null = null,
): void {
  activeEditor = editor;
  activeEditorDocumentId = editor ? documentId : null;
}

export function getActiveEditor(): Editor | null {
  return activeEditor;
}

export function getActiveEditorDocumentId(): string | null {
  return activeEditor ? activeEditorDocumentId : null;
}

/** The live editor if (and only if) it is showing `documentId`. */
export function getEditorForDocument(documentId: string): Editor | null {
  const ed = activeEditor;
  if (!ed || ed.isDestroyed || activeEditorDocumentId !== documentId) return null;
  return ed;
}

/** Escape plain text then convert newlines to <br> for TipTap insertContent. */
function plainTextToInsertHtml(text: string): string {
  return escapeHtml(text).replace(/\n/g, "<br>");
}

/**
 * Plain text → TipTap JSON (text + hardBreak nodes). Unlike an HTML string,
 * leading/trailing spaces survive exactly.
 */
function plainTextToInsertContent(
  text: string,
): Array<{ type: "text"; text: string } | { type: "hardBreak" }> {
  const out: Array<{ type: "text"; text: string } | { type: "hardBreak" }> = [];
  text.split("\n").forEach((line, i) => {
    if (i > 0) out.push({ type: "hardBreak" });
    if (line) out.push({ type: "text", text: line });
  });
  return out;
}

export function insertIntoEditor(text: string): boolean {
  const editor = getActiveEditor();
  if (!editor) return false;
  editor.chain().focus().insertContent(plainTextToInsertHtml(text)).run();
  return true;
}

export function insertImageIntoEditor(
  src: string,
  alt = "Visualize",
): boolean {
  const editor = getActiveEditor();
  if (!editor || !src) return false;
  // Block remote / file: / javascript: — only in-app data: or blob: images.
  if (!isSafeImageSrc(src)) return false;
  const safeAlt = alt.replace(/"/g, "'");
  editor.chain().focus().setImage({ src, alt: safeAlt, title: safeAlt }).run();
  return true;
}

/** Insert at a previously anchored TipTap range (not the live selection). */
export function insertAtEditorAnchor(
  text: string,
  from: number,
  to: number,
): boolean {
  const editor = getActiveEditor();
  if (!editor) return false;
  const size = editor.state.doc.content.size;
  const a = Math.max(0, Math.min(from, size));
  const b = Math.max(a, Math.min(to, size));
  editor
    .chain()
    .focus()
    .setTextSelection({ from: a, to: b })
    .deleteSelection()
    .insertContent(plainTextToInsertHtml(text))
    .run();
  return true;
}

/**
 * Replace exactly [from, to] with `text` in ONE transaction (one Undo step).
 * The caller has already verified the range holds the text it means to swap
 * (`resolveChatReplaceTarget`); out-of-bounds / empty ranges are refused, never
 * clamped, so text outside the target can't be touched.
 */
export function replaceVerifiedRange(from: number, to: number, text: string): boolean {
  const editor = getActiveEditor();
  if (!editor || editor.isDestroyed) return false;
  const size = editor.state.doc.content.size;
  if (from < 0 || to > size || to <= from) return false;
  return editor
    .chain()
    .focus()
    .insertContentAt({ from, to }, plainTextToInsertContent(text))
    .run();
}

export function getEditorSelectionAnchor(): { from: number; to: number } | null {
  const editor = getActiveEditor();
  if (!editor) return null;
  const { from, to } = editor.state.selection;
  return { from, to };
}

export async function copyText(text: string): Promise<void> {
  await navigator.clipboard.writeText(text);
}

/**
 * Last ~maxWords of plain editor text (end of document).
 * Use for tools that want document-tail context (chat, analyze, visualize, story tools).
 * Write lookback uses {@link getEditorTextBeforeCursor} so mid-doc insert stays coherent.
 * Pure equivalent for tests: windowWriteLookback in writeSettingsLogic.
 */
export function getRecentEditorText(maxWords = 1800): string {
  const editor = getActiveEditor();
  if (!editor) return "";
  const words = editor.getText().split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) return words.join(" ");
  return words.slice(-maxWords).join(" ");
}

/**
 * {@link getRecentEditorText} without heading nodes: chapter titles and
 * section headings are not prose (Analyze must not mine them for names).
 */
export function getRecentEditorProseText(maxWords = 1800): string {
  const editor = getActiveEditor();
  if (!editor) return "";
  const { doc } = editor.state;
  const words = proseTextBetween(doc, 0, doc.content.size)
    .split(/\s+/)
    .filter(Boolean);
  if (words.length <= maxWords) return words.join(" ");
  return words.slice(-maxWords).join(" ");
}

/**
 * Last ~maxWords of plain text from document start through the cursor (selection.from).
 * Write Auto / Guided / Continue-in-tone use this so lookback matches insert-at-caret.
 * Does not include post-cursor "future" prose. Caret at end ≡ end-of-doc lookback.
 * Pure equivalent: windowWriteLookback(textBeforeCursor, maxWords).
 */
export function getEditorTextBeforeCursor(maxWords = 1800): string {
  const editor = getActiveEditor();
  if (!editor) return "";
  const { from } = editor.state.selection;
  const textBefore = editor.state.doc.textBetween(0, from, "\n");
  const words = textBefore.split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  if (words.length <= maxWords) return words.join(" ");
  return words.slice(-maxWords).join(" ");
}

export type EditorSelectionSnapshot = {
  text: string;
  from: number;
  to: number;
};

/**
 * Non-empty editor selection only (no cursor sentence expansion).
 * The range is shrunk past leading/trailing whitespace so it covers exactly
 * the returned (trimmed) text — History Insert after / Replace anchor on it.
 * A boundary that falls inside a word (imprecise drag: "still bur|ned.") is
 * grown to the whole word + attached punctuation, so a stored range never
 * splits a word and Replace can't leave fragments ("…burned.ned.").
 */
export function getExactEditorSelection(): EditorSelectionSnapshot | null {
  const editor = getActiveEditor();
  if (!editor) return null;
  const { from, to, empty } = editor.state.selection;
  if (empty) return null;
  const { doc } = editor.state;
  const r = snapRangeToWords(doc, from, to);
  if (!r) return null;
  const text = doc.textBetween(r.from, r.to, "\n");
  if (!text.trim()) return null;
  return { text, from: r.from, to: r.to };
}

/**
 * Current selection, or the parent block (paragraph) around the cursor when empty.
 * Prefer {@link getExactEditorSelection} + pendingSource when preserving a
 * highlight after the selection menu dismisses.
 *
 * Cursor expand uses ProseMirror block positions (`$from.start/end(depth)`)
 * rather than string-length math on textBetween windows (which drifts on
 * nested nodes / hard breaks).
 */
export function getRewriteSourceText(): EditorSelectionSnapshot | null {
  const exact = getExactEditorSelection();
  if (exact) return exact;

  const editor = getActiveEditor();
  if (!editor) return null;
  const { from } = editor.state.selection;
  const $from = editor.state.doc.resolve(from);

  // Expand to the nearest textblock (paragraph / heading / list item body).
  // depth 0 is the doc; start/end at depth>=1 are valid block bounds.
  let depth = $from.depth;
  while (depth > 0 && !$from.node(depth).isTextblock) {
    depth -= 1;
  }
  if (depth <= 0) {
    // Fallback: single parent content block if any
    depth = Math.min(1, $from.depth);
  }
  if (depth <= 0) return null;

  const blockFrom = $from.start(depth);
  const blockTo = $from.end(depth);
  if (blockTo <= blockFrom) return null;
  const text = editor.state.doc.textBetween(blockFrom, blockTo, "\n");
  if (!text.trim()) return null;
  return { text, from: blockFrom, to: blockTo };
}

/** Text currently at [from,to], or null if out of bounds / no editor. */
export function getEditorRangeText(from: number, to: number): string | null {
  const editor = getActiveEditor();
  if (!editor) return null;
  const size = editor.state.doc.content.size;
  if (from < 0 || to > size || to <= from) return null;
  return editor.state.doc.textBetween(from, to, "\n");
}

/**
 * Window `[from, to]` down to the first `maxWords` words, returning an
 * accurate PM position for the window end (not string-length math).
 *
 * TipTap/ProseMirror positions are not string offsets — block boundaries add
 * extra positions that a plain `from + text.slice(0, n).length` estimate
 * would miss, drifting further on selections spanning multiple
 * paragraphs/nodes. Binary-searches `doc.textBetween` (the same function used
 * for both counting and the returned `text`) so the result is exact and the
 * returned `text` matches a later `getEditorRangeText(from, to)` call
 * verbatim when the doc has not changed.
 *
 * Returns `null` when there is no active editor or the range is invalid/empty.
 * Pure equivalent for runners without a live editor: `resolveWindowedSourceRange`
 * in `selectionBudget.ts` (string-prefix estimate).
 */
export function windowDocRange(
  from: number,
  to: number,
  maxWords: number,
): {
  from: number;
  to: number;
  text: string;
  truncated: boolean;
  originalWords: number;
  windowWords: number;
} | null {
  const editor = getActiveEditor();
  if (!editor) return null;
  const { doc } = editor.state;
  const size = doc.content.size;
  const a = Math.max(0, Math.min(from, size));
  const b = Math.max(a, Math.min(to, size));
  if (b <= a) return null;

  const countWords = (s: string): number => s.split(/\s+/).filter(Boolean).length;

  const fullText = doc.textBetween(a, b, "\n");
  const originalWords = countWords(fullText);
  if (originalWords <= maxWords) {
    return {
      from: a,
      to: b,
      text: fullText,
      truncated: false,
      originalWords,
      windowWords: originalWords,
    };
  }

  // Smallest PM position in (a, b] whose text has >= maxWords words.
  let lo = a;
  let hi = b;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    const words = countWords(doc.textBetween(a, mid, "\n"));
    if (words >= maxWords) hi = mid;
    else lo = mid + 1;
  }
  // `lo` sits one character into the last counted word; finish that word so
  // a Partial Replace never leaves the rest of it behind (matches the
  // whitespace-token count of windowPrefixEndInText).
  const windowTo = tokenEndAfter(doc, Math.max(a, Math.min(lo, b)), b);
  const text = doc.textBetween(a, windowTo, "\n");
  return {
    from: a,
    to: windowTo,
    text,
    truncated: true,
    originalWords,
    windowWords: countWords(text),
  };
}

export function replaceRangeInEditor(
  from: number,
  to: number,
  text: string,
  opts?: {
    /** Grow a partial-word range to whole words (Related Words word swap). */
    wholeWords?: boolean;
  },
): boolean {
  const editor = getActiveEditor();
  if (!editor) return false;
  const { doc } = editor.state;
  const size = doc.content.size;
  let a = Math.max(0, Math.min(from, size));
  let b = Math.max(a, Math.min(to, size));
  if (opts?.wholeWords) {
    const r = shrinkRangeToContent(doc, a, b);
    if (r) {
      a = wordStartBefore(doc, r.from);
      b = wordEndAfter(doc, r.to);
    }
  }
  if (b <= a) return false;
  editor
    .chain()
    .focus()
    .setTextSelection({ from: a, to: b })
    .deleteSelection()
    .insertContent(plainTextToInsertHtml(text))
    .run();
  return true;
}

/**
 * Locate `snippet` in the live doc (whitespace-insensitive, block boundaries
 * count as whitespace) and return its PM range — only when it occurs exactly
 * once. Used to re-anchor Insert after when the stored range went stale
 * because text above it changed (I8). Ambiguous / missing → null.
 */
export function findUniqueSnippetRange(
  snippet: string,
): { from: number; to: number } | null {
  const editor = getActiveEditor();
  if (!editor) return null;
  const hits = findSnippetOccurrences(editor.state.doc, snippet);
  return hits.length === 1 ? hits[0]! : null;
}

/**
 * Resolve where a History card applies in the live doc: the stored range when
 * it still holds `snippet` (whitespace-trimmed), else the exact snippet match
 * nearest the stored position; `missing` / `ambiguous` otherwise (callers
 * show a message and offer Copy / Insert at cursor — never a silent caret).
 */
export function resolveHistoryAnchor(
  from: number | null | undefined,
  to: number | null | undefined,
  snippet: string,
  opts?: { wholeWords?: boolean },
): AnchorResolution {
  const editor = getActiveEditor();
  if (!editor) return { ok: false, reason: "no-editor" };
  return resolveAnchorInDoc(editor.state.doc, from, to, snippet, opts);
}

/**
 * Insert `text` right after [from, to]: whitespace-trimmed range, never inside
 * a word (a selection ending mid-word inserts after that word), exactly one
 * separating space on each side where words meet.
 */
export function insertAfterRange(from: number, to: number, text: string): boolean {
  const editor = getActiveEditor();
  if (!editor) return false;
  // Never insert at a clamped/garbage position (callers verify the range).
  const plan = insertAfterPlan(editor.state.doc, from, to, text);
  if (!plan) return false;
  editor
    .chain()
    .focus()
    .insertContentAt(plan.at, plainTextToInsertContent(plan.text))
    .run();
  return true;
}

/**
 * Insert `text` right before [from, to] — the mirror of `insertAfterRange`:
 * whitespace-trimmed range, never inside a word (a selection starting
 * mid-word inserts before that word), exactly one separating space on each
 * side where words meet. One transaction, so one Undo step. Returns where
 * the original text sits after the insert (null = refused / no editor).
 */
export function insertBeforeRange(
  from: number,
  to: number,
  text: string,
): { from: number; to: number } | null {
  const editor = getActiveEditor();
  if (!editor) return null;
  // Never insert at a clamped/garbage position (callers verify the range).
  const plan = insertBeforePlan(editor.state.doc, from, to, text);
  if (!plan) return null;
  const sizeBefore = editor.state.doc.content.size;
  editor
    .chain()
    .focus()
    .insertContentAt(plan.at, plainTextToInsertContent(plan.text))
    .run();
  const delta = editor.state.doc.content.size - sizeBefore;
  return { from: plan.source.from + delta, to: plan.source.to + delta };
}

/**
 * The inline Preview is a decoration (`rewritePreview.ts`), never document
 * content: the original stays in the document, hidden, so saves, the crash
 * journal and exports can't see preview text. At most one Preview exists;
 * this remembers which editor shows it.
 */
let previewEditor: Editor | null = null;

function livePreviewEditor(): Editor | null {
  const ed = previewEditor;
  if (!ed || ed.isDestroyed || !getRewritePreview(ed.state)) {
    previewEditor = null;
    return null;
  }
  return ed;
}

/**
 * - `cleared`: the Preview was showing and is gone (the document never
 *   changed, so the original — plus anything typed around it — is intact).
 * - `none`: no Preview was showing (it may have closed on its own).
 */
export type ClearPreviewResult = "cleared" | "none";

/** End the active Preview. Never edits the document. */
export function clearRewritePreview(): ClearPreviewResult {
  const ed = livePreviewEditor();
  previewEditor = null;
  const tr = ed ? clearRewritePreviewTr(ed.state) : null;
  if (!ed || !tr) {
    notePreviewCleared();
    return "none";
  }
  ed.view.dispatch(tr);
  notePreviewCleared();
  return "cleared";
}

/**
 * Show `rewrite` in place of [from, to] of the active editor (purple,
 * read-only), replacing any other Preview. `_original` is unused: the hidden
 * original is always the live text at [from, to]. False (document untouched)
 * if the range is empty or this editor can't show Previews.
 */
export function previewRewriteInEditor(
  from: number,
  to: number,
  _original: string,
  rewrite: string,
  ownerId: string | null = null,
): boolean {
  const editor = getActiveEditor();
  if (!editor || !rewrite.trim()) return false;
  const size = editor.state.doc.content.size;
  const a = Math.max(0, Math.min(from, size));
  const b = Math.max(a, Math.min(to, size));
  if (b <= a || !editor.state.doc.textBetween(a, b, "\n")) return false;
  const tr = showRewritePreviewTr(editor.state, a, b, rewrite, ownerId);
  if (!tr) return false;
  const other = livePreviewEditor();
  if (other && other !== editor) {
    const clear = clearRewritePreviewTr(other.state);
    if (clear) other.view.dispatch(clear);
  }
  // Unfocused (e.g. the card's button has focus), ProseMirror leaves the
  // browser's selection alone; hiding the original can shift that stale
  // highlight onto visible text. Drop it — the editor's own selection stays.
  // Checked before dispatch: the redraw may detach the selected text node.
  const dom = editor.view.dom;
  const domSel = dom.ownerDocument.getSelection();
  const staleDomSel =
    !editor.view.hasFocus() && !!domSel?.rangeCount && dom.contains(domSel.anchorNode);
  editor.view.dispatch(tr);
  if (!getRewritePreview(editor.state)) return false;
  if (staleDomSel) domSel?.removeAllRanges();
  previewEditor = editor;
  notePreviewShown(ownerId);
  return true;
}

export function isRewritePreviewActive(): boolean {
  return livePreviewEditor() != null;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
