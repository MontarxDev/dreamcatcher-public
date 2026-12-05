/** @vitest-environment happy-dom */
/**
 * Preview is a decoration, never document content: the original stays in the
 * document (hidden) and the rewrite is drawn purple by a widget. So nothing
 * that reads the document — saves, the crash journal, exports, AI context —
 * can ever see preview text, and Clear can't delete anything.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import type { HistoryCard } from "@/domain/history/types";
import {
  attachHistoryRangeTracking,
  liveCardRange,
  resetLiveCardRanges,
} from "@/domain/history/rangeTracker";
import {
  clearRewritePreview,
  isRewritePreviewActive,
  previewRewriteInEditor,
  registerActiveEditor,
  replaceRangeInEditor,
  resolveHistoryAnchor,
} from "@/lib/editorRegistry";
import { RewritePreviewExtension } from "@/lib/rewritePreview";
import { replaceContentExternally } from "@/lib/replaceContentExternally";
import { useHistoryStore } from "@/stores/historyStore";
import { useRewritePreviewStore } from "@/stores/rewritePreviewStore";

const LEAD = "The harbor bell rang twice before dawn.";
const TARGET = "Mara Voss climbed the pier with the clasp in her fist.";
const TAIL = "Nobody else was awake.";
const P2 = "Fog rolled in from the Salt Reach in thick grey sheets.";
const HTML = `<p>${LEAD} ${TARGET} ${TAIL}</p><p>${P2}</p>`;
const REWRITE = "The gulls had gone quiet.";

let editor: Editor | null = null;
let detach: (() => void) | null = null;

function mount(html = HTML, docId = "d1") {
  const el = document.createElement("div");
  document.body.appendChild(el);
  editor = new Editor({
    element: el,
    extensions: [StarterKit.configure({ undoRedo: { newGroupDelay: 0 } }), RewritePreviewExtension],
    content: html,
  });
  registerActiveEditor(editor as never, docId);
  detach = attachHistoryRangeTracking(editor, docId);
  return editor;
}

function find(ed: Editor, needle: string): { from: number; to: number } {
  let found: { from: number; to: number } | null = null;
  ed.state.doc.descendants((node, pos) => {
    if (found || !node.isText) return !found;
    const i = (node.text ?? "").indexOf(needle);
    if (i >= 0) found = { from: pos + i, to: pos + i + needle.length };
    return !found;
  });
  if (!found) throw new Error(`not found: ${needle}`);
  return found;
}

function card(id: string, range: { from: number; to: number }): HistoryCard {
  return {
    id,
    projectId: "p1",
    tool: "rewrite",
    label: "Rewrite",
    promptSummary: "",
    content: REWRITE,
    status: "complete",
    chiclets: [],
    removedChicletIds: [],
    createdAt: new Date().toISOString(),
    beforeSnippet: TARGET,
    sourceFrom: range.from,
    sourceTo: range.to,
    sourceDocumentId: "d1",
  };
}

function replaceTarget(id: string) {
  const c = useHistoryStore.getState().cards.find((x) => x.id === id)!;
  const r = liveCardRange(c);
  const a = resolveHistoryAnchor(r?.from, r?.to, c.beforeSnippet ?? "", { wholeWords: true });
  return a.ok && !a.moved ? { from: a.from, to: a.to } : null;
}

const widget = () => editor!.view.dom.querySelector(".dc-rewrite-preview");
const hidden = () => editor!.view.dom.querySelector(".dc-rewrite-preview-source");
const p0 = () => editor!.state.doc.child(0).textContent;

beforeEach(() => {
  resetLiveCardRanges();
  useRewritePreviewStore.setState({ ownerId: null, notice: null });
});
afterEach(() => {
  clearRewritePreview();
  detach?.();
  detach = null;
  registerActiveEditor(null);
  editor?.destroy();
  editor = null;
  useHistoryStore.setState({ cards: [], activeAbort: null });
  document.body.innerHTML = "";
});

describe("Preview is a decoration, never document content", () => {
  it("shows the rewrite purple in place of the original; the document is unchanged", () => {
    const ed = mount();
    const r = find(ed, TARGET);
    const html = ed.getHTML();
    const json = JSON.stringify(ed.getJSON());
    expect(previewRewriteInEditor(r.from, r.to, TARGET, REWRITE, "card-A")).toBe(true);
    expect(isRewritePreviewActive()).toBe(true);
    // Everything that persists / exports / feeds AI reads the document:
    expect(ed.getHTML()).toBe(html);
    expect(JSON.stringify(ed.getJSON())).toBe(json);
    expect(ed.getText()).not.toContain(REWRITE);
    // What the writer sees:
    expect(widget()?.textContent).toBe(REWRITE);
    expect(widget()?.getAttribute("contenteditable")).toBe("false");
    expect(hidden()?.textContent).toBe(TARGET);
    expect(useRewritePreviewStore.getState().ownerId).toBe("card-A");
  });

  it("showing / clearing a Preview is not a document change and not an undo step", () => {
    const ed = mount();
    const r = find(ed, TARGET);
    let docChanges = 0;
    ed.on("transaction", ({ transaction }) => {
      if (transaction.docChanged) docChanges += 1;
    });
    let updates = 0;
    ed.on("update", () => {
      updates += 1;
    });
    previewRewriteInEditor(r.from, r.to, TARGET, REWRITE, "card-A");
    expect(clearRewritePreview()).toBe("cleared");
    expect(docChanges).toBe(0);
    expect(updates).toBe(0);
    expect(ed.can().undo()).toBe(false);
    expect(widget()).toBeNull();
    expect(hidden()).toBeNull();
    expect(useRewritePreviewStore.getState().ownerId).toBeNull();
  });

  it("a selection over the original collapses to its end when the Preview shows (nothing invisible stays selected)", () => {
    const ed = mount();
    const r = find(ed, TARGET);
    ed.commands.setTextSelection({ from: r.from - 4, to: r.to - 3 });
    const html = ed.getHTML();
    previewRewriteInEditor(r.from, r.to, TARGET, REWRITE, "card-A");
    expect(ed.state.selection.empty).toBe(true);
    expect(ed.state.selection.from).toBe(r.to);
    expect(ed.getHTML()).toBe(html);
    expect(ed.can().undo()).toBe(false);
  });

  it("a selection elsewhere is left alone", () => {
    const ed = mount();
    const r = find(ed, TARGET);
    const g = find(ed, "grey");
    ed.commands.setTextSelection(g);
    previewRewriteInEditor(r.from, r.to, TARGET, REWRITE, "card-A");
    expect([ed.state.selection.from, ed.state.selection.to]).toEqual([g.from, g.to]);
  });

  it("a stale browser selection inside the unfocused editor is cleared (no highlight on the wrong text)", () => {
    const ed = mount();
    const r = find(ed, TARGET);
    const text = ed.view.dom.querySelector("p")!.firstChild!;
    const range = document.createRange();
    range.setStart(text, 5);
    range.setEnd(text, 60);
    document.getSelection()!.removeAllRanges();
    document.getSelection()!.addRange(range);
    (document.activeElement as HTMLElement | null)?.blur?.();
    previewRewriteInEditor(r.from, r.to, TARGET, REWRITE, "card-A");
    expect(document.getSelection()!.rangeCount).toBe(0);
  });

  it("multi-paragraph rewrites render as separate lines inside the widget", () => {
    const ed = mount();
    const r = find(ed, TARGET);
    previewRewriteInEditor(r.from, r.to, TARGET, "First part.\n\nSecond part.", "card-A");
    expect(widget()?.querySelectorAll("br").length).toBe(2);
    expect(widget()?.textContent).toBe("First part.Second part.");
  });

  it("a range across paragraphs hides whole middle paragraphs (no blank lines), keeps the widget's", () => {
    const ed = mount(`<p>${LEAD} ${TARGET}</p><p>${P2}</p><p>${TAIL} End.</p>`);
    const from = find(ed, TARGET).from;
    const to = find(ed, TAIL).to;
    const html = ed.getHTML();
    expect(previewRewriteInEditor(from, to, "", REWRITE, "card-A")).toBe(true);
    const blocks = ed.view.dom.querySelectorAll("p.dc-rewrite-preview-source-block");
    expect([...blocks].map((b) => b.textContent)).toEqual([P2]);
    expect(widget()?.closest("p")?.classList.contains("dc-rewrite-preview-source-block")).toBe(false);
    expect(ed.getHTML()).toBe(html);
    // Deleting the start of the hidden range closes it (never a partial Preview).
    ed.chain().setTextSelection({ from: from - 1, to: from + 1 }).deleteSelection().run();
    expect(isRewritePreviewActive()).toBe(false);
  });

  /** Text the writer sees in document order (skips the hidden original). */
  const visibleText = () => {
    const out: string[] = [];
    const walk = (n: Node) => {
      if (n instanceof HTMLElement) {
        if (n.classList.contains("dc-rewrite-preview-source") || n.classList.contains("dc-rewrite-preview-source-block")) return;
        if (n.tagName === "BR") out.push("\n");
      }
      if (n.nodeType === Node.TEXT_NODE) out.push(n.textContent ?? "");
      n.childNodes.forEach(walk);
    };
    editor!.view.dom.childNodes.forEach((b) => {
      const inline = b instanceof HTMLElement && b.classList.contains("dc-rewrite-preview-join") && !b.classList.contains("dc-rewrite-preview-join-end");
      walk(b);
      if (!inline && !(b instanceof HTMLElement && b.classList.contains("dc-rewrite-preview-source-block"))) out.push("|");
    });
    return out.join("").replace(/\|+$/, "");
  };

  it("across paragraphs: the last paragraph's rest continues on the rewrite's line, exactly as after Replace", () => {
    const ed = mount(`<p>${LEAD} ${TARGET}</p><p>${P2}</p><p>${TAIL} End.</p><p>After.</p>`);
    const from = find(ed, TARGET).from;
    const to = find(ed, TAIL).to;
    previewRewriteInEditor(from, to, "", REWRITE, "card-A");
    const [first, , last, after] = [...ed.view.dom.children] as HTMLElement[];
    expect(first!.className).toBe("dc-rewrite-preview-join");
    expect(last!.className).toBe("dc-rewrite-preview-join dc-rewrite-preview-join-end");
    expect(after!.className).toBe("");
    const shown = visibleText();
    expect(shown).toBe(`${LEAD} ${REWRITE} End.|After.`);
    clearRewritePreview();
    replaceRangeInEditor(from, to, REWRITE);
    expect(ed.getText({ blockSeparator: "|" })).toBe(shown);
  });

  it("a Preview ending at a paragraph's end hides that paragraph and joins nothing", () => {
    const ed = mount(`<p>${LEAD} ${TARGET}</p><p>${TAIL}</p><p>After.</p>`);
    previewRewriteInEditor(find(ed, TARGET).from, find(ed, TAIL).to, "", REWRITE, "card-A");
    expect(ed.view.dom.querySelector(".dc-rewrite-preview-join")).toBeNull();
    expect(visibleText()).toBe(`${LEAD} ${REWRITE}|After.`);
  });

  it("non-text blocks inside the range (a rule) are hidden too", () => {
    const ed = mount(`<p>${LEAD} ${TARGET}</p><hr><p>${TAIL} End.</p>`);
    previewRewriteInEditor(find(ed, TARGET).from, find(ed, TAIL).to, "", REWRITE, "card-A");
    expect(ed.view.dom.querySelector("hr")?.classList.contains("dc-rewrite-preview-source-block")).toBe(true);
    expect(visibleText()).toBe(`${LEAD} ${REWRITE} End.`);
  });

  it("paragraphs in different containers (quote) keep their own lines (no partial join)", () => {
    const ed = mount(`<p>${LEAD} ${TARGET}</p><blockquote><p>${TAIL} End.</p></blockquote>`);
    previewRewriteInEditor(find(ed, TARGET).from, find(ed, TAIL).to, "", REWRITE, "card-A");
    expect(ed.view.dom.querySelector(".dc-rewrite-preview-join")).toBeNull();
    expect(widget()?.textContent).toBe(REWRITE);
  });

  it("no Preview: Clear reports none", () => {
    mount();
    expect(clearRewritePreview()).toBe("none");
  });
});

