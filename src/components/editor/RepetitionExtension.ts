import { Extension } from "@tiptap/core";
import type { Node as PmNode } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { findRepetitions, repetitionTitle } from "@/domain/editor/repetition";

export const repetitionKey = new PluginKey<DecorationSet>("repetition");

type Options = { enabled: () => boolean; watch: () => string[]; ignore: () => string[] };

let refresh: (() => void) | null = null;
export function requestRepetitionRefresh(): void {
  refresh?.();
}

/** Whole-chapter text with a map back to document positions. */
export function docTextWithMap(doc: PmNode): { text: string; posAt: (offset: number) => number } {
  let text = "";
  const starts: { off: number; pos: number }[] = [];
  doc.descendants((node, pos) => {
    if (node.isText) {
      starts.push({ off: text.length, pos });
      text += node.text;
    } else if (node.isBlock && text.length) {
      text += "\n";
    }
    return true;
  });
  const posAt = (offset: number) => {
    let lo = 0;
    let hi = starts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (starts[mid]!.off <= offset) lo = mid;
      else hi = mid - 1;
    }
    const s = starts[lo];
    return s ? s.pos + (offset - s.off) : 0;
  };
  return { text, posAt };
}

export function repetitionDecorations(doc: PmNode, watch: string[], ignore: string[]): DecorationSet {
  const { text, posAt } = docTextWithMap(doc);
  const hits = findRepetitions(text, { watch, ignore });
  return DecorationSet.create(
    doc,
    hits.map((h) =>
      Decoration.inline(posAt(h.from), posAt(h.to), { class: "dc-repeat", title: repetitionTitle(h) }),
    ),
  );
}

/**
 * Quiet underline for repeated words (off by default). Repaints the chapter a
 * moment after typing stops. Decorations are not document content.
 */
export const RepetitionExtension = Extension.create<Options>({
  name: "repetition",
  addOptions() {
    return { enabled: () => false, watch: () => [], ignore: () => [] };
  },
  addProseMirrorPlugins() {
    const o = this.options;
    const key = repetitionKey;
    return [
      new Plugin<DecorationSet>({
        key,
        state: {
          init: () => DecorationSet.empty,
          apply(tr, old) {
            const next = tr.getMeta(key) as DecorationSet | undefined;
            if (next) return next;
            return old.map(tr.mapping, tr.doc);
          },
        },
        props: { decorations: (state) => key.getState(state) ?? DecorationSet.empty },
        view(view) {
          let timer = 0;
          const paint = () => {
            if (view.isDestroyed) return;
            const set = o.enabled() ? repetitionDecorations(view.state.doc, o.watch(), o.ignore()) : DecorationSet.empty;
            view.dispatch(view.state.tr.setMeta(key, set).setMeta("addToHistory", false));
          };
          const schedule = (ms = 700) => {
            window.clearTimeout(timer);
            timer = window.setTimeout(paint, ms);
          };
          refresh = () => schedule(0);
          schedule(0);
          return {
            update(v, prev) {
              if (!prev.doc.eq(v.state.doc)) schedule();
            },
            destroy() {
              window.clearTimeout(timer);
              if (refresh) refresh = null;
            },
          };
        },
      }),
    ];
  },
});
