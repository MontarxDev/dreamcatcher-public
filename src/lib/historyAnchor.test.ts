/** @vitest-environment happy-dom */
/**
 * Live-test regression (7236200): Related Words "Insert after" on a partial
 * selection ("rey" of "grey", drag included the trailing space) produced
 * "grey  wary captain, … watch-keepersheets" — double space before, word glued
 * after. History anchors must trim whitespace, never split a word, and add
 * exactly one separating space.
 */
import { afterEach, describe, expect, it } from "vitest";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import {
  getExactEditorSelection,
  insertAfterRange,
  insertBeforeRange,
  registerActiveEditor,
  replaceRangeInEditor,
  resolveHistoryAnchor,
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

/** PM range of the `nth` occurrence of `needle` inside the first paragraph text. */
function rangeOf(ed: Editor, needle: string, nth = 0): { from: number; to: number } {
  let found: { from: number; to: number } | null = null;
  let seen = 0;
  ed.state.doc.descendants((node, pos) => {
    if (found || !node.isText) return !found;
    const t = node.text ?? "";
    let idx = t.indexOf(needle);
    while (idx >= 0) {
      if (seen === nth) {
        found = { from: pos + idx, to: pos + idx + needle.length };
        return false;
      }
      seen += 1;
      idx = t.indexOf(needle, idx + 1);
    }
    return true;
  });
  if (!found) throw new Error(`not found: ${needle}`);
  return found;
}

const PARA =
  "<h1>The Harbor Bell</h1><p>Fog rolled in from the Salt Reach in thick grey sheets, swallowing the masts.</p><p>Captain Reyes found her there.</p>";

describe("selection capture", () => {
  it("trims whitespace off the stored range, not just the text", () => {
    const ed = mount(PARA);
    const r = rangeOf(ed, "rey ");
    ed.commands.setTextSelection(r);
    const sel = getExactEditorSelection()!;
    // Trailing space trimmed; the mid-word start ("g|rey") snaps to the whole
    // word (live-pass 6648a8a) so a stored range never splits a word.
    expect(sel.text).toBe("grey");
    expect(sel.to - sel.from).toBe(4);
    expect(ed.state.doc.textBetween(sel.from, sel.to)).toBe("grey");
  });
});

describe("insertAfterRange", () => {
  it("partial-word selection inserts after the whole word with one space each side", () => {
    const ed = mount(PARA);
    const r = rangeOf(ed, "rey");
    expect(insertAfterRange(r.from, r.to, "wary captain")).toBe(true);
    expect(ed.getText()).toContain("in thick grey wary captain sheets, swallowing");
  });

  it("selection ending mid-word never splits the word", () => {
    const ed = mount(PARA);
    const r = rangeOf(ed, "gre");
    insertAfterRange(r.from, r.to, "wary captain");
    expect(ed.getText()).toContain("in thick grey wary captain sheets, swallowing");
  });

  it("legacy untrimmed range ('rey ') never glues the next word", () => {
    const ed = mount(PARA);
    const r = rangeOf(ed, "rey ");
    const anchor = resolveHistoryAnchor(r.from, r.to, "rey");
    expect(anchor.ok).toBe(true);
    if (!anchor.ok) return;
    insertAfterRange(anchor.from, anchor.to, "salt-veined mariner");
    expect(ed.getText()).toContain("thick grey salt-veined mariner sheets,");
    expect(ed.getText()).not.toContain("  ");
  });

  it("before punctuation: no space between the insert and the punctuation", () => {
    const ed = mount("<p>Mara said.</p>");
    const r = rangeOf(ed, "said");
    insertAfterRange(r.from, r.to, "softly");
    expect(ed.getText()).toBe("Mara said softly.");
  });

  it("mid-sentence whole word", () => {
    const ed = mount("<p>Mara said nothing.</p>");
    const r = rangeOf(ed, "Mara");
    insertAfterRange(r.from, r.to, "Voss");
    expect(ed.getText()).toBe("Mara Voss said nothing.");
  });

  it("before a closing straight quote: no stray space", () => {
    const ed = mount('<p>She said, "Fog rolled in." Then left.</p>');
    const r = rangeOf(ed, "Fog rolled in.");
    insertAfterRange(r.from, r.to, "Look.");
    expect(ed.getText()).toBe('She said, "Fog rolled in. Look." Then left.');
  });

  it("before an opening straight quote: one space", () => {
    const ed = mount('<p>Mara said"Go."</p>');
    const r = rangeOf(ed, "said");
    insertAfterRange(r.from, r.to, "softly,");
    expect(ed.getText()).toBe('Mara said softly, "Go."');
  });

  it("does not double an existing leading space in the inserted text", () => {
    const ed = mount("<p>One two.</p>");
    const r = rangeOf(ed, "One");
    insertAfterRange(r.from, r.to, " and a half");
    expect(ed.getText()).toBe("One and a half two.");
  });
});

describe("insertBeforeRange", () => {
  it("mid-sentence whole word: one space each side, original text kept", () => {
    const ed = mount("<p>Mara said nothing.</p>");
    const r = rangeOf(ed, "said");
    expect(insertBeforeRange(r.from, r.to, "quietly")).not.toBeNull();
    expect(ed.getText()).toBe("Mara quietly said nothing.");
  });

  it("returns where the original text sits after the insert", () => {
    const ed = mount("<p>Mara said nothing.</p>");
    const r = rangeOf(ed, "said nothing");
    const moved = insertBeforeRange(r.from, r.to, "quietly")!;
    expect(ed.state.doc.textBetween(moved.from, moved.to)).toBe("said nothing");
    expect(moved.to - moved.from).toBe(r.to - r.from);
  });

  it("paragraph start: no leading space, one trailing space", () => {
    const ed = mount(PARA);
    const r = rangeOf(ed, "Captain Reyes");
    insertBeforeRange(r.from, r.to, "At dawn,");
    expect(ed.getText()).toContain("At dawn, Captain Reyes found her there.");
    expect(ed.getText()).not.toContain("  ");
  });

  it("partial-word selection lands before the whole word, never inside it", () => {
    const ed = mount(PARA);
    const r = rangeOf(ed, "rey");
    insertBeforeRange(r.from, r.to, "wary captain");
    expect(ed.getText()).toContain("in thick wary captain grey sheets, swallowing");
  });

  it("legacy untrimmed range (' grey') never glues onto the previous word", () => {
    const ed = mount(PARA);
    const r = rangeOf(ed, " grey");
    const anchor = resolveHistoryAnchor(r.from, r.to, "grey");
    expect(anchor.ok).toBe(true);
    if (!anchor.ok) return;
    insertBeforeRange(anchor.from, anchor.to, "salt-veined");
    expect(ed.getText()).toContain("in thick salt-veined grey sheets,");
    expect(ed.getText()).not.toContain("  ");
  });

  it("after an opening quote: no space between the quote and the insert", () => {
    const ed = mount("<p>She said, “Fog rolled in.”</p>");
    const r = rangeOf(ed, "Fog rolled in.");
    insertBeforeRange(r.from, r.to, "Look,");
    expect(ed.getText()).toBe("She said, “Look, Fog rolled in.”");
  });

  it("does not double spaces already on the inserted text", () => {
    const ed = mount("<p>One two.</p>");
    const r = rangeOf(ed, "two");
    insertBeforeRange(r.from, r.to, "  and a half ");
    expect(ed.getText()).toBe("One and a half two.");
  });

  it("multi-line payload keeps line breaks as hard breaks (same as Insert after)", () => {
    const ed = mount("<p>Mara said nothing.</p>");
    const r = rangeOf(ed, "said");
    insertBeforeRange(r.from, r.to, "first line\nsecond line");
    let breaks = 0;
    ed.state.doc.descendants((n) => {
      if (n.type.name === "hardBreak") breaks += 1;
    });
    expect(breaks).toBe(1);
    expect(ed.state.doc.childCount).toBe(1);
    expect(ed.getText()).toContain("Mara first line");
    expect(ed.getText()).toContain("second line said nothing.");
  });

  it("is one undo step", () => {
    const ed = mount("<p>Mara said nothing.</p>");
    const before = ed.getHTML();
    const r = rangeOf(ed, "said");
    insertBeforeRange(r.from, r.to, "quietly");
    expect(ed.getText()).toBe("Mara quietly said nothing.");
    ed.commands.undo();
    expect(ed.getHTML()).toBe(before);
  });

  it("refuses out-of-bounds ranges and empty text without touching the doc", () => {
    const ed = mount("<p>Mara said nothing.</p>");
    const before = ed.getHTML();
    expect(insertBeforeRange(500, 510, "quietly")).toBeNull();
    expect(insertBeforeRange(-4, 3, "quietly")).toBeNull();
    const r = rangeOf(ed, "said");
    expect(insertBeforeRange(r.from, r.to, "   ")).toBeNull();
    expect(ed.getHTML()).toBe(before);
  });

  it("no editor: refuses", () => {
    expect(insertBeforeRange(1, 4, "quietly")).toBeNull();
  });

  it("legacy mid-word range: the returned range still holds exactly the original text", () => {
    const ed = mount(PARA);
    const r = rangeOf(ed, "rey");
    const moved = insertBeforeRange(r.from, r.to, "wary")!;
    expect(ed.getText()).toContain("in thick wary grey sheets,");
    expect(ed.state.doc.textBetween(moved.from, moved.to)).toBe("rey");
  });

  it("after an opening straight quote: no stray space", () => {
    const ed = mount('<p>She said, "Fog rolled in."</p>');
    const r = rangeOf(ed, "Fog rolled in.");
    insertBeforeRange(r.from, r.to, "Look,");
    expect(ed.getText()).toBe('She said, "Look, Fog rolled in."');
  });

  it("after a closing straight quote: one space", () => {
    const ed = mount('<p>"Go." Mara left.</p>');
    const r = rangeOf(ed, "Mara");
    insertBeforeRange(r.from, r.to, "Then");
    expect(ed.getText()).toBe('"Go." Then Mara left.');
    const ed2 = mount('<p>"Go."Mara left.</p>');
    const r2 = rangeOf(ed2, "Mara");
    insertBeforeRange(r2.from, r2.to, "Then");
    expect(ed2.getText()).toBe('"Go." Then Mara left.');
  });
});

describe("resolveHistoryAnchor", () => {
  it("stored range still matches → same range, not moved", () => {
    const ed = mount(PARA);
    const r = rangeOf(ed, "Reyes");
    const a = resolveHistoryAnchor(r.from, r.to, "Reyes");
    expect(a).toEqual({ ok: true, from: r.from, to: r.to, moved: false });
  });

  it("text moved (edit above) → exact match nearest the original position", () => {
    const ed = mount("<p>Reyes spoke first.</p><p>Later Reyes left the pier.</p>");
    const second = rangeOf(ed, "Reyes", 1);
    ed.commands.insertContentAt(1, "Oh. ");
    const a = resolveHistoryAnchor(second.from, second.to, "Reyes");
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    expect(a.moved).toBe(true);
    expect(a.from).toBe(second.from + 4);
    expect(ed.state.doc.textBetween(a.from, a.to)).toBe("Reyes");
  });

  it("with several matches, the one nearest the original position wins", () => {
    const ed = mount("<p>The grey dawn came.</p><p>Much later the grey gulls cried.</p>");
    const second = rangeOf(ed, "rey", 1);
    ed.commands.insertContentAt(1, "X ");
    const a = resolveHistoryAnchor(second.from, second.to, "rey");
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    expect(a.from).toBe(second.from + 2);
  });

  it("original text gone → fails with 'missing' (caller offers Copy / Insert at cursor)", () => {
    const ed = mount("<p>Captain Reyes found her.</p>");
    const r = rangeOf(ed, "Reyes");
    ed.commands.setTextSelection(r);
    ed.commands.insertContent("Vance");
    expect(resolveHistoryAnchor(r.from, r.to, "Reyes")).toEqual({
      ok: false,
      reason: "missing",
    });
  });

  it("several matches and no stored position → ambiguous", () => {
    mount("<p>blade one</p><p>blade two</p>");
    expect(resolveHistoryAnchor(undefined, undefined, "blade")).toEqual({
      ok: false,
      reason: "ambiguous",
    });
  });
});

describe("replaceRangeInEditor wholeWords", () => {
  it("Related Words replace on a partial selection swaps the whole word", () => {
    const ed = mount(PARA);
    const r = rangeOf(ed, "rey");
    replaceRangeInEditor(r.from, r.to, "slate", { wholeWords: true });
    expect(ed.getText()).toContain("in thick slate sheets,");
  });

  it("default replace keeps the exact range (rewrite semantics)", () => {
    const ed = mount("<p>Mara said nothing.</p>");
    const r = rangeOf(ed, "said nothing");
    replaceRangeInEditor(r.from, r.to, "whispered");
    expect(ed.getText()).toBe("Mara whispered.");
  });
});
