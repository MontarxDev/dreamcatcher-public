/** @vitest-environment happy-dom */
/**
 * Live History card ranges: every card anchored in the open chapter follows
 * edits made by other cards (Insert before / after / Replace), ordinary typing
 * and Undo — exactly, through ProseMirror position mapping (never a search).
 * Editing the anchored text itself makes the card refuse honestly.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import type { HistoryCard } from "@/domain/history/types";
import {
  attachHistoryRangeTracking,
  liveCardRange,
  resetLiveCardRanges,
  setLiveCardRange,
} from "@/domain/history/rangeTracker";
import {
  clearRewritePreview,
  insertAfterRange,
  insertBeforeRange,
  previewRewriteInEditor,
  registerActiveEditor,
  replaceRangeInEditor,
  resolveHistoryAnchor,
} from "@/lib/editorRegistry";
import { replaceContentExternally } from "@/lib/replaceContentExternally";
import { RewritePreviewExtension } from "@/lib/rewritePreview";
import { useHistoryStore } from "@/stores/historyStore";

const LEAD = "The harbor bell rang twice before dawn.";
const TARGET = "Mara Voss climbed the pier with the clasp in her fist.";
const TAIL = "Nobody else was awake.";
const P2 = "Fog rolled in from the Salt Reach in thick grey sheets.";
const HTML = `<p>${LEAD} ${TARGET} ${TAIL}</p><p>${P2}</p>`;

let editor: Editor | null = null;
let detach: (() => void) | null = null;

function mount(html = HTML, docId = "d1") {
  // newGroupDelay 0: every edit is its own Undo step (like separate user actions).
  editor = new Editor({
    extensions: [StarterKit.configure({ undoRedo: { newGroupDelay: 0 } }), RewritePreviewExtension],
    content: html,
  });
  registerActiveEditor(editor as never, docId);
  detach = attachHistoryRangeTracking(editor, docId);
  return editor;
}

function find(ed: Editor, needle: string, nth = 0): { from: number; to: number } {
  let found: { from: number; to: number } | null = null;
  let seen = 0;
  ed.state.doc.descendants((node, pos) => {
    if (found || !node.isText) return !found;
    const t = node.text ?? "";
    let i = t.indexOf(needle);
    while (i >= 0) {
      if (seen === nth) {
        found = { from: pos + i, to: pos + i + needle.length };
        return false;
      }
      seen += 1;
      i = t.indexOf(needle, i + 1);
    }
    return true;
  });
  if (!found) throw new Error(`not found: ${needle}`);
  return found;
}

function card(id: string, snippet: string, range: { from: number; to: number }, patch: Partial<HistoryCard> = {}): HistoryCard {
  return {
    id,
    projectId: "p1",
    tool: "rewrite",
    label: "Rewrite",
    promptSummary: "",
    content: `${id} text`,
    status: "complete",
    chiclets: [],
    removedChicletIds: [],
    createdAt: new Date().toISOString(),
    beforeSnippet: snippet,
    sourceFrom: range.from,
    sourceTo: range.to,
    sourceDocumentId: "d1",
    ...patch,
  };
}

function addCards(...cards: HistoryCard[]) {
  useHistoryStore.setState({ cards, activeAbort: null });
}

const cardById = (id: string) => useHistoryStore.getState().cards.find((c) => c.id === id)!;

/** What Replace would do: the live range must still hold exactly the card's text (no move). */
function replaceTarget(id: string): { from: number; to: number } | null {
  const c = cardById(id);
  const r = liveCardRange(c);
  const a = resolveHistoryAnchor(r?.from, r?.to, c.beforeSnippet ?? "", { wholeWords: true });
  return a.ok && !a.moved ? { from: a.from, to: a.to } : null;
}

const text = (r: { from: number; to: number } | null) =>
  r ? editor!.state.doc.textBetween(r.from, r.to) : null;

beforeEach(() => resetLiveCardRanges());
afterEach(() => {
  detach?.();
  detach = null;
  registerActiveEditor(null);
  editor?.destroy();
  editor = null;
  useHistoryStore.setState({ cards: [], activeAbort: null });
});

