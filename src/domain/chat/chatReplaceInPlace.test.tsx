/** @vitest-environment happy-dom */
/**
 * Item 4 — Chat edit actions replace the target text IN PLACE (not only insert
 * at the caret), with an exact before/after preview, explicit Apply/Cancel,
 * one Undo step, and honest refusals when the target can't be found / moved.
 */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  applyChatEditActionResult,
  describeChatEditAction,
  parseChatEditActions,
  resolveChatReplaceTarget,
  type ChatEditAction,
} from "@/domain/chat/chatEditActions";
import { registerActiveEditor } from "@/lib/editorRegistry";
import { ChatPanel } from "@/components/sidebar-right/ChatPanel";
import { useChatStore } from "@/stores/chatStore";

const LEAD = "The harbor bell rang twice before dawn.";
const TARGET = "Mara Voss climbed the pier with the clasp in her fist.";
const TAIL = "Nobody else was awake.";
const P2 = "Fog rolled in from the Salt Reach in thick grey sheets.";
const HTML = `<p>${LEAD} ${TARGET} ${TAIL}</p><p>${P2}</p>`;

let editor: Editor | null = null;

function mount(html = HTML, docId = "d1") {
  editor = new Editor({
    extensions: [StarterKit.configure({ undoRedo: { newGroupDelay: 0 } })],
    content: html,
  });
  registerActiveEditor(editor as never, docId);
  return editor;
}

function find(ed: Editor, needle: string): { from: number; to: number } {
  let out: { from: number; to: number } | null = null;
  ed.state.doc.descendants((node, pos) => {
    if (out || !node.isText) return !out;
    const i = (node.text ?? "").indexOf(needle);
    if (i >= 0) out = { from: pos + i, to: pos + i + needle.length };
    return !out;
  });
  if (!out) throw new Error(`not found: ${needle}`);
  return out;
}

const docText = () => editor!.state.doc.textBetween(0, editor!.state.doc.content.size, "\n", " ");
const fence = (actions: unknown[]) => "ok\n```json\n" + JSON.stringify({ actions }) + "\n```";
const replace = (over: Record<string, unknown> = {}): ChatEditAction =>
  ({ type: "replace_editor", find: TARGET, text: "Mara Voss hauled herself up the pier, clasp white-knuckled.", ...over }) as ChatEditAction;

beforeEach(() => {
  useChatStore.setState({ threads: [], activeThreadId: null, busy: false } as never);
});
afterEach(() => {
  cleanup();
  registerActiveEditor(null);
  editor?.destroy();
  editor = null;
});

describe("parse + describe replace_editor", () => {
  it("parses find/text and the selection target; rejects empty/invalid", () => {
    const actions = parseChatEditActions(
      fence([
        { type: "replace_editor", find: "old line", text: "new line" },
        { type: "replace_editor", target: "selection", text: "swap" },
        { type: "replace_editor", text: "no target" },
        { type: "replace_editor", find: "x", text: "   " },
        { type: "replace_editor", find: "  ", text: "y" },
        { type: "replace_editor", find: 3, text: "y" },
      ]),
    );
    expect(actions).toEqual([
      { type: "replace_editor", find: "old line", text: "new line" },
      { type: "replace_editor", target: "selection", text: "swap" },
    ]);
  });

  it("describes it as a replace, naming the target — not an insert", () => {
    const d = describeChatEditAction(replace());
    expect(d).toMatch(/^Replace in editor/);
    expect(d).not.toMatch(/^Insert/);
  });
});

