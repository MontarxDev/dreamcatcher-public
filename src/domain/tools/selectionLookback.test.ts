/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it } from "vitest";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import {
  LOOKBACK_MAX_WORDS,
  buildSelectionContinuityBlock,
  lastWords,
  lookbackBeforeDocPos,
} from "@/domain/tools/selectionLookback";

let editor: Editor | null = null;
afterEach(() => {
  editor?.destroy();
  editor = null;
});

/** Real TipTap doc: 70 paragraphs + a list + a blockquote before the target. */
function makeDoc(targetPara = 62) {
  const paras: string[] = [];
  for (let i = 1; i <= 70; i++) {
    if (i === 20) paras.push("<ul><li><p>List item alpha.</p></li><li><p>List item beta.</p></li></ul>");
    if (i === 40) paras.push("<blockquote><p>Quoted line gamma.</p></blockquote>");
    paras.push(
      i === targetPara
        ? "<p>Before bit. Mara drew the blade slowly. After bit in same para.</p>"
        : `<p>Para ${i} words here.</p>`,
    );
  }
  editor = new Editor({ extensions: [StarterKit], content: paras.join("") });
  const doc = editor.state.doc;
  let from = -1;
  let to = -1;
  const needle = "Mara drew the blade slowly.";
  doc.descendants((node, pos) => {
    if (from >= 0 || !node.isText) return;
    const idx = node.text!.indexOf(needle);
    if (idx >= 0) {
      from = pos + idx;
      to = from + needle.length;
    }
  });
  return { doc, from, to, needle };
}

describe("lookbackBeforeDocPos (real ProseMirror doc)", () => {
  it("never contains the selected text or anything after it (60+ paragraphs)", () => {
    const { doc, from, to, needle } = makeDoc();
    expect(doc.textBetween(from, to)).toBe(needle);
    const look = lookbackBeforeDocPos(doc, from);
    expect(look).not.toContain("Mara");
    expect(look).not.toContain("blade");
    expect(look).not.toContain("After bit");
    expect(look).not.toContain("Para 63");
    expect(look.endsWith("Before bit.")).toBe(true);
    expect(look).toContain("Para 61 words here.");
  });

  it("caps at the word limit and keeps the nearest words", () => {
    const { doc, from } = makeDoc();
    const look = lookbackBeforeDocPos(doc, from, 20);
    expect(look.split(/\s+/).filter(Boolean)).toHaveLength(20);
    expect(look.endsWith("Before bit.")).toBe(true);
  });

  it("includes list and blockquote text when in range (position-correct)", () => {
    const { doc, from } = makeDoc(42);
    const look = lookbackBeforeDocPos(doc, from, LOOKBACK_MAX_WORDS);
    expect(look).toContain("Quoted line gamma.");
    expect(look).toContain("List item beta.");
    expect(look).not.toContain("Mara");
  });

  it("returns empty at the start of the doc and clamps bad positions", () => {
    const { doc } = makeDoc();
    expect(lookbackBeforeDocPos(doc, 0)).toBe("");
    expect(lookbackBeforeDocPos(doc, -5)).toBe("");
    expect(lookbackBeforeDocPos(doc, doc.content.size + 50).length).toBeGreaterThan(0);
  });
});

describe("lastWords / continuity block", () => {
  it("lastWords caps at LOOKBACK_MAX_WORDS", () => {
    const words = Array.from({ length: 400 }, (_, i) => `w${i}`).join(" ");
    const look = lastWords(words, LOOKBACK_MAX_WORDS);
    expect(look.split(/\s+/).filter(Boolean).length).toBe(LOOKBACK_MAX_WORDS);
    expect(look).toContain("w399");
    expect(look).not.toContain("w0 ");
  });

  it("buildSelectionContinuityBlock labels continuity-only and chapter", () => {
    const block = buildSelectionContinuityBlock({
      lookback: "Mara drew her blade.",
      chapterTitle: "The Gate",
    });
    expect(block).toMatch(/continuity/i);
    expect(block).toContain("Chapter: The Gate");
    expect(block).toContain("Mara drew her blade.");
  });
});

describe("lookbackBeforeDocPos — headings", () => {
  it("skips heading nodes (chapter titles are not prose context / name evidence)", () => {
    editor = new Editor({
      extensions: [StarterKit],
      content:
        "<h1>The Harbor Bell</h1><p>The harbor bell rang.</p><h2>Part Two</h2><p>Mara ran home.</p>",
    });
    const doc = editor.state.doc;
    const lb = lookbackBeforeDocPos(doc, doc.content.size - 1, 100);
    expect(lb).toBe("The harbor bell rang. Mara ran home.");
    expect(lb).not.toContain("Harbor Bell");
    expect(lb).not.toContain("Part Two");
  });
});