describe("Preview follows edits (typing while previewing)", () => {
  it("typing above: the Preview moves with the text; Clear leaves the typing and the original", () => {
    const ed = mount();
    const r = find(ed, TARGET);
    previewRewriteInEditor(r.from, r.to, TARGET, REWRITE, "card-A");
    ed.commands.insertContentAt(1, "Dawn. ");
    expect(hidden()?.textContent).toBe(TARGET);
    expect(widget()?.textContent).toBe(REWRITE);
    expect(isRewritePreviewActive()).toBe(true);
    expect(clearRewritePreview()).toBe("cleared");
    expect(p0()).toBe(`Dawn. ${LEAD} ${TARGET} ${TAIL}`);
  });

  it("typing right before and right after the previewed text stays outside it", () => {
    const ed = mount();
    const r = find(ed, TARGET);
    previewRewriteInEditor(r.from, r.to, TARGET, REWRITE, "card-A");
    ed.commands.insertContentAt(r.to, " Then");
    ed.commands.insertContentAt(r.from, "Look. ");
    expect(isRewritePreviewActive()).toBe(true);
    expect(hidden()?.textContent).toBe(TARGET);
    clearRewritePreview();
    expect(p0()).toBe(`${LEAD} Look. ${TARGET} Then ${TAIL}`);
  });

  it("after typing above, the card and a same-range sibling Replace exactly (Apply)", () => {
    const ed = mount();
    const r = find(ed, TARGET);
    useHistoryStore.setState({ cards: [card("A", r), card("B", r)] });
    previewRewriteInEditor(r.from, r.to, TARGET, REWRITE, "A");
    ed.commands.insertContentAt(1, "Dawn. ");
    // Siblings stay valid while previewing (the document never changed there).
    expect(replaceTarget("B")).toEqual({ from: r.from + 6, to: r.to + 6 });
    clearRewritePreview();
    const a = replaceTarget("A")!;
    replaceRangeInEditor(a.from, a.to, REWRITE);
    expect(p0()).toBe(`Dawn. ${LEAD} ${REWRITE} ${TAIL}`);
  });

  it("Undo while previewing undoes the writer's own edit, never the Preview", () => {
    const ed = mount();
    const r = find(ed, TARGET);
    ed.commands.insertContentAt(1, "Dawn. ");
    const typed = find(ed, TARGET);
    previewRewriteInEditor(typed.from, typed.to, TARGET, REWRITE, "card-A");
    ed.commands.undo();
    expect(p0()).toBe(`${LEAD} ${TARGET} ${TAIL}`);
    expect(isRewritePreviewActive()).toBe(true);
    expect(hidden()?.textContent).toBe(TARGET);
    expect(find(ed, TARGET)).toEqual(r);
  });
});

