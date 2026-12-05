/** @vitest-environment happy-dom */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { TextSelection } from "@tiptap/pm/state";
import { EditorContextMenu } from "@/components/selection/EditorContextMenu";
import { SelectionMenu } from "@/components/selection/SelectionMenu";
import { useToastStore } from "@/stores/toastStore";

let editor: Editor;
beforeEach(() => {
  const el = document.createElement("div");
  document.body.appendChild(el);
  editor = new Editor({
    element: el,
    extensions: [StarterKit],
    content: "<p>Tina Marlow dragged the bolt-box.</p>",
  });
  useToastStore.setState({ toasts: [] });
});
afterEach(() => {
  cleanup();
  editor.destroy();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

const anchor = () => ({ top: 100, bottom: 120, left: 600, right: 660 });
const select = (from: number, to: number) =>
  editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, from, to)));
const setClipboard = (impl: Partial<Clipboard> | undefined) =>
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: impl });

function mount(
  state: Parameters<typeof EditorContextMenu>[0]["state"],
  extra: Partial<Parameters<typeof EditorContextMenu>[0]> = {},
) {
  const onAction = vi.fn();
  const onDismiss = vi.fn();
  const onReturnFocus = vi.fn();
  render(
    <EditorContextMenu
      state={state}
      editor={editor}
      onAction={onAction}
      onDismiss={onDismiss}
      onReturnFocus={onReturnFocus}
      {...extra}
    />,
  );
  return { onAction, onDismiss, onReturnFocus };
}

