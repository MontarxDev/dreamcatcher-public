import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { prefersReducedMotion } from "@/lib/motion";

type Options = { enabled: () => boolean };

function scrollParent(el: HTMLElement | null): HTMLElement | null {
  let n = el?.parentElement ?? null;
  while (n) {
    const o = getComputedStyle(n).overflowY;
    if ((o === "auto" || o === "scroll") && n.scrollHeight > n.clientHeight) return n;
    n = n.parentElement;
  }
  return null;
}

/** Amount to scroll so the caret sits at the vertical middle of the scroller (0 when close enough). */
export function typewriterDelta(caretTop: number, boxTop: number, boxHeight: number): number {
  const delta = caretTop - (boxTop + boxHeight / 2);
  return Math.abs(delta) < 24 ? 0 : delta;
}

export function centerCaret(view: EditorView): void {
  const box = scrollParent(view.dom as HTMLElement);
  if (!box) return;
  let caret: { top: number };
  try {
    caret = view.coordsAtPos(view.state.selection.head);
  } catch {
    return;
  }
  const r = box.getBoundingClientRect();
  const d = typewriterDelta(caret.top, r.top, r.height);
  if (!d) return;
  box.scrollTo({ top: box.scrollTop + d, behavior: prefersReducedMotion() ? "auto" : "smooth" });
}

/** Typewriter scrolling: after typing / moving the caret, keep the line centred. */
export const TypewriterScroll = Extension.create<Options>({
  name: "typewriterScroll",
  addOptions() {
    return { enabled: () => false };
  },
  addProseMirrorPlugins() {
    const enabled = this.options.enabled;
    return [
      new Plugin({
        key: new PluginKey("typewriterScroll"),
        view: () => ({
          update: (view, prev) => {
            if (!enabled() || !view.hasFocus()) return;
            if (prev && prev.selection.eq(view.state.selection) && prev.doc.eq(view.state.doc)) return;
            requestAnimationFrame(() => centerCaret(view));
          },
        }),
      }),
    ];
  },
});
