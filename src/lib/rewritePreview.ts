/**
 * The inline Preview of a History card's rewrite, as a ProseMirror
 * **decoration** — never document content.
 *
 * The original text stays in the document, hidden (`.dc-rewrite-preview-source`),
 * and the rewrite is drawn in its place by a purple, non-editable widget
 * (`.dc-rewrite-preview`). Showing or clearing a Preview is not a document
 * change, so nothing that reads the document — autosave, Cmd/Ctrl+S, the
 * crash journal, chapter switch/Home/quit flushes, export, AI context — can
 * ever see preview text, and Clear never has to delete anything.
 *
 * The previewed range follows the writer's edits around it (exact mapping,
 * `trackedRange`); if the hidden original itself is edited, or the chapter is
 * reloaded, the Preview closes and its card is told.
 */
import { Extension } from "@tiptap/core";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import { Plugin, PluginKey, Selection } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { EXTERNAL_REPLACE_META } from "@/lib/replaceContentExternally";
import { mapTrackedRange, trackRange, type TrackedRange } from "@/lib/trackedRange";
import { notePreviewClosed, type PreviewCloseReason } from "@/stores/rewritePreviewStore";

export type RewritePreview = {
  range: TrackedRange;
  /** Exact text of the hidden original (what the document must still hold). */
  original: string;
  rewrite: string;
  ownerId: string | null;
};

type PluginState = {
  preview: RewritePreview | null;
  /** Set only by the transaction that closed the Preview on its own. */
  closedBy: PreviewCloseReason | null;
};

type Meta =
  | { type: "show"; from: number; to: number; rewrite: string; ownerId: string | null }
  | { type: "clear" };

export const rewritePreviewKey = new PluginKey<PluginState>("dcRewritePreview");

const textAt = (state: { doc: EditorState["doc"] }, from: number, to: number) =>
  from >= 0 && to <= state.doc.content.size && to > from
    ? state.doc.textBetween(from, to, "\n")
    : null;

function apply(tr: Transaction, prev: PluginState): PluginState {
  let preview = prev.preview;
  let closedBy: PreviewCloseReason | null = null;
  if (preview && tr.docChanged) {
    if (tr.getMeta(EXTERNAL_REPLACE_META)) {
      preview = null;
      closedBy = "reloaded";
    } else {
      const original = preview.original;
      const range = mapTrackedRange(preview.range, tr.mapping, (from, to) => textAt(tr, from, to) === original);
      if (range.frozen || textAt(tr, range.from, range.to) !== original) {
        preview = null;
        closedBy = "source-changed";
      } else {
        preview = { ...preview, range };
      }
    }
  }
  const meta = tr.getMeta(rewritePreviewKey) as Meta | undefined;
  if (meta?.type === "clear") {
    preview = null;
    closedBy = null;
  } else if (meta?.type === "show") {
    const original = textAt(tr, meta.from, meta.to);
    preview = original
      ? { range: trackRange(meta.from, meta.to), original, rewrite: meta.rewrite, ownerId: meta.ownerId }
      : null;
    closedBy = null;
  }
  return preview === prev.preview && closedBy === prev.closedBy ? prev : { preview, closedBy };
}

function widgetDom(rewrite: string): HTMLElement {
  const span = document.createElement("span");
  span.className = "dc-rewrite-preview";
  span.setAttribute("contenteditable", "false");
  span.setAttribute("data-rewrite-preview", "");
  span.setAttribute("aria-label", "Preview of rewrite");
  rewrite.split("\n").forEach((line, i) => {
    if (i > 0) span.appendChild(document.createElement("br"));
    span.appendChild(document.createTextNode(line));
  });
  return span;
}

