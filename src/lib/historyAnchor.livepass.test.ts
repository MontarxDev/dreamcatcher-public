/** @vitest-environment happy-dom */
/**
 * Live-pass regression (6648a8a): the tester drag-selected chapter 1's
 * "Fog rolled in … still burned." but the drag ended inside the last word, so
 * the captured selection (and the card's Before) was "… still bur". The AI
 * rewrote it into a complete sentence ending "burned.", and Replace faithfully
 * swapped the stored range — leaving the uncaptured tail: "…burned.ned.".
 *
 * Fixes under test:
 * - selection capture snaps a boundary that falls inside a word out to the
 *   whole token (word + attached punctuation), so the stored range never
 *   splits a word;
 * - the long-selection window never ends mid-word;
 * - Replace / Preview refuse (split-word → "couldn't find" panel) when a
 *   stored range still splits a word (older cards), instead of corrupting.
 */
import { afterEach, describe, expect, it } from "vitest";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import {
  getExactEditorSelection,
  insertAfterRange,
  registerActiveEditor,
  replaceRangeInEditor,
  resolveHistoryAnchor,
  windowDocRange,
} from "@/lib/editorRegistry";

let editor: Editor | null = null;
afterEach(() => {
  registerActiveEditor(null);
  editor?.destroy();
  editor = null;
});

function mount(html: string) {
  editor = new Editor({ extensions: [StarterKit], content: html });
  registerActiveEditor(editor as never);
  return editor;
}

function rangeOf(ed: Editor, needle: string): { from: number; to: number } {
  let found: { from: number; to: number } | null = null;
  ed.state.doc.descendants((node, pos) => {
    if (found || !node.isText) return !found;
    const idx = (node.text ?? "").indexOf(needle);
    if (idx >= 0) found = { from: pos + idx, to: pos + idx + needle.length };
    return !found;
  });
  if (!found) throw new Error(`not found: ${needle}`);
  return found;
}

const SENTENCE =
  "Fog rolled in from the Salt Reach in thick grey sheets, swallowing the masts one by one until only the lantern at the end of the breakwater still burned.";
const CH1 = `<p>The harbor bell of Port Ashen rang twice before dawn, and Mara Voss was already on the pier with her satchel of charts. ${SENTENCE}</p><p>Captain Reyes found her there, coat buttoned to the throat.</p>`;
const REWRITE =
  "From the Salt Reach the fog came rolling in thick grey sheets. It swallowed the masts one by one until only the lantern at the end of the breakwater still burned.";

function firstParagraph(ed: Editor): string {
  return ed.state.doc.child(0).textContent;
}

describe("live-pass: Rewrite + Replace leftovers ('burned.ned.')", () => {
  it("a drag that ends inside the last word captures the whole word + its period", () => {
    const ed = mount(CH1);
    const full = rangeOf(ed, SENTENCE);
    // Drag stopped 4 characters short: "…still bur|ned."
    ed.commands.setTextSelection({ from: full.from, to: full.to - 4 });
    const sel = getExactEditorSelection()!;
    expect(sel.text).toBe(SENTENCE);
    expect(sel.from).toBe(full.from);
    expect(sel.to).toBe(full.to);
  });

  it("a drag that starts inside the first word snaps back to the word start", () => {
    const ed = mount(CH1);
    const full = rangeOf(ed, SENTENCE);
    ed.commands.setTextSelection({ from: full.from + 1, to: full.to });
    expect(getExactEditorSelection()!.text).toBe(SENTENCE);
  });

  it("word-boundary selections are unchanged (no punctuation grabbed)", () => {
    const ed = mount(CH1);
    const r = rangeOf(ed, "still burned");
    ed.commands.setTextSelection(r);
    expect(getExactEditorSelection()!.text).toBe("still burned");
  });

  it("end-to-end: capture → Replace → Related Words insert/replace leaves no fragments", () => {
    const ed = mount(CH1);
    const full = rangeOf(ed, SENTENCE);
    ed.commands.setTextSelection({ from: full.from, to: full.to - 4 });
    const sel = getExactEditorSelection()!;
    // Rewrite card stores the captured range + text; Replace resolves it.
    const a = resolveHistoryAnchor(sel.from, sel.to, sel.text, { wholeWords: true });
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    expect(replaceRangeInEditor(a.from, a.to, REWRITE)).toBe(true);
    expect(firstParagraph(ed)).toBe(
      `The harbor bell of Port Ashen rang twice before dawn, and Mara Voss was already on the pier with her satchel of charts. ${REWRITE}`,
    );
    // Related Words: Insert after on "grey" (card made on the rewritten text).
    const grey = rangeOf(ed, "grey");
    const g = resolveHistoryAnchor(grey.from, grey.to, "grey");
    expect(g.ok).toBe(true);
    if (!g.ok) return;
    insertAfterRange(g.from, g.to, "slate");
    // Related Words: Replace "charts" with "maps" (earlier in the paragraph).
    const charts = rangeOf(ed, "charts");
    const c = resolveHistoryAnchor(charts.from, charts.to, "charts");
    expect(c.ok).toBe(true);
    if (!c.ok) return;
    replaceRangeInEditor(c.from, c.to, "maps", { wholeWords: true });
    expect(firstParagraph(ed)).toBe(
      "The harbor bell of Port Ashen rang twice before dawn, and Mara Voss was already on the pier with her satchel of maps. From the Salt Reach the fog came rolling in thick grey slate sheets. It swallowed the masts one by one until only the lantern at the end of the breakwater still burned.",
    );
  });

  it("older card whose stored range splits a word: Replace resolution refuses (split-word)", () => {
    const ed = mount(CH1);
    const full = rangeOf(ed, SENTENCE);
    const stored = { from: full.from, to: full.to - 4 };
    const snippet = ed.state.doc.textBetween(stored.from, stored.to, "\n");
    expect(snippet.endsWith("still bur")).toBe(true);
    expect(
      resolveHistoryAnchor(stored.from, stored.to, snippet, { wholeWords: true }),
    ).toEqual({ ok: false, reason: "split-word" });
    // Insert after (additive) keeps resolving without the whole-word gate.
    expect(resolveHistoryAnchor(stored.from, stored.to, snippet).ok).toBe(true);
  });

  it("stored range starting mid-word is refused too", () => {
    const ed = mount(CH1);
    const r = rangeOf(ed, "og rolled in");
    expect(
      resolveHistoryAnchor(r.from, r.to, "og rolled in", { wholeWords: true }),
    ).toEqual({ ok: false, reason: "split-word" });
  });

  it("whole-word stored ranges (incl. trailing punctuation) still resolve for Replace", () => {
    const ed = mount(CH1);
    const full = rangeOf(ed, SENTENCE);
    expect(
      resolveHistoryAnchor(full.from, full.to, SENTENCE, { wholeWords: true }),
    ).toEqual({ ok: true, from: full.from, to: full.to, moved: false });
  });
});

describe("live-pass: long-selection window never ends mid-word", () => {
  it("window end lands after the last counted word, not inside it", () => {
    const ed = mount(CH1);
    const full = rangeOf(ed, SENTENCE);
    const w = windowDocRange(full.from, full.to, 29 - 1)!; // one word short
    expect(w.truncated).toBe(true);
    expect(w.text).toBe(SENTENCE.replace(/ burned\.$/, ""));
    expect(ed.state.doc.textBetween(w.to, w.to + 1)).toBe(" ");
  });
});
