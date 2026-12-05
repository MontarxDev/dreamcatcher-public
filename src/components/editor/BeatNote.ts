import { Node, mergeAttributes, textblockTypeInputRule, type Editor } from "@tiptap/core";

/**
 * Scene beat: type `/beat ` at the start of an empty line, write 1–3 lines
 * about what happens, press Enter. Write drafts that moment (cards in History,
 * Insert lands right after the beat) and the beat folds into a small note.
 * Beat notes are never exported and are not story text for AI context.
 */
export const BEAT_ATTR = "data-beat";

export type BeatRunner = (editor: Editor, beatText: string) => void;

let runner: BeatRunner | null = null;
export function setBeatRunner(fn: BeatRunner | null): void {
  runner = fn;
}

export const BeatNote = Node.create({
  name: "beatNote",
  group: "block",
  content: "inline*",
  defining: true,

  addAttributes() {
    return {
      collapsed: {
        default: false,
        parseHTML: (el) => el.getAttribute("data-collapsed") === "true",
        renderHTML: (attrs) => (attrs.collapsed ? { "data-collapsed": "true" } : {}),
      },
    };
  },

  parseHTML() {
    return [{ tag: `div[${BEAT_ATTR}]` }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["div", mergeAttributes(HTMLAttributes, { [BEAT_ATTR]: "", class: "dc-beat", title: "Beat note (not exported)" }), 0];
  },

  addInputRules() {
    return [textblockTypeInputRule({ find: /^\/beat\s$/, type: this.type })];
  },

  addKeyboardShortcuts() {
    const inBeat = (editor: Editor) => editor.state.selection.$from.parent.type.name === this.name;
    const run = (editor: Editor) => {
      if (!inBeat(editor)) return false;
      const $from = editor.state.selection.$from;
      const text = $from.parent.textContent.trim();
      if (!text) {
        editor.commands.setParagraph();
        return true;
      }
      const after = $from.after($from.depth);
      editor
        .chain()
        .command(({ tr }) => {
          tr.setNodeMarkup($from.before($from.depth), undefined, { collapsed: true });
          return true;
        })
        .insertContentAt(after, { type: "paragraph" })
        .setTextSelection(after + 1)
        .run();
      runner?.(editor, text);
      return true;
    };
    return {
      Enter: ({ editor }) => run(editor),
      "Mod-Enter": ({ editor }) => run(editor),
      Backspace: ({ editor }) => {
        if (!inBeat(editor)) return false;
        const { $from, empty } = editor.state.selection;
        if (empty && $from.parentOffset === 0) return editor.commands.setParagraph();
        return false;
      },
      Escape: ({ editor }) => (inBeat(editor) && !editor.state.selection.$from.parent.textContent.trim() ? editor.commands.setParagraph() : false),
    };
  },
});

/** Remove beat notes from stored HTML (export, AI prose). */
export function stripBeatNotes(html: string): string {
  return html.replace(/<div\b[^>]*\bdata-beat\b[^>]*>[\s\S]*?<\/div>/gi, "");
}
