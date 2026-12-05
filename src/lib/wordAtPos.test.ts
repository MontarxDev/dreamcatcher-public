import { describe, expect, it } from "vitest";
import { Schema } from "@tiptap/pm/model";
import { wordRangeAt } from "@/lib/wordAtPos";

const schema = new Schema({
  nodes: {
    doc: { content: "block+" },
    paragraph: { group: "block", content: "inline*", toDOM: () => ["p", 0] },
    text: { group: "inline" },
    image: { group: "inline", inline: true, atom: true, toDOM: () => ["img"] },
  },
});
const p = (...c: Parameters<typeof schema.node>[2][]) => schema.node("paragraph", null, c.flat() as never);
const t = (s: string) => schema.text(s);

describe("wordRangeAt", () => {
  const doc = schema.node("doc", null, [p(t("Tina Marlow dragged the bolt-box.")), p(t("Dell's crane"))]);
  const text = (r: { from: number; to: number } | null) => (r ? doc.textBetween(r.from, r.to) : null);

  it("selects the word under a position inside it", () => {
    expect(text(wordRangeAt(doc, 3))).toBe("Tina");
    expect(text(wordRangeAt(doc, 9))).toBe("Marlow");
  });

  it("works at the first and last character of a paragraph", () => {
    expect(text(wordRangeAt(doc, 1))).toBe("Tina");
    // right after "box" (before the full stop) still picks the word; a
    // hyphen splits words like a double-click does ("bolt" | "box")
    const end = 1 + "Tina Marlow dragged the bolt-box".length;
    expect(text(wordRangeAt(doc, end))).toBe("box");
    expect(text(wordRangeAt(doc, end - 5))).toBe("bolt");
  });

  it("keeps apostrophes inside a word", () => {
    const start = doc.child(0).nodeSize + 1;
    expect(text(wordRangeAt(doc, start + 2))).toBe("Dell's");
  });

  it("returns null on whitespace between words", () => {
    const docWs = schema.node("doc", null, [p(t("a  b"))]);
    expect(wordRangeAt(docWs, 3)).toBeNull();
  });

  it("maps offsets correctly after an inline atom", () => {
    const d = schema.node("doc", null, [p(schema.node("image"), t(" lake shore"))]);
    const r = wordRangeAt(d, 4);
    expect(r && d.textBetween(r.from, r.to)).toBe("lake");
  });
});