describe("typing while previewing goes exactly where the caret is", () => {
  const typeViaBeforeInput = (data: string, inputType = "insertText") => {
    const ev = new InputEvent("beforeinput", { inputType, data, cancelable: true, bubbles: true });
    editor!.view.dom.dispatchEvent(ev);
    return ev;
  };

  it("inserts at the editor's caret (never where the browser's caret drifted next to the Preview)", () => {
    const ed = mount();
    const r = find(ed, TARGET);
    previewRewriteInEditor(r.from, r.to, TARGET, REWRITE, "card-A");
    const end = find(ed, TAIL).to;
    ed.commands.setTextSelection(end);
    const ev = typeViaBeforeInput(" X");
    expect(ev.defaultPrevented).toBe(true);
    expect(p0()).toBe(`${LEAD} ${TARGET} ${TAIL} X`);
    expect(isRewritePreviewActive()).toBe(true);
    expect(ed.state.selection.from).toBe(end + 2);
  });

  it("typing over a selection replaces it; right before the Preview stays outside it", () => {
    const ed = mount();
    const r = find(ed, TARGET);
    previewRewriteInEditor(r.from, r.to, TARGET, REWRITE, "card-A");
    const lead = find(ed, "harbor");
    ed.commands.setTextSelection(lead);
    typeViaBeforeInput("quiet");
    ed.commands.setTextSelection(find(ed, TARGET).from);
    typeViaBeforeInput("Look. ");
    expect(p0()).toBe(`${LEAD.replace("harbor", "quiet")} Look. ${TARGET} ${TAIL}`);
    expect(hidden()?.textContent).toBe(TARGET);
  });

  it("leaves other input (IME, autocorrect, deletes) and no-Preview typing to the browser", () => {
    const ed = mount();
    expect(typeViaBeforeInput("x").defaultPrevented).toBe(false);
    const r = find(ed, TARGET);
    previewRewriteInEditor(r.from, r.to, TARGET, REWRITE, "card-A");
    expect(typeViaBeforeInput("x", "insertReplacementText").defaultPrevented).toBe(false);
    expect(typeViaBeforeInput("", "deleteContentBackward").defaultPrevented).toBe(false);
    expect(p0()).toBe(`${LEAD} ${TARGET} ${TAIL}`);
  });
});