function decorations(state: EditorState): DecorationSet | null {
  const p = rewritePreviewKey.getState(state)?.preview;
  if (!p) return null;
  const { from, to } = p.range;
  const decos: Decoration[] = [
    // Drawn at the start of the hidden original (side 1: text typed right at
    // `from` lands before it, exactly as the document orders it).
    Decoration.widget(from, () => widgetDom(p.rewrite), {
      side: 1,
      ignoreSelection: true,
      key: `dc-rewrite-preview:${p.rewrite}`,
    }),
    Decoration.inline(from, to, { class: "dc-rewrite-preview-source" }),
  ];
  // Blocks wholly inside the original (other than the one holding the
  // widget) would otherwise leave empty lines behind: hide them, text or not.
  const $from = state.doc.resolve(from);
  const $to = state.doc.resolve(to);
  const firstBlock = $from.parent.isTextblock ? $from.before() : -1;
  state.doc.nodesBetween(from, to, (node, pos) => {
    if (!node.isBlock) return false;
    if (pos !== firstBlock && pos + 1 >= from && pos + node.nodeSize - 1 <= to) {
      decos.push(Decoration.node(pos, pos + node.nodeSize, { class: "dc-rewrite-preview-source-block" }));
      return false;
    }
    return !node.isTextblock;
  });
  // Replace joins the first paragraph's start with the last paragraph's rest
  // (one line). Show the Preview the same way: both paragraphs render inline
  // so the rest continues right after the purple rewrite. Only for sibling
  // paragraphs (a join across list items / quotes isn't a simple line).
  const lastBlock = $to.parent.isTextblock ? $to.before() : -1;
  if (
    firstBlock >= 0 &&
    lastBlock > firstBlock &&
    $from.depth === $to.depth &&
    $from.node($from.depth - 1) === $to.node($to.depth - 1) &&
    $to.parentOffset < $to.parent.content.size
  ) {
    const first = state.doc.nodeAt(firstBlock)!;
    const last = state.doc.nodeAt(lastBlock)!;
    decos.push(
      Decoration.node(firstBlock, firstBlock + first.nodeSize, { class: "dc-rewrite-preview-join" }),
      Decoration.node(lastBlock, lastBlock + last.nodeSize, {
        class: "dc-rewrite-preview-join dc-rewrite-preview-join-end",
      }),
    );
  }
  return DecorationSet.create(state.doc, decos);
}

export function getRewritePreview(state: EditorState): RewritePreview | null {
  return rewritePreviewKey.getState(state)?.preview ?? null;
}

/** False if this editor has no Preview plugin. Not an undo step. */
export function showRewritePreviewTr(
  state: EditorState,
  from: number,
  to: number,
  rewrite: string,
  ownerId: string | null,
): Transaction | null {
  if (!rewritePreviewKey.getState(state)) return null;
  const tr = state.tr
    .setMeta(rewritePreviewKey, { type: "show", from, to, rewrite, ownerId } satisfies Meta)
    .setMeta("addToHistory", false);
  // A selection over the (now hidden) original would be invisible, and typing
  // would replace text the writer can't see: put the caret after it.
  const sel = state.selection;
  if (sel.from < to && sel.to > from) tr.setSelection(Selection.near(tr.doc.resolve(to), 1));
  return tr;
}

export function clearRewritePreviewTr(state: EditorState): Transaction | null {
  if (!getRewritePreview(state)) return null;
  return state.tr.setMeta(rewritePreviewKey, { type: "clear" } satisfies Meta).setMeta("addToHistory", false);
}

export const RewritePreviewExtension = Extension.create({
  name: "dcRewritePreview",

  addProseMirrorPlugins() {
    return [
      new Plugin<PluginState>({
        key: rewritePreviewKey,
        state: {
          init: () => ({ preview: null, closedBy: null }),
          apply,
        },
        props: {
          decorations,
          handleDOMEvents: {
            // While a Preview shows, the browser's own caret can end up next
            // to the read-only widget / hidden original even though the
            // editor's caret is elsewhere, and typed text would land there.
            // Insert plain typing at the editor's caret instead (input rules
            // still run). IME, autocorrect and deletes stay native.
            beforeinput(view, event) {
              const e = event as InputEvent;
              if (e.inputType !== "insertText" || !e.data || e.isComposing || view.composing) return false;
              if (!getRewritePreview(view.state)) return false;
              const text = e.data;
              const { from, to } = view.state.selection;
              const deflt = () => view.state.tr.insertText(text, from, to);
              const handled = view.someProp("handleTextInput", (f) => f(view, from, to, text, deflt));
              if (!handled) view.dispatch(deflt().scrollIntoView());
              e.preventDefault();
              return true;
            },
          },
        },
        view: () => ({
          update(view, prevState) {
            const now = rewritePreviewKey.getState(view.state);
            const before = rewritePreviewKey.getState(prevState)?.preview;
            if (now?.closedBy && before) notePreviewClosed(now.closedBy, before.ownerId);
          },
        }),
      }),
    ];
  },

  // Chapter switch, Home and quit all destroy the chapter's editor. The
  // document never held the Preview, so there is nothing to undo — just tell
  // the card it closed.
  onDestroy() {
    const p = this.editor.state ? getRewritePreview(this.editor.state) : null;
    if (p) notePreviewClosed("chapter-closed", p.ownerId);
  },
});
