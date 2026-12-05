import { Extension } from "@tiptap/core";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { wordRangeAt } from "@/lib/wordAtPos";

export type SelectionMenuOpenRequest = {
  /** Keyboard open: move focus into the toolbar / menu. */
  focusFirst: boolean;
  /** Only open when the tools are closed (mouseup after a drag). */
  onlyIfClosed?: true;
  /**
   * Open the editor's in-app context menu (Cut / Copy / Paste / Select all +
   * AI actions) instead of the selection pill.
   */
  context?: true;
  /** Document position under the pointer (right-click), for anchoring. */
  pos?: number;
  /** Viewport point of the right-click (fallback anchor). */
  point?: { x: number; y: number };
};

type Options = {
  onOpen: (req: SelectionMenuOpenRequest) => void;
};

function selectWordAt(view: EditorView, pos: number): boolean {
  const r = wordRangeAt(view.state.doc, pos);
  if (!r) return false;
  view.dispatch(
    view.state.tr.setSelection(TextSelection.create(view.state.doc, r.from, r.to)),
  );
  return true;
}

/**
 * Ways to open the editor's menus besides "select with the mouse":
 * - right-click: the in-app context menu (Cut / Copy / Paste / Select all +
 *   the AI actions). On a word it selects the word first (WebKitGTK already
 *   does this natively; Chromium does not). The native menu is suppressed here
 *   (preventDefault, and nativeContextMenuGuard as a backstop) so two menus
 *   never open at once (finding F8). Right-click on blank text still opens
 *   the menu with just the clipboard items.
 * - Shift+F10 / the Menu key: the same menu, with focus in it, selecting the
 *   word at the caret when nothing is selected. Some webviews deliver the Menu
 *   key as a keyboard-initiated `contextmenu` event (button 0) instead of, or
 *   as well as, keydown; both routes open the same menu.
 * - mouseup with a selection while the tools are closed: the selection pill
 *   (re-selecting the same text after Escape changes nothing, so no selection
 *   update fires).
 */
export const SelectionMenuTriggers = Extension.create<Options>({
  name: "selectionMenuTriggers",

  addOptions() {
    return { onOpen: () => {} };
  },

  addProseMirrorPlugins() {
    const options = this.options;
    return [
      new Plugin({
        key: new PluginKey("selectionMenuTriggers"),
        props: {
          handleKeyDown(view, event) {
            const isMenuKey =
              event.key === "ContextMenu" ||
              (event.key === "F10" && event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey);
            if (!isMenuKey) return false;
            const { empty, from } = view.state.selection;
            if (empty) selectWordAt(view, from);
            event.preventDefault();
            options.onOpen({ focusFirst: true, context: true, pos: view.state.selection.from });
            return true;
          },
          handleDOMEvents: {
            contextmenu(view, event) {
              // Never show the browser's own menu over the manuscript.
              event.preventDefault();
              // Keyboard-initiated (Menu key / Shift+F10 in some webviews).
              if (event.button !== 2) {
                const { empty, from } = view.state.selection;
                if (empty) selectWordAt(view, from);
                options.onOpen({ focusFirst: true, context: true, pos: view.state.selection.from });
                return true;
              }
              const point = { x: event.clientX, y: event.clientY };
              const hit = view.posAtCoords({ left: event.clientX, top: event.clientY });
              const { from, to, empty } = view.state.selection;
              if (hit && !empty && hit.pos >= from && hit.pos <= to) {
                options.onOpen({ focusFirst: false, context: true, pos: hit.pos, point });
                return true;
              }
              if (hit) selectWordAt(view, hit.pos);
              options.onOpen({ focusFirst: false, context: true, pos: hit?.pos, point });
              return true;
            },
            mouseup(view, event) {
              if (event.button !== 0) return false;
              window.setTimeout(() => {
                if (view.isDestroyed || view.state.selection.empty) return;
                options.onOpen({ focusFirst: false, onlyIfClosed: true });
              }, 0);
              return false;
            },
          },
        },
      }),
    ];
  },
});