describe("rangeTracker — sibling cards follow edits from other cards", () => {
  it("Insert before from card A: sibling B (same range) still targets the original text", () => {
    const ed = mount();
    const r = find(ed, TARGET);
    addCards(card("A", TARGET, r), card("B", TARGET, r));
    insertBeforeRange(r.from, r.to, "Salt wind bit.");
    expect(ed.getText()).toContain(`${LEAD} Salt wind bit. ${TARGET}`);
    expect(text(replaceTarget("B"))).toBe(TARGET);
    expect(replaceTarget("B")!.from).toBeGreaterThan(r.from);
  });

  it("Insert after from card A: sibling B is still valid", () => {
    const ed = mount();
    const r = find(ed, TARGET);
    addCards(card("A", TARGET, r), card("B", TARGET, r));
    insertAfterRange(r.from, r.to, "The gulls went quiet.");
    expect(replaceTarget("B")).toEqual(r);
  });

  it("then Replace from B swaps exactly the original text", () => {
    const ed = mount();
    const r = find(ed, TARGET);
    addCards(card("A", TARGET, r), card("B", TARGET, r));
    insertBeforeRange(r.from, r.to, "Salt wind bit.");
    const t = replaceTarget("B")!;
    replaceRangeInEditor(t.from, t.to, "A rope creaked.");
    expect(ed.state.doc.child(0).textContent).toBe(`${LEAD} Salt wind bit. A rope creaked. ${TAIL}`);
  });

  it("Replace of an earlier sentence (different length) shifts a later card exactly", () => {
    const ed = mount();
    const lead = find(ed, LEAD);
    const grey = find(ed, "grey");
    addCards(card("L", LEAD, lead), card("G", "grey", grey, { tool: "describe", presetId: "related-words" }));
    replaceRangeInEditor(lead.from, lead.to, "Dawn.");
    expect(text(replaceTarget("G"))).toBe("grey");
  });

  it("ordinary typing above shifts the card; typing below leaves it alone", () => {
    const ed = mount();
    const r = find(ed, TARGET);
    addCards(card("B", TARGET, r));
    ed.commands.insertContentAt(1, "Chapter one. ");
    expect(text(replaceTarget("B"))).toBe(TARGET);
    ed.commands.insertContentAt(ed.state.doc.content.size - 1, " More fog.");
    expect(text(replaceTarget("B"))).toBe(TARGET);
  });

  it("typing right at the start or end of the anchored text stays outside it", () => {
    const ed = mount();
    const r = find(ed, TARGET);
    addCards(card("B", TARGET, r));
    ed.commands.insertContentAt(r.from, "Then ");
    const now = find(ed, TARGET);
    ed.commands.insertContentAt(now.to, " Quickly.");
    expect(text(replaceTarget("B"))).toBe(TARGET);
  });

  it("pending cards (still generating) are tracked too", () => {
    const ed = mount();
    const r = find(ed, TARGET);
    addCards(card("B", TARGET, r, { status: "pending", content: "" }));
    ed.commands.insertContentAt(1, "Chapter one. ");
    expect(text(replaceTarget("B"))).toBe(TARGET);
  });
});