describe("EditorContextMenu", () => {
  it("renders nothing for a non-context state (the pill owns that)", () => {
    mount({ text: "Tina", getAnchor: anchor });
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("the selection pill stays hidden while the context menu is open", () => {
    render(
      <SelectionMenu
        state={{ kind: "context", text: "Tina", getAnchor: anchor }}
        onAction={vi.fn()}
        onDismiss={vi.fn()}
      />,
    );
    expect(screen.queryByRole("toolbar")).toBeNull();
  });

  it("with a selected word: Cut/Copy/Paste/Select all then the word AI actions", () => {
    mount({ kind: "context", text: "Tina", getAnchor: anchor });
    const menu = screen.getByRole("menu", { name: "Editor menu" });
    expect(menu.closest("[data-floating-layer]")).toBeTruthy();
    expect(menu.parentElement?.id).toBe("dc-popups"); // popup landmark host
    expect(menu.parentElement?.parentElement).toBe(document.body);
    const labels = screen.getAllByRole("menuitem").map((b) => b.textContent?.replace(/Ctrl\+\w/, "").trim());
    expect(labels).toEqual([
      "Cut",
      "Copy",
      "Paste",
      "Select all",
      "Pin as canon",
      "Comment",
      "Describe",
      "Quick Edit",
      "Related Words",
      "Brainstorm",
    ]);
    expect((screen.getByTestId("ctx-cut") as HTMLButtonElement).disabled).toBe(false);
  });

  it("with a sentence: primary actions plus a More submenu for the rest", () => {
    mount({ kind: "context", text: "A longer sentence of words.", getAnchor: anchor });
    expect(screen.getByRole("menuitem", { name: "Rewrite" })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: "Continuity" })).toBeNull();
    fireEvent.click(screen.getByRole("menuitem", { name: /more/i }));
    const cont = screen.getByRole("menuitem", { name: "Continuity" });
    expect(cont.closest("[data-submenu='selection-more']")).toBeTruthy();
  });

  it("with no selection: Cut/Copy are disabled, Paste/Select all work, no AI actions", () => {
    mount({ kind: "context", text: "", top: 50, left: 50 });
    expect((screen.getByTestId("ctx-cut") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("ctx-copy") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("ctx-paste") as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByRole("menuitem", { name: "Rewrite" })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: "Comment" })).toBeNull();
  });

  it("an AI action runs with the selected text and closes the menu", () => {
    const { onAction, onDismiss } = mount({ kind: "context", text: "Tina", getAnchor: anchor });
    fireEvent.click(screen.getByRole("menuitem", { name: "Describe" }));
    expect(onAction).toHaveBeenCalledWith("describe", "Tina");
    expect(onDismiss).toHaveBeenCalled();
  });

  it("Copy uses the clipboard and returns focus to the manuscript", async () => {
    select(1, 5);
    Object.defineProperty(document, "execCommand", { configurable: true, value: () => false });
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard({ writeText } as unknown as Clipboard);
    const { onDismiss, onReturnFocus } = mount({ kind: "context", text: "Tina", getAnchor: anchor });
    fireEvent.click(screen.getByTestId("ctx-copy"));
    expect(onDismiss).toHaveBeenCalled();
    await waitFor(() => expect(onReturnFocus).toHaveBeenCalled());
    expect(writeText).toHaveBeenCalledWith("Tina");
  });

  it("Paste inserts the clipboard text at the caret", async () => {
    select(1, 1);
    setClipboard({ readText: vi.fn().mockResolvedValue("Hello ") } as unknown as Clipboard);
    const { onReturnFocus } = mount({ kind: "context", text: "", top: 10, left: 10 });
    fireEvent.click(screen.getByTestId("ctx-paste"));
    await waitFor(() => expect(onReturnFocus).toHaveBeenCalled());
    expect(editor.getText()).toBe("Hello Tina Marlow dragged the bolt-box.");
  });

  it("Paste reports honestly (toast) when the clipboard cannot be read", async () => {
    setClipboard(undefined);
    Object.defineProperty(document, "execCommand", { configurable: true, value: () => false });
    const { onReturnFocus } = mount({ kind: "context", text: "", top: 10, left: 10 });
    fireEvent.click(screen.getByTestId("ctx-paste"));
    await waitFor(() => expect(onReturnFocus).toHaveBeenCalled());
    expect(useToastStore.getState().toasts.map((t) => t.message).join(" ")).toMatch(/Ctrl\+V/);
  });

  it("Select all selects the whole manuscript", async () => {
    const { onReturnFocus } = mount({ kind: "context", text: "", top: 10, left: 10 });
    fireEvent.click(screen.getByTestId("ctx-select-all"));
    await waitFor(() => expect(onReturnFocus).toHaveBeenCalled());
    expect(editor.state.selection.to).toBe(editor.state.doc.content.size);
  });

  it("keyboard: focusFirst focuses Cut; arrows wrap; Enter activates; Escape closes and returns focus", () => {
    const { onDismiss, onReturnFocus, onAction } = mount({
      kind: "context",
      text: "Tina",
      getAnchor: anchor,
      focusFirst: true,
    });
    const menu = screen.getByRole("menu", { name: "Editor menu" });
    const items = () => Array.from(menu.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
    expect(document.activeElement).toBe(items()[0]);
    fireEvent.keyDown(menu, { key: "ArrowDown" });
    expect(document.activeElement).toBe(items()[1]);
    fireEvent.keyDown(menu, { key: "ArrowUp" });
    fireEvent.keyDown(menu, { key: "ArrowUp" });
    expect(document.activeElement).toBe(items()[items().length - 1]);
    fireEvent.keyDown(menu, { key: "Home" });
    expect(document.activeElement).toBe(items()[0]);
    fireEvent.keyDown(menu, { key: "End" });
    fireEvent.keyDown(menu, { key: "Enter" });
    expect(onAction).toHaveBeenCalledWith("brainstorm", "Tina");
    fireEvent.keyDown(menu, { key: "Escape" });
    expect(onDismiss).toHaveBeenCalled();
    expect(onReturnFocus).toHaveBeenCalled();
  });

  it("mouse-opened menu (no focusFirst) still takes keyboard focus: ArrowDown, Home/End, Enter, Escape work", () => {
    const { onDismiss, onReturnFocus, onAction } = mount({
      kind: "context",
      text: "Tina",
      top: 40,
      left: 40,
      focusFirst: false,
    });
    const menu = screen.getByRole("menu", { name: "Editor menu" });
    const items = () => Array.from(menu.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
    // Focus lands inside the menu (on the menu itself), not back in the editor.
    expect(menu.contains(document.activeElement)).toBe(true);
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(items()[0]);
    fireEvent.keyDown(document.activeElement!, { key: "End" });
    expect(document.activeElement).toBe(items()[items().length - 1]);
    fireEvent.keyDown(document.activeElement!, { key: "Home" });
    expect(document.activeElement).toBe(items()[0]);
    fireEvent.keyDown(document.activeElement!, { key: "End" });
    fireEvent.keyDown(document.activeElement!, { key: "Enter" });
    expect(onAction).toHaveBeenCalledWith("brainstorm", "Tina");
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(onDismiss).toHaveBeenCalled();
    expect(onReturnFocus).toHaveBeenCalled();
  });

  it("mouse-opened menu: ArrowUp from the menu itself goes to the last item; Escape straight away returns focus", () => {
    const { onDismiss, onReturnFocus } = mount({ kind: "context", text: "Tina", top: 40, left: 40 });
    const menu = screen.getByRole("menu", { name: "Editor menu" });
    const items = Array.from(menu.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowUp" });
    expect(document.activeElement).toBe(items[items.length - 1]);
    act(() => (menu as HTMLElement).focus());
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(onDismiss).toHaveBeenCalled();
    expect(onReturnFocus).toHaveBeenCalled();
  });

  it("mouse-opened menu: typing or a Ctrl shortcut hands focus back to the manuscript and closes", () => {
    const { onDismiss, onReturnFocus } = mount({ kind: "context", text: "Tina", top: 40, left: 40 });
    fireEvent.keyDown(document.activeElement!, { key: "x" });
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onReturnFocus).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document.activeElement!, { key: "c", ctrlKey: true });
    expect(onDismiss).toHaveBeenCalledTimes(2);
  });

  it("mouse-opened menu with nothing selected: ArrowDown lands on the first enabled item (Paste)", () => {
    mount({ kind: "context", text: "", top: 10, left: 10 });
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect((document.activeElement as HTMLElement).dataset.testid).toBe("ctx-paste");
  });

  it("keyboard: focus skips disabled Cut/Copy when nothing is selected", () => {
    mount({ kind: "context", text: "", top: 10, left: 10, focusFirst: true });
    expect((document.activeElement as HTMLElement).dataset.testid).toBe("ctx-paste");
  });

  it("ArrowRight on More opens the submenu with focus inside; ArrowLeft returns", async () => {
    mount({ kind: "context", text: "A longer sentence of words.", getAnchor: anchor, focusFirst: true });
    const menu = screen.getByRole("menu", { name: "Editor menu" });
    const more = screen.getByRole("menuitem", { name: /more/i });
    act(() => more.focus());
    fireEvent.keyDown(menu, { key: "ArrowRight" });
    const sub = await screen.findByRole("menu", { name: "More selection tools" });
    await waitFor(() => expect(sub.contains(document.activeElement)).toBe(true));
    fireEvent.keyDown(sub, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(more);
  });

  it("closes on an outside press", () => {
    const { onDismiss } = mount({ kind: "context", text: "Tina", getAnchor: anchor });
    fireEvent.pointerDown(document.body);
    expect(onDismiss).toHaveBeenCalled();
  });

  it("stays put on a press inside the menu (mousedown does not steal editor focus)", () => {
    const { onDismiss } = mount({ kind: "context", text: "Tina", getAnchor: anchor });
    const item = screen.getByTestId("ctx-copy");
    const notPrevented = fireEvent.mouseDown(item);
    expect(notPrevented).toBe(false);
    fireEvent.pointerDown(item);
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it("is placed by FloatingLayer: flips left and up against the bottom-right corner", () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 1280 });
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 800 });
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this.dataset.editorContextMenu !== undefined) {
        return { x: 0, y: 0, top: 0, left: 0, right: 220, bottom: 300, width: 220, height: 300, toJSON() { return {}; } } as DOMRect;
      }
      return { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON() { return {}; } } as DOMRect;
    });
    mount({ kind: "context", text: "Tina", top: 790, left: 1275 });
    const menu = screen.getByRole("menu", { name: "Editor menu" });
    const left = parseFloat(menu.style.left);
    const top = parseFloat(menu.style.top);
    expect(left + 220).toBeLessThanOrEqual(1280 - 2);
    expect(top + 300).toBeLessThanOrEqual(800 - 2);
    expect(top).toBeLessThan(790);
  });

  it("offers spelling suggestions and still has Cut, Copy, and Paste", () => {
    const onSpellReplace = vi.fn();
    const onSpellAdd = vi.fn();
    const onSpellIgnore = vi.fn();
    mount(
      { kind: "context", text: "teh", getAnchor: anchor },
      {
        spell: { word: "teh", suggestions: ["the", "ten"] },
        onSpellReplace,
        onSpellAdd,
        onSpellIgnore,
      },
    );
    expect(screen.getByTestId("ctx-cut")).toBeTruthy();
    expect(screen.getByTestId("ctx-copy")).toBeTruthy();
    expect(screen.getByTestId("ctx-paste")).toBeTruthy();
    fireEvent.click(screen.getByTestId("ctx-suggest-the"));
    expect(onSpellReplace).toHaveBeenCalledWith("the");
    fireEvent.click(screen.getByTestId("ctx-add-dictionary"));
    expect(onSpellAdd).toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("ctx-ignore-spelling"));
    expect(onSpellIgnore).toHaveBeenCalled();
  });
});

