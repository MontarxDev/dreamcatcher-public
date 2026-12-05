/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it } from "vitest";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import type { Transaction } from "@tiptap/pm/state";
import { emptyStoryBibleData, newEmptyCharacter, type StoryBibleData } from "@/domain/bible/types";
import {
  BIBLE_HIGHLIGHT_LIMITS,
  BibleHighlightExtension,
  changedBlockRanges,
  planHighlightSlice,
} from "@/components/editor/BibleHighlightExtension";

function maraBible(): StoryBibleData {
  const data = emptyStoryBibleData();
  data.characters = [newEmptyCharacter({ name: "Mara" })];
  return data;
}

function paragraphs(count: number, sentence = "Mara walks the harbor."): string {
  return Array.from({ length: count }, (_, i) => `<p>Para ${i} ${sentence}</p>`).join("");
}

function mount(html: string, bible: StoryBibleData = maraBible()) {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const editor = new Editor({
    element: el,
    extensions: [
      StarterKit,
      BibleHighlightExtension.configure({
        enabled: true,
        getBible: () => bible,
      }),
    ],
    content: html,
  });
  return editor;
}

type FrameStub = {
  frames: FrameRequestCallback[];
  idles: Array<(deadline: IdleDeadline) => void>;
  pump: () => void;
  restore: () => void;
};

function stubFrames(): FrameStub {
  const frames: FrameRequestCallback[] = [];
  const idles: Array<(deadline: IdleDeadline) => void> = [];
  const prev = {
    raf: window.requestAnimationFrame,
    caf: window.cancelAnimationFrame,
    ric: window.requestIdleCallback,
    cic: window.cancelIdleCallback,
  };
  window.requestAnimationFrame = (cb) => {
    frames.push(cb);
    return frames.length;
  };
  window.cancelAnimationFrame = () => {};
  window.requestIdleCallback = (cb) => {
    idles.push(cb as (deadline: IdleDeadline) => void);
    return idles.length;
  };
  window.cancelIdleCallback = () => {};
  return {
    frames,
    idles,
    pump() {
      const queued = frames.splice(0);
      for (const cb of queued) cb(0);
      const idleFns = idles.splice(0);
      const deadline = { didTimeout: false, timeRemaining: () => 20 } as IdleDeadline;
      for (const cb of idleFns) cb(deadline);
    },
    restore() {
      window.requestAnimationFrame = prev.raf;
      window.cancelAnimationFrame = prev.caf;
      window.requestIdleCallback = prev.ric;
      window.cancelIdleCallback = prev.cic;
    },
  };
}

let editor: Editor | null = null;

afterEach(() => {
  editor?.destroy();
  editor = null;
  document.body.innerHTML = "";
});

describe("Story Bible highlight slices", () => {
  it("rebuilds a bounded slice, not a 100-match paragraph", () => {
    editor = mount(`<p>${Array.from({ length: 100 }, () => "Mara").join(" ")}</p>`);
    const doc = editor.state.doc;
    const first = planHighlightSlice(doc, 0, maraBible());
    expect(first.decorations.length).toBe(BIBLE_HIGHLIGHT_LIMITS.maxDecos);
    expect(first.reachedUntil).toBe(false);
    expect(first.to).toBeGreaterThan(first.from);

    let pos = 0;
    let total = 0;
    for (let i = 0; i < 10 && pos < doc.content.size; i++) {
      const slice = planHighlightSlice(doc, pos, maraBible());
      total += slice.decorations.length;
      expect(slice.decorations.length).toBeLessThanOrEqual(BIBLE_HIGHLIGHT_LIMITS.maxDecos);
      if (slice.reachedUntil) break;
      expect(slice.to).toBeGreaterThan(pos);
      pos = slice.to;
    }
    expect(total).toBe(100);
  });

  it("does not cover a long chapter in one slice", () => {
    const count = BIBLE_HIGHLIGHT_LIMITS.maxBlocks + 12;
    editor = mount(paragraphs(count));
    const slice = planHighlightSlice(editor.state.doc, 0, maraBible());
    expect(slice.reachedUntil).toBe(false);
    expect(slice.decorations.length).toBeLessThanOrEqual(BIBLE_HIGHLIGHT_LIMITS.maxBlocks);
    expect(slice.decorations.length).toBeGreaterThan(0);
    const lastPara = count - 1;
    let lastFrom = 0;
    editor.state.doc.forEach((node, pos) => {
      if (node.textContent.includes(`Para ${lastPara}`)) lastFrom = pos;
    });
    expect(slice.to).toBeLessThanOrEqual(lastFrom);
    expect(slice.decorations.every((deco) => deco.to <= lastFrom)).toBe(true);
  });

  it("paints one slice per idle callback and leaves an end insert local", async () => {
    const count = BIBLE_HIGHLIGHT_LIMITS.maxBlocks + 12;
    editor = mount(paragraphs(count));
    const frames = stubFrames();
    try {
      editor.view.dispatch(editor.state.tr.setMeta("bibleHighlightRefresh", true));
      frames.pump();
      const paras = () => [...editor!.view.dom.querySelectorAll("p")];
      const hits = (index: number) => paras()[index]?.querySelectorAll(".dc-bible-hit").length ?? 0;
      expect(hits(0)).toBe(1);
      expect(hits(BIBLE_HIGHLIGHT_LIMITS.maxBlocks)).toBe(0);
      expect(hits(count - 1)).toBe(0);

      let tr: Transaction | null = null;
      editor.on("update", ({ transaction }) => {
        if (transaction.docChanged) tr = transaction;
      });
      const end = editor.state.doc.content.size;
      editor.commands.insertContentAt(end - 1, " Mara");
      expect(tr).not.toBeNull();
      const dirty = changedBlockRanges(tr!);
      expect(dirty).toHaveLength(1);
      expect(dirty[0]!.from).toBeGreaterThan(1);
      const planned = planHighlightSlice(editor.state.doc, dirty[0]!.from, maraBible(), {
        until: dirty[0]!.to,
      });
      expect(planned.decorations.length).toBeGreaterThan(0);
      expect(planned.decorations.every((deco) => deco.from >= dirty[0]!.from)).toBe(true);

      // The keystroke must not schedule a chapter-wide scan in this turn.
      expect(hits(BIBLE_HIGHLIGHT_LIMITS.maxBlocks)).toBe(0);

      await new Promise((resolve) => setTimeout(resolve, 250));
      frames.pump();
      expect(hits(0)).toBe(1);
      expect(hits(BIBLE_HIGHLIGHT_LIMITS.maxBlocks)).toBe(0);
      expect(hits(count - 1)).toBeGreaterThan(0);
    } finally {
      frames.restore();
    }
  });

  it("finishes the chapter by chaining one slice per frame", () => {
    const count = BIBLE_HIGHLIGHT_LIMITS.maxBlocks + 4;
    editor = mount(paragraphs(count));
    const frames = stubFrames();
    try {
      editor.view.dispatch(editor.state.tr.setMeta("bibleHighlightRefresh", true));
      let guard = 0;
      while ((frames.frames.length > 0 || frames.idles.length > 0) && guard < count + 2) {
        frames.pump();
        guard += 1;
      }
      expect(guard).toBeGreaterThan(1);
      expect(guard).toBeLessThanOrEqual(Math.ceil(count / BIBLE_HIGHLIGHT_LIMITS.maxBlocks) + 1);
      const hits = editor.view.dom.querySelectorAll(".dc-bible-hit");
      expect(hits.length).toBe(count);
    } finally {
      frames.restore();
    }
  });
});
