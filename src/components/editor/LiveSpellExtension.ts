import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { EditorView } from "@tiptap/pm/view";
import { misspelledWith } from "@/domain/cleanup/spellEngine";
import { loadSpeller } from "@/domain/cleanup/spellSession";
import { misspellingsInBlock } from "@/domain/editor/liveSpell";

export const liveSpellKey = new PluginKey<DecorationSet>("liveSpell");

let requestRefresh: (() => void) | null = null;

/** Recheck the caret paragraph after the language or dictionary changes. */
export function requestLiveSpellRefresh(): void {
  requestRefresh?.();
}

type Options = {
  language: () => string;
  customWords: () => readonly string[];
};

/**
 * Underlines misspellings in the paragraph being edited. The check runs after
 * the keystroke, on that paragraph only, so typing a long chapter stays cheap.
 * Decorations are not document content.
 */
export const LiveSpellExtension = Extension.create<Options>({
  name: "liveSpell",

  addOptions() {
    return { language: () => "en", customWords: () => [] };
  },

  addProseMirrorPlugins() {
    const options = this.options;
    const key = liveSpellKey;
    return [
      new Plugin<DecorationSet>({
        key,
        state: {
          init() {
            return DecorationSet.empty;
          },
          apply(tr, old) {
            const next = tr.getMeta(key) as DecorationSet | undefined;
            if (next) return next;
            return old.map(tr.mapping, tr.doc);
          },
        },
        props: {
          decorations(state) {
            return key.getState(state) ?? DecorationSet.empty;
          },
        },
        view(editorView) {
          let timer = 0;
          let generation = 0;
          const schedule = () => {
            window.clearTimeout(timer);
            const gen = ++generation;
            timer = window.setTimeout(() => {
              void paint(editorView, gen);
            }, 0);
          };
          const paint = async (view: EditorView, gen: number) => {
            if (view.isDestroyed || gen !== generation) return;
            const language = options.language();
            const spell = await loadSpeller(language);
            if (view.isDestroyed || gen !== generation) return;
            const { selection, doc } = view.state;
            const $from = selection.$from;
            if (!$from.parent.isTextblock) return;
            const blockPos = $from.before($from.depth);
            const custom = new Set(options.customWords().map((w) => w.toLowerCase()));
            const hits = spell
              ? misspellingsInBlock(
                  $from.parent,
                  blockPos,
                  selection.from,
                  language,
                  (word) => misspelledWith(spell, word, custom),
                )
              : [];
            const decos = DecorationSet.create(
              doc,
              hits.map((hit) =>
                Decoration.inline(hit.from, hit.to, {
                  class: "dc-spell-miss",
                  spellcheck: "false",
                }),
              ),
            );
            if (view.isDestroyed || gen !== generation) return;
            view.dispatch(view.state.tr.setMeta(key, decos).setMeta("addToHistory", false));
          };
          schedule();
          requestRefresh = schedule;
          return {
            update(view, prev) {
              if (view.state.doc.eq(prev.doc) && view.state.selection.eq(prev.selection)) return;
              schedule();
            },
            destroy() {
              if (requestRefresh === schedule) requestRefresh = null;
              generation += 1;
              window.clearTimeout(timer);
            },
          };
        },
      }),
    ];
  },
});