describe("rangeTracker — honest invalidation", () => {
  it("typing inside B's text makes B refuse; removing the typing makes it work again", () => {
    const ed = mount();
    const r = find(ed, TARGET);
    addCards(card("B", TARGET, r));
    const pier = find(ed, "pier");
    ed.commands.insertContentAt(pier.from, "old ");
    expect(replaceTarget("B")).toBeNull();
    ed.commands.undo();
    expect(text(replaceTarget("B"))).toBe(TARGET);
  });

  it("sibling A Replaces the shared text: B refuses; Undo → B works again", () => {
    const ed = mount();
    const r = find(ed, TARGET);
    addCards(card("A", TARGET, r), card("B", TARGET, r));
    replaceRangeInEditor(r.from, r.to, "A rope creaked.");
    expect(replaceTarget("B")).toBeNull();
    expect(replaceTarget("A")).toBeNull();
    ed.commands.undo();
    expect(replaceTarget("B")).toEqual(r);
    expect(replaceTarget("A")).toEqual(r);
  });

  it("deleting the anchored text: refuses; Undo → works again", () => {
    const ed = mount();
    const r = find(ed, TARGET);
    addCards(card("B", TARGET, r));
    ed.chain().setTextSelection({ from: r.from, to: r.to + 1 }).deleteSelection().run();
    expect(replaceTarget("B")).toBeNull();
    ed.commands.undo();
    expect(replaceTarget("B")).toEqual(r);
  });

  it("a Related Words card inside a sentence another card rewrote: refuses; Undo → works", () => {
    const ed = mount();
    const sentence = find(ed, P2);
    const grey = find(ed, "grey");
    addCards(card("S", P2, sentence), card("G", "grey", grey, { tool: "describe", presetId: "related-words" }));
    replaceRangeInEditor(sentence.from, sentence.to, "Fog came in grey waves.");
    expect(replaceTarget("G")).toBeNull();
    ed.commands.undo();
    expect(replaceTarget("G")).toEqual(grey);
  });

  it("a frozen card follows later edits elsewhere and thaws exactly where its text comes back", () => {
    const ed = mount();
    const r = find(ed, TARGET);
    addCards(card("A", TARGET, r), card("B", TARGET, r));
    replaceRangeInEditor(r.from, r.to, "A rope creaked.");
    expect(replaceTarget("B")).toBeNull();
    // An edit above that stays (not undone), then the original text returns
    // at the replaced spot (what Clear preview does).
    ed.chain().setMeta("addToHistory", false).insertContentAt(1, "Dawn. ").run();
    const rope = find(ed, "A rope creaked.");
    ed.chain().setMeta("addToHistory", false).insertContentAt(rope, TARGET).run();
    expect(ed.state.doc.child(0).textContent).toBe(`Dawn. ${LEAD} ${TARGET} ${TAIL}`);
    expect(text(replaceTarget("B"))).toBe(TARGET);
    expect(replaceTarget("B")!.from).toBe(r.from + 6);
    expect(replaceTarget("A")).toEqual(replaceTarget("B"));
  });

  it("never relocates to another occurrence once the anchored one is gone", () => {
    const ed = mount("<p>The grey cat saw a grey dog.</p>");
    const second = find(ed, "grey", 1);
    addCards(card("G", "grey", second, { tool: "describe", presetId: "related-words" }));
    ed.chain().setTextSelection({ from: second.from, to: second.to + 1 }).deleteSelection().run();
    expect(ed.getText()).toBe("The grey cat saw a dog.");
    expect(replaceTarget("G")).toBeNull();
  });
});