describe("resolveChatReplaceTarget", () => {
  it("finds the exact text and reports it as the before-text", () => {
    mount();
    const r = resolveChatReplaceTarget(replace());
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.before).toBe(TARGET);
      expect(editor!.state.doc.textBetween(r.from, r.to)).toBe(TARGET);
    }
  });

  it("uses the selection captured at send time when the action says target:selection", () => {
    const ed = mount();
    const r0 = find(ed, TARGET);
    const r = resolveChatReplaceTarget(
      { type: "replace_editor", target: "selection", text: "X", anchor: { ...r0, docId: "d1", text: TARGET } } as ChatEditAction,
    );
    expect(r.ok && r.before).toBe(TARGET);
  });

  it("selection target with no captured selection → honest error", () => {
    mount();
    const r = resolveChatReplaceTarget({ type: "replace_editor", target: "selection", text: "X" } as ChatEditAction);
    expect(r).toMatchObject({ ok: false, reason: "no-selection" });
    expect(!r.ok && r.message).toMatch(/select/i);
  });

  it("text not in the chapter → missing with a clear message", () => {
    mount();
    const r = resolveChatReplaceTarget(replace({ find: "A sentence that is not there." }));
    expect(r).toMatchObject({ ok: false, reason: "missing" });
    expect(!r.ok && r.message).toMatch(/not found|can.t find|changed/i);
  });

  it("text that appears twice → ambiguous (never guesses)", () => {
    mount(`<p>He ran. He ran.</p>`);
    const r = resolveChatReplaceTarget(replace({ find: "He ran." }));
    expect(r).toMatchObject({ ok: false, reason: "ambiguous" });
  });

  it("no editor → honest error", () => {
    const r = resolveChatReplaceTarget(replace());
    expect(r).toMatchObject({ ok: false, reason: "no-editor" });
  });

  it("selection captured in another chapter is not used", () => {
    const ed = mount(HTML, "d2");
    const r0 = find(ed, TARGET);
    const r = resolveChatReplaceTarget(
      { type: "replace_editor", target: "selection", text: "X", anchor: { ...r0, docId: "d1", text: TARGET } } as ChatEditAction,
    );
    expect(r).toMatchObject({ ok: false, reason: "wrong-document" });
  });

  it("a find with leading/trailing whitespace still targets exactly the words", () => {
    mount();
    const r = resolveChatReplaceTarget(replace({ find: `  ${TARGET} ` }));
    expect(r.ok && r.before).toBe(TARGET);
  });
});

describe("applyChatEditActionResult — replace in place", () => {
  it("replaces exactly the target and nothing else", () => {
    mount();
    const out = applyChatEditActionResult(replace());
    expect(out.ok).toBe(true);
    expect(docText()).toBe(
      `${LEAD} Mara Voss hauled herself up the pier, clasp white-knuckled. ${TAIL}\n${P2}`,
    );
  });

  it("is ONE undo step that restores the original document exactly", () => {
    const ed = mount();
    const before = ed.getHTML();
    applyChatEditActionResult(replace());
    expect(ed.getHTML()).not.toBe(before);
    ed.commands.undo();
    expect(ed.getHTML()).toBe(before);
  });

  it("does not move the caret-insert path: nothing is inserted at the caret", () => {
    const ed = mount();
    ed.commands.setTextSelection(1);
    applyChatEditActionResult(replace());
    expect(docText().startsWith(LEAD)).toBe(true);
    expect(docText().split("hauled herself").length - 1).toBe(1);
  });

  it("refuses when the text is gone, leaves the document untouched", () => {
    const ed = mount();
    const html = ed.getHTML();
    const out = applyChatEditActionResult(replace({ find: "Never written." }));
    expect(out.ok).toBe(false);
    expect(out.message).toMatch(/not found|can.t find|changed/i);
    expect(ed.getHTML()).toBe(html);
  });

  it("refuses when the text changed since the preview (expectedBefore mismatch)", () => {
    const ed = mount();
    const html = ed.getHTML();
    const out = applyChatEditActionResult(replace(), { expectedBefore: "Some other text entirely." });
    expect(out.ok).toBe(false);
    expect(out.message).toMatch(/changed/i);
    expect(ed.getHTML()).toBe(html);
  });

  it("refuses when edits made the target ambiguous", () => {
    const ed = mount(`<p>He ran. He ran.</p>`);
    const html = ed.getHTML();
    const out = applyChatEditActionResult(replace({ find: "He ran." }));
    expect(out.ok).toBe(false);
    expect(ed.getHTML()).toBe(html);
  });

  it("follows the text when something above it was added after the preview", () => {
    const ed = mount();
    const pre = resolveChatReplaceTarget(replace());
    ed.chain().insertContentAt(1, "Prologue line. ").run();
    const out = applyChatEditActionResult(replace(), { expectedBefore: pre.ok ? pre.before : "" });
    expect(out.ok).toBe(true);
    expect(docText()).toContain("Prologue line. ");
    expect(docText()).toContain("hauled herself");
    expect(docText()).not.toContain(TARGET);
  });

  it("no editor → honest 'No editor' result, ok:false", () => {
    const out = applyChatEditActionResult(replace());
    expect(out.ok).toBe(false);
  });
});

