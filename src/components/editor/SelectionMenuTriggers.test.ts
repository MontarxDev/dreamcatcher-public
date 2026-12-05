/** @vitest-environment happy-dom */
/**
 * Right-click on a word selects it and opens the selection tools (WebKitGTK
 * already selects the word on right-click; Chromium does not — same result on
 * both). Shift+F10 / the Menu key open the tools from the keyboard with focus
 * in the toolbar. Re-selecting the same text after Escape reopens them.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { TextSelection } from "@tiptap/pm/state";
import { SelectionMenuTriggers } from "@/components/editor/SelectionMenuTriggers";

let editor: Editor | null = null;
afterEach(() => {
  editor?.destroy();
  editor = null;
});

function mount(onOpen = vi.fn()) {
  const el = document.createElement("div");
  document.body.appendChild(el);
  editor = new Editor({
    element: el,
    extensions: [StarterKit, SelectionMenuTriggers.configure({ onOpen })],
    content: "<p>Tina Marlow dragged the bolt-box.</p>",
  });
  return { editor, onOpen };
}
const selected = (ed: Editor) => ed.state.doc.textBetween(ed.state.selection.from, ed.state.selection.to);

describe("SelectionMenuTriggers", () => {
  it("right-click on a word selects the word and opens the tools (focus stays in the text)", () => {
    const { editor: ed, onOpen } = mount();
    vi.spyOn(ed.view, "posAtCoords").mockReturnValue({ pos: 8, inside: -1 });
    ed.view.dom.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2, clientX: 50, clientY: 10 }));
    expect(selected(ed)).toBe("Marlow");
    expect(onOpen).toHaveBeenCalledWith({
      focusFirst: false,
      context: true,
      pos: 8,
      point: { x: 50, y: 10 },
    });
  });

  it("right-click inside an existing selection keeps it", () => {
    const { editor: ed, onOpen } = mount();
    ed.view.dispatch(ed.state.tr.setSelection(TextSelection.create(ed.state.doc, 1, 20)));
    vi.spyOn(ed.view, "posAtCoords").mockReturnValue({ pos: 10, inside: -1 });
    ed.view.dom.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 }));
    expect(ed.state.selection.from).toBe(1);
    expect(ed.state.selection.to).toBe(20);
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ focusFirst: false, context: true, pos: 10 }));
  });

  it("suppresses the native WebKit menu so two menus never open at once (F8)", () => {
    const { editor: ed } = mount();
    vi.spyOn(ed.view, "posAtCoords").mockReturnValue({ pos: 8, inside: -1 });
    const ev = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 });
    ed.view.dom.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
  });

  it("right-click on blank space still opens the menu (Paste / Select all), selecting nothing", () => {
    const { editor: ed, onOpen } = mount();
    vi.spyOn(ed.view, "posAtCoords").mockReturnValue(null);
    ed.view.dom.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2, clientX: 5, clientY: 6 }));
    expect(ed.state.selection.empty).toBe(true);
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ context: true, point: { x: 5, y: 6 } }));
  });

  it("a keyboard-initiated contextmenu event (button 0) opens the menu with focus in it", () => {
    const { editor: ed, onOpen } = mount();
    ed.view.dispatch(ed.state.tr.setSelection(TextSelection.create(ed.state.doc, 3)));
    const ev = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 0 });
    ed.view.dom.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    expect(selected(ed)).toBe("Tina");
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ focusFirst: true, context: true }));
  });

  it.each([
    [{ key: "F10", shiftKey: true }],
    [{ key: "ContextMenu" }],
  ])("keyboard %o opens the tools with focus, selecting the word at the caret", (init) => {
    const { editor: ed, onOpen } = mount();
    ed.view.dispatch(ed.state.tr.setSelection(TextSelection.create(ed.state.doc, 3)));
    const ev = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init });
    ed.view.dom.dispatchEvent(ev);
    expect(selected(ed)).toBe("Tina");
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ focusFirst: true, context: true }));
    expect(ev.defaultPrevented).toBe(true);
  });

  it("keyboard open on whitespace with no selection still opens the menu (Paste / Select all)", () => {
    const { editor: ed, onOpen } = mount();
    ed.commands.setContent("<p>a — b</p>");
    // caret between "—" and " b": no word character on either side
    ed.view.dispatch(ed.state.tr.setSelection(TextSelection.create(ed.state.doc, 4)));
    ed.view.dom.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key: "F10", shiftKey: true }));
    expect(ed.state.selection.empty).toBe(true);
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ focusFirst: true, context: true }));
  });

  it("mouseup with a selection asks to (re)open the tools if they are closed", async () => {
    const { editor: ed, onOpen } = mount();
    ed.view.dispatch(ed.state.tr.setSelection(TextSelection.create(ed.state.doc, 1, 5)));
    ed.view.dom.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, button: 0 }));
    await new Promise((r) => setTimeout(r, 5));
    expect(onOpen).toHaveBeenCalledWith({ focusFirst: false, onlyIfClosed: true });
  });
});
