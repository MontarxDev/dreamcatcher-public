/** @vitest-environment happy-dom */
import { describe, expect, it } from "vitest";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { findRepetitions, parseWatchList, repetitionTitle } from "./repetition";
import { repetitionDecorations } from "@/components/editor/RepetitionExtension";

describe("repetition checker", () => {
  it("flags a word echoed nearby, not stop words or names", () => {
    const t = "The glass shattered. Mara picked up the glass and the glass cut her. Mara laughed.";
    const hits = findRepetitions(t);
    expect(hits.filter((h) => h.word === "glass").length).toBe(3);
    expect(hits.some((h) => h.word === "mara")).toBe(false);
    expect(hits.some((h) => h.word === "the")).toBe(false);
  });

  it("does not flag the same word far apart", () => {
    const filler = Array.from({ length: 200 }, (_, i) => `w${i}x`).join(" ");
    expect(findRepetitions(`quietly ${filler} quietly`).some((h) => h.word === "quietly")).toBe(false);
  });

  it("flags 3-word phrases used 3+ times and watch-list words", () => {
    const t = "Her heart skipped a beat. Later her heart skipped again. Then her heart skipped once more. Suddenly it rained.";
    const hits = findRepetitions(t, { watch: parseWatchList("suddenly, ") });
    expect(hits.some((h) => h.reason === "phrase" && h.word === "her heart skipped")).toBe(true);
    const w = hits.find((h) => h.reason === "watch")!;
    expect(t.slice(w.from, w.to)).toBe("Suddenly");
    expect(repetitionTitle(w)).toMatch(/watch list/);
    expect(hits.map(repetitionTitle).join(" ")).not.toMatch(/\bAI\b|detect/i);
  });

  it("maps hits to editor positions across paragraphs", () => {
    const ed = new Editor({ extensions: [StarterKit], content: "<p>One lantern here.</p><p>The lantern again.</p>" });
    const set = repetitionDecorations(ed.state.doc, [], []);
    const found = set.find().map((d) => ed.state.doc.textBetween(d.from, d.to));
    expect(found).toEqual(["lantern", "lantern"]);
    ed.destroy();
  });
});