describe("rangeTracker — undo and bookkeeping", () => {
  it("own Insert before, then Undo: Replace targets the original text (PR #52 behaviour)", () => {
    const ed = mount();
    const r = find(ed, TARGET);
    addCards(card("A", TARGET, r));
    const shifted = insertBeforeRange(r.from, r.to, "Salt wind bit.")!;
    setLiveCardRange(cardById("A"), shifted);
    expect(replaceTarget("A")).toEqual(shifted);
    ed.commands.undo();
    expect(ed.state.doc.child(0).textContent).toBe(`${LEAD} ${TARGET} ${TAIL}`);
    expect(replaceTarget("A")).toEqual(r);
    ed.commands.redo();
    expect(replaceTarget("A")).toEqual(shifted);
  });

  it("Preview from A (a decoration: the doc keeps the original) then Clear: A, a same-range sibling and a later card all still Replace", () => {
    const ed = mount();
    const r = find(ed, TARGET);
    const g = find(ed, "grey");
    addCards(card("A", TARGET, r), card("B", TARGET, r), card("W", "grey", g));
    const before = ed.getHTML();
    expect(previewRewriteInEditor(r.from, r.to, TARGET, "The gulls had gone quiet.")).toBe(true);
    // While previewing, the document still holds the original everywhere.
    expect(ed.getHTML()).toBe(before);
    expect(replaceTarget("B")).toEqual(r);
    expect(text(replaceTarget("W"))).toBe("grey");
    clearRewritePreview();
    expect(ed.getHTML()).toBe(before);
    expect(replaceTarget("A")).toEqual(r);
    expect(replaceTarget("B")).toEqual(r);
    expect(replaceTarget("W")).toEqual(g);
  });

  it("external whole-document reloads are not mapped (ranges keep their values)", () => {
    const ed = mount();
    const r = find(ed, TARGET);
    addCards(card("B", TARGET, r));
    replaceContentExternally(ed as never, HTML);
    expect(liveCardRange(cardById("B"))).toEqual(r);
    expect(replaceTarget("B")).toEqual(r);
  });

  it("cards from another chapter are not touched", () => {
    const ed = mount();
    const r = find(ed, TARGET);
    addCards(card("B", TARGET, r, { sourceDocumentId: "d2" }));
    ed.commands.insertContentAt(1, "Chapter one. ");
    expect(liveCardRange(cardById("B"))).toEqual(r);
  });

  it("selection-only transactions change nothing; cards without a range are ignored", () => {
    const ed = mount();
    const r = find(ed, TARGET);
    addCards(card("B", TARGET, r), card("N", TARGET, { from: 0, to: 0 }, { sourceFrom: undefined, sourceTo: undefined }));
    ed.commands.setTextSelection(3);
    expect(liveCardRange(cardById("B"))).toEqual(r);
    expect(liveCardRange(cardById("N"))).toBeNull();
  });

  it("falls back to the stored range for a card the tracker hasn't seen", () => {
    expect(liveCardRange(card("X", "x", { from: 4, to: 9 }))).toEqual({ from: 4, to: 9 });
  });

  it("a live range only applies while the card's stored range is the one it started from", () => {
    const ed = mount();
    const r = find(ed, TARGET);
    addCards(card("B", TARGET, r));
    ed.commands.insertContentAt(1, "Chapter one. ");
    expect(liveCardRange(cardById("B"))).toEqual({ from: r.from + 13, to: r.to + 13 });
    // Same id, new stored range (card re-anchored / id reused): the old
    // tracked position must not leak onto it.
    addCards(card("B", TARGET, { from: 2, to: 9 }));
    expect(liveCardRange(cardById("B"))).toEqual({ from: 2, to: 9 });
    setLiveCardRange(card("C", TARGET, { from: 1, to: 4 }), { from: 30, to: 33 });
    expect(liveCardRange(card("C", TARGET, { from: 1, to: 4 }))).toEqual({ from: 30, to: 33 });
    expect(liveCardRange(card("C", TARGET, { from: 5, to: 8 }))).toEqual({ from: 5, to: 8 });
  });

  it("older card without a document id, anchored exactly in the open chapter: tracked", () => {
    const ed = mount();
    const r = find(ed, TARGET);
    addCards(card("L", TARGET, r, { sourceDocumentId: undefined }));
    ed.commands.insertContentAt(1, "Dawn. ");
    expect(liveCardRange(cardById("L"))).toEqual({ from: r.from + 6, to: r.to + 6 });
    expect(text(replaceTarget("L"))).toBe(TARGET);
  });

  it("older card whose stored range doesn't hold its text here: not tracked (no guessing)", () => {
    const ed = mount();
    const r = find(ed, TARGET);
    addCards(card("L", "Some other chapter's words.", r, { sourceDocumentId: undefined }));
    ed.commands.insertContentAt(1, "Dawn. ");
    expect(liveCardRange(cardById("L"))).toEqual(r);
  });

  it("an adopted older card falls back to its stored range while another chapter is open", () => {
    const ed = mount();
    const r = find(ed, TARGET);
    addCards(card("L", TARGET, r, { sourceDocumentId: undefined }));
    ed.commands.insertContentAt(1, "Dawn. ");
    registerActiveEditor(ed as never, "d2");
    expect(liveCardRange(cardById("L"))).toEqual(r);
    registerActiveEditor(ed as never, "d1");
    expect(liveCardRange(cardById("L"))).toEqual({ from: r.from + 6, to: r.to + 6 });
  });

  it("detach stops tracking", () => {
    const ed = mount();
    const r = find(ed, TARGET);
    addCards(card("B", TARGET, r));
    detach!();
    detach = null;
    ed.commands.insertContentAt(1, "Chapter one. ");
    expect(liveCardRange(cardById("B"))).toEqual(r);
  });

  it("removed cards are forgotten", () => {
    const ed = mount();
    const r = find(ed, TARGET);
    addCards(card("B", TARGET, r));
    ed.commands.insertContentAt(1, "Chapter one. ");
    useHistoryStore.setState({ cards: [] });
    ed.commands.insertContentAt(1, "x");
    // Re-added with its stored (generation-time) range: nothing stale survived.
    addCards(card("B", TARGET, r));
    expect(liveCardRange(cardById("B"))).toEqual(r);
  });
});
