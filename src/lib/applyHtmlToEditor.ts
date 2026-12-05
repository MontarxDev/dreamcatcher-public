import { createDocument, type Editor } from "@tiptap/core";
import { closeHistory } from "@tiptap/pm/history";
import type { Node as PMNode } from "@tiptap/pm/model";

/**
 * Change the open editor's document to `html` as a **normal edit
 * transaction** (R4): only the differing ranges are replaced, so the caret
 * and anything outside the changed text keep their positions, the change is
 * undoable, and `onUpdate` fires — the editor's own autosave persists it.
 * Because it is a transaction on the live doc, typing before or after it
 * composes with it instead of racing a separate DB write.
 *
 * It is its own undo step (M6): it never merges into the typing just before
 * it, and typing just after it starts a new step, so one Cmd+Z reverts
 * exactly this change.
 *
 * Returns true if the document changed.
 */
export function applyHtmlAsEditorEdit(editor: Editor, html: string): boolean {
  if (editor.isDestroyed) return false;
  const next = createDocument(
    html || "",
    editor.schema,
    editor.options.parseOptions,
  );
  const cur = editor.state.doc;
  if (cur.eq(next)) return false;
  const tr = editor.state.tr;

  if (cur.childCount === next.childCount) {
    // Per top-level block, right to left so earlier positions stay valid.
    const offsets: number[] = [];
    let pos = 0;
    for (let i = 0; i < cur.childCount; i++) {
      offsets.push(pos);
      pos += cur.child(i).nodeSize;
    }
    for (let i = cur.childCount - 1; i >= 0; i--) {
      const a = cur.child(i);
      const b = next.child(i);
      if (a.eq(b)) continue;
      const start = offsets[i]!;
      if (a.type === b.type && a.isTextblock && b.isTextblock && sameAttrs(a, b)) {
        replaceDiff(tr, a, b, start + 1);
      } else {
        tr.replaceWith(start, start + a.nodeSize, b);
      }
    }
  } else {
    replaceDiff(tr, cur, next, 0);
  }
  if (!tr.docChanged) return false;
  editor.view.dispatch(closeHistory(tr));
  // An empty closing transaction: the next keystroke starts a new undo step.
  editor.view.dispatch(closeHistory(editor.state.tr));
  return true;
}

function sameAttrs(a: PMNode, b: PMNode): boolean {
  return JSON.stringify(a.attrs) === JSON.stringify(b.attrs);
}

/** Replace the single differing span between `a` and `b` content, at `base`. */
function replaceDiff(
  tr: Editor["state"]["tr"],
  a: PMNode,
  b: PMNode,
  base: number,
): void {
  const start = a.content.findDiffStart(b.content);
  if (start == null) return;
  const end = a.content.findDiffEnd(b.content);
  if (!end) return;
  let endA = end.a;
  let endB = end.b;
  const overlap = start - Math.min(endA, endB);
  if (overlap > 0) {
    endA += overlap;
    endB += overlap;
  }
  tr.replace(base + start, base + endA, b.slice(start, endB));
}