describe("Preview closes itself honestly (and says so)", () => {
  it("editing the hidden original closes it; the document keeps the edit", () => {
    const ed = mount();
    const r = find(ed, TARGET);
    previewRewriteInEditor(r.from, r.to, TARGET, REWRITE, "card-A");
    ed.commands.insertContentAt(find(ed, "pier").from, "old ");
    expect(isRewritePreviewActive()).toBe(false);
    expect(widget()).toBeNull();
    expect(p0()).toContain("the old pier");
    const s = useRewritePreviewStore.getState();
    expect(s.ownerId).toBeNull();
    expect(s.notice?.ownerId).toBe("card-A");
    expect(s.notice?.message).toMatch(/Preview closed/);
  });

  it("deleting across the original's edge closes it", () => {
    const ed = mount();
    const r = find(ed, TARGET);
    previewRewriteInEditor(r.from, r.to, TARGET, REWRITE, "card-A");
    ed.chain().setTextSelection({ from: r.from - 4, to: r.from + 4 }).deleteSelection().run();
    expect(isRewritePreviewActive()).toBe(false);
  });

  it("a whole-document reload closes it (nothing to clear)", () => {
    const ed = mount();
    const r = find(ed, TARGET);
    previewRewriteInEditor(r.from, r.to, TARGET, REWRITE, "card-A");
    replaceContentExternally(ed as never, "<p>Short.</p>");
    expect(isRewritePreviewActive()).toBe(false);
    expect(ed.getHTML()).toBe("<p>Short.</p>");
    expect(useRewritePreviewStore.getState().notice?.message).toMatch(/reloaded/);
  });

  it("closing the chapter's editor (switch, Home, quit) closes it and tells the card", () => {
    const ed = mount();
    const r = find(ed, TARGET);
    previewRewriteInEditor(r.from, r.to, TARGET, REWRITE, "card-A");
    ed.destroy();
    editor = null;
    const s = useRewritePreviewStore.getState();
    expect(s.ownerId).toBeNull();
    expect(s.notice?.ownerId).toBe("card-A");
    expect(s.notice?.message).toMatch(/original kept/);
  });

  it("a new Preview replaces the old one (no leftovers, no notice for the old card)", () => {
    const ed = mount();
    const r = find(ed, TARGET);
    previewRewriteInEditor(r.from, r.to, TARGET, REWRITE, "card-A");
    const g = find(ed, "grey");
    expect(previewRewriteInEditor(g.from, g.to, "grey", "slate", "card-B")).toBe(true);
    expect(ed.view.dom.querySelectorAll(".dc-rewrite-preview").length).toBe(1);
    expect(widget()?.textContent).toBe("slate");
    expect(hidden()?.textContent).toBe("grey");
    expect(useRewritePreviewStore.getState()).toMatchObject({ ownerId: "card-B", notice: null });
  });

  it("an editor without the Preview extension refuses (no silent document edit)", () => {
    const el = document.createElement("div");
    const bare = new Editor({ element: el, extensions: [StarterKit], content: HTML });
    registerActiveEditor(bare as never, "d9");
    const html = bare.getHTML();
    expect(previewRewriteInEditor(1, 5, "x", "y", "card-A")).toBe(false);
    expect(bare.getHTML()).toBe(html);
    bare.destroy();
  });
});
