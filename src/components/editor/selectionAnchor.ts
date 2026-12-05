import type { Editor } from "@tiptap/core";
import { rectIntersects, type FloatRect } from "@/lib/floatingPosition";

/**
 * Live viewport rect of a document range (default: the current selection),
 * clipped to the visible part of the prose scroller. Null when the range has
 * scrolled out of view or no longer exists — the selection tools close then;
 * floating tool panels keep their last on-screen spot.
 */
export function selectionAnchor(
  editor: Editor,
  range?: { from: number; to: number },
): () => FloatRect | null {
  return () => {
    if (editor.isDestroyed) return null;
    const size = editor.state.doc.content.size;
    const from = range ? range.from : editor.state.selection.from;
    const to = range ? range.to : editor.state.selection.to;
    if (from < 0 || to > size || from > to) return null;
    let start: { top: number; bottom: number; left: number; right: number };
    let end: typeof start;
    try {
      start = editor.view.coordsAtPos(from);
      end = editor.view.coordsAtPos(to);
    } catch {
      return null;
    }
    let rect: FloatRect = {
      top: Math.min(start.top, end.top),
      bottom: Math.max(start.bottom, end.bottom),
      left: Math.min(start.left, end.left),
      right: Math.max(start.right, end.right),
    };
    const frame =
      (editor.view.dom.closest(".dc-prose-frame") as HTMLElement | null) ??
      editor.view.dom.parentElement;
    if (frame) {
      const f = frame.getBoundingClientRect();
      if (f.width > 0 && f.height > 0) {
        if (!rectIntersects(rect, f)) return null;
        rect = {
          top: Math.max(rect.top, f.top),
          bottom: Math.min(rect.bottom, f.bottom),
          left: Math.max(rect.left, f.left),
          right: Math.min(rect.right, f.right),
        };
      }
    }
    return rect;
  };
}