function seedChat(actions: unknown[]) {
  const st = useChatStore.getState();
  const id = st.ensureThread(null);
  st.addMessage(id, "user", "tighten that line");
  st.addMessage(id, "assistant", fence(actions));
}

describe("ChatPanel dialog — before/after preview, Apply/Cancel", () => {
  const open = () => {
    fireEvent.click(screen.getByRole("button", { name: /Review & apply edits/ }));
    return screen.getByRole("dialog");
  };

  it("shows the exact text to be replaced and the replacement, Apply replaces in place", () => {
    mount();
    seedChat([{ type: "replace_editor", find: TARGET, text: "She hauled herself up the pier." }]);
    render(<ChatPanel />);
    const dlg = open();
    const before = within(dlg).getByTestId("chat-edit-before");
    const after = within(dlg).getByTestId("chat-edit-after");
    expect(before.textContent).toBe(TARGET);
    expect(after.textContent).toBe("She hauled herself up the pier.");
    // nothing unrelated in the preview
    expect(dlg.textContent).not.toContain(LEAD);
    expect(dlg.textContent).not.toContain(P2);
    // not applied until the explicit click
    expect(docText()).toContain(TARGET);
    fireEvent.click(within(dlg).getByRole("button", { name: "Apply selected" }));
    expect(docText()).not.toContain(TARGET);
    expect(docText()).toContain(`${LEAD} She hauled herself up the pier. ${TAIL}`);
  });

  it("Cancel leaves the manuscript untouched", () => {
    const ed = mount();
    const html = ed.getHTML();
    seedChat([{ type: "replace_editor", find: TARGET, text: "She hauled herself up the pier." }]);
    render(<ChatPanel />);
    const dlg = open();
    fireEvent.click(within(dlg).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(ed.getHTML()).toBe(html);
  });

  it("an unfindable target is shown as an error, can't be applied, and the doc is untouched", () => {
    const ed = mount();
    const html = ed.getHTML();
    seedChat([{ type: "replace_editor", find: "Not in the chapter.", text: "Whatever." }]);
    render(<ChatPanel />);
    const dlg = open();
    expect(within(dlg).getByRole("alert").textContent).toMatch(/not found|can.t find|changed/i);
    const apply = within(dlg).getByRole("button", { name: "Apply selected" }) as HTMLButtonElement;
    expect(apply.disabled).toBe(true);
    fireEvent.click(apply);
    expect(ed.getHTML()).toBe(html);
  });

  it("text edited between preview and Apply → refused with an error toast, doc keeps the user's edit", () => {
    const ed = mount();
    seedChat([{ type: "replace_editor", find: TARGET, text: "She hauled herself up the pier." }]);
    render(<ChatPanel />);
    const dlg = open();
    const r = find(ed, TARGET);
    ed.chain().insertContentAt(r.from + 5, "XX").run(); // user edits inside the target
    fireEvent.click(within(dlg).getByRole("button", { name: "Apply selected" }));
    expect(docText()).toContain("XX");
    expect(docText()).not.toContain("She hauled herself");
  });

  it("insert_editor still previews the full text it will insert at the caret", () => {
    mount();
    seedChat([{ type: "insert_editor", text: "The tide turned." }]);
    render(<ChatPanel />);
    const dlg = open();
    expect(within(dlg).getByTestId("chat-edit-after").textContent).toBe("The tide turned.");
    expect(dlg.textContent).toMatch(/at (the )?cursor/i);
  });
});
