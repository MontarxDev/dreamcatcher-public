/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { TextSelection } from "@tiptap/pm/state";
import {
  copySelection,
  cutSelection,
  pasteFromClipboard,
  selectAllText,
} from "@/lib/editorClipboard";

let editor: Editor;
beforeEach(() => {
  const el = document.createElement("div");
  document.body.appendChild(el);
  editor = new Editor({
    element: el,
    extensions: [StarterKit],
    content: "<p>Tina Marlow dragged the bolt-box.</p>",
  });
});
afterEach(() => {
  editor.destroy();
  vi.restoreAllMocks();
  document.body.innerHTML = "";
});

const select = (from: number, to: number) =>
  editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, from, to)));
const setClipboard = (impl: Partial<Clipboard> | undefined) =>
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: impl });
const setExec = (impl: ((c: string) => boolean) | undefined) =>
  Object.defineProperty(document, "execCommand", { configurable: true, value: impl });

describe("copySelection", () => {
  it("uses the native copy command when it works", async () => {
    select(1, 5);
    const exec = vi.fn().mockReturnValue(true);
    setExec(exec);
    setClipboard(undefined);
    expect(await copySelection(editor)).toEqual({ ok: true });
    expect(exec).toHaveBeenCalledWith("copy");
  });

  it("falls back to writeText with the selected text", async () => {
    select(1, 5);
    setExec(() => false);
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard({ writeText } as unknown as Clipboard);
    expect(await copySelection(editor)).toEqual({ ok: true });
    expect(writeText).toHaveBeenCalledWith("Tina");
  });

  it("says so honestly when nothing works", async () => {
    select(1, 5);
    setExec(() => false);
    setClipboard(undefined);
    const r = await copySelection(editor);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.message).toMatch(/Ctrl\+C/);
  });

  it("refuses an empty selection", async () => {
    select(3, 3);
    const r = await copySelection(editor);
    expect(r.ok).toBe(false);
  });
});

describe("cutSelection", () => {
  it("native cut leaves deletion to ProseMirror (no double delete)", async () => {
    select(1, 5);
    const exec = vi.fn().mockReturnValue(true);
    setExec(exec);
    expect(await cutSelection(editor)).toEqual({ ok: true });
    expect(exec).toHaveBeenCalledWith("cut");
    expect(editor.getText()).toContain("Tina Marlow");
  });

  it("fallback removes the text only after the clipboard write succeeded", async () => {
    select(1, 5);
    setExec(() => false);
    const writeText = vi.fn().mockResolvedValue(undefined);
    setClipboard({ writeText } as unknown as Clipboard);
    expect(await cutSelection(editor)).toEqual({ ok: true });
    expect(writeText).toHaveBeenCalledWith("Tina");
    expect(editor.getText().startsWith(" Marlow")).toBe(true);
  });

  it("never deletes text when the clipboard is unavailable", async () => {
    select(1, 5);
    setExec(() => false);
    setClipboard({ writeText: vi.fn().mockRejectedValue(new Error("denied")) } as unknown as Clipboard);
    const r = await cutSelection(editor);
    expect(r.ok).toBe(false);
    expect(editor.getText()).toBe("Tina Marlow dragged the bolt-box.");
  });
});

describe("pasteFromClipboard", () => {
  it("inserts clipboard text at the caret as plain text", async () => {
    select(1, 1);
    setClipboard({ readText: vi.fn().mockResolvedValue("Hello ") } as unknown as Clipboard);
    expect(await pasteFromClipboard(editor)).toEqual({ ok: true });
    expect(editor.getText()).toBe("Hello Tina Marlow dragged the bolt-box.");
  });

  it("replaces the selection", async () => {
    select(1, 5);
    setClipboard({ readText: vi.fn().mockResolvedValue("Dell") } as unknown as Clipboard);
    await pasteFromClipboard(editor);
    expect(editor.getText()).toBe("Dell Marlow dragged the bolt-box.");
  });

  it("reports an empty clipboard instead of doing nothing silently", async () => {
    setClipboard({ readText: vi.fn().mockResolvedValue("") } as unknown as Clipboard);
    const r = await pasteFromClipboard(editor);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.message).toMatch(/no text/);
  });

  it("falls back to the native paste command, then to an honest hint", async () => {
    setClipboard({ readText: vi.fn().mockRejectedValue(new Error("denied")) } as unknown as Clipboard);
    const exec = vi.fn().mockReturnValue(true);
    setExec(exec);
    expect(await pasteFromClipboard(editor)).toEqual({ ok: true });
    expect(exec).toHaveBeenCalledWith("paste");
    setExec(() => false);
    const r = await pasteFromClipboard(editor);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.message).toMatch(/Ctrl\+V/);
  });
});

describe("selectAllText", () => {
  it("selects the whole document", () => {
    selectAllText(editor);
    expect(editor.state.selection.from).toBe(0);
    expect(editor.state.selection.to).toBe(editor.state.doc.content.size);
  });
});