describe("EditorContextMenu hover help (tester round)", () => {
  it("every AI item carries an explanation for the hover bubble", () => {
    select(1, 12);
    mount({ text: "Tina Marlow dragged", kind: "context", getAnchor: anchor });
    const items = screen.getAllByRole("menuitem").filter((b) => /Rewrite|Expand|Describe|Brainstorm/.test(b.textContent ?? ""));
    expect(items.length).toBeGreaterThan(0);
    for (const b of items) expect((b.getAttribute("data-tooltip") ?? "").length).toBeGreaterThan(30);
  });
});

describe("Pin as canon (extras 2)", () => {
  it("pins the selection to Key Details, or the sentence at the caret when nothing is selected", async () => {
    const { useBibleStore } = await import("@/stores/bibleStore");
    const { emptyStoryBibleData } = await import("@/domain/bible/types");
    useBibleStore.setState({ data: emptyStoryBibleData(), projectId: null, undoStack: [] });
    const first = mount({ kind: "context", text: "Tina Marlow", getAnchor: anchor });
    const item = screen.getByTestId("ctx-pin-canon");
    expect(item.textContent).toMatch(/Pin as canon/);
    expect(item.getAttribute("data-tooltip")).toMatch(/Key Details/);
    fireEvent.click(item);
    expect(first.onDismiss).toHaveBeenCalled();
    expect(useBibleStore.getState().data.keyDetails).toBe("Tina Marlow");
    cleanup();
    select(5, 5);
    mount({ kind: "context", text: "", getAnchor: anchor });
    fireEvent.click(screen.getByTestId("ctx-pin-canon"));
    expect(useBibleStore.getState().data.keyDetails).toBe("Tina Marlow\nTina Marlow dragged the bolt-box.");
  });
});
