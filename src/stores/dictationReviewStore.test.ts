/** @vitest-environment happy-dom */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useDictationReviewStore } from "@/stores/dictationReviewStore";
import { useDictationSetAsideStore } from "@/stores/dictationSetAsideStore";
import type { RambleSegment } from "@/domain/stt/rambleFilter";

const segs = (): RambleSegment[] => [
  { id: 1, text: "Elias climbed the stairs.", label: "on", source: "heuristic", keep: true },
  { id: 2, text: "Buy milk and bread.", label: "off", source: "ai", keep: false },
  { id: 3, text: "Maybe the dog barked.", label: "unsure", source: "ai", keep: false },
];
const plan = { provider: "local" as const, leavesComputer: false, label: "local" };

beforeEach(() => {
  localStorage.clear();
  useDictationSetAsideStore.setState({ items: [] });
  useDictationReviewStore.setState({ pending: null, note: null });
});

describe("dictationReviewStore", () => {
  it("toggleKeep flips one segment", () => {
    useDictationReviewStore.getState().open({ segments: segs(), plan, fullText: "x", removedRepeats: [], commit: vi.fn() });
    useDictationReviewStore.getState().toggleKeep(2);
    expect(useDictationReviewStore.getState().pending!.segments[1]!.keep).toBe(true);
  });

  it("confirm inserts kept text and saves the rest to Set aside (nothing lost)", async () => {
    const commit = vi.fn(async () => {});
    useDictationReviewStore.getState().open({ segments: segs(), plan, fullText: "x", removedRepeats: [], commit });
    await useDictationReviewStore.getState().confirm();
    expect(commit).toHaveBeenCalledWith("Elias climbed the stairs.");
    const aside = useDictationSetAsideStore.getState().items;
    expect(aside.map((i) => i.text).sort()).toEqual(["Buy milk and bread.", "Maybe the dog barked."]);
    expect(aside.find((i) => i.text.startsWith("Buy"))!.reason).toBe("off-topic");
    expect(aside.find((i) => i.text.startsWith("Maybe"))!.reason).toBe("unsure");
    expect(useDictationReviewStore.getState().pending).toBeNull();
  });

  it("a segment the user toggled to Keep is inserted, not set aside", async () => {
    const commit = vi.fn(async () => {});
    useDictationReviewStore.getState().open({ segments: segs(), plan, fullText: "x", removedRepeats: [], commit });
    useDictationReviewStore.getState().toggleKeep(2);
    await useDictationReviewStore.getState().confirm();
    expect(commit).toHaveBeenCalledWith("Elias climbed the stairs. Buy milk and bread.");
    expect(useDictationSetAsideStore.getState().items).toHaveLength(1);
  });

  it("insertAll inserts the whole transcript and sets nothing aside", async () => {
    const commit = vi.fn(async () => {});
    useDictationReviewStore.getState().open({ segments: segs(), plan, fullText: "WHOLE", removedRepeats: [], commit });
    await useDictationReviewStore.getState().insertAll();
    expect(commit).toHaveBeenCalledWith("WHOLE");
    expect(useDictationSetAsideStore.getState().items).toHaveLength(0);
  });

  it("cancel saves the whole transcript to Set aside and inserts nothing", () => {
    const commit = vi.fn(async () => {});
    useDictationReviewStore.getState().open({ segments: segs(), plan, fullText: "WHOLE TEXT HERE", removedRepeats: [], commit });
    useDictationReviewStore.getState().cancel();
    expect(commit).not.toHaveBeenCalled();
    const aside = useDictationSetAsideStore.getState().items;
    expect(aside).toHaveLength(1);
    expect(aside[0]!.text).toBe("WHOLE TEXT HERE");
    expect(aside[0]!.reason).toBe("cancelled");
    expect(useDictationReviewStore.getState().pending).toBeNull();
  });

  it("if nothing is kept, confirm inserts nothing but still sets everything aside", async () => {
    const commit = vi.fn(async () => {});
    const s = segs().map((x) => ({ ...x, keep: false }));
    useDictationReviewStore.getState().open({ segments: s, plan, fullText: "x", removedRepeats: [], commit });
    await useDictationReviewStore.getState().confirm();
    expect(commit).not.toHaveBeenCalled();
    expect(useDictationSetAsideStore.getState().items).toHaveLength(3);
  });
});

describe("dictationReviewStore: robustness", () => {
  it("setKeep sets an explicit state (not a blind flip)", () => {
    useDictationReviewStore.getState().open({ segments: segs(), plan, fullText: "x", removedRepeats: [], commit: vi.fn() });
    useDictationReviewStore.getState().setKeep(2, true);
    useDictationReviewStore.getState().setKeep(2, true);
    expect(useDictationReviewStore.getState().pending!.segments[1]!.keep).toBe(true);
    useDictationReviewStore.getState().setKeep(2, false);
    expect(useDictationReviewStore.getState().pending!.segments[1]!.keep).toBe(false);
  });
  it("if inserting the kept text fails, that text goes to Set aside too — nothing is lost", async () => {
    const commit = vi.fn(async () => {
      throw new Error("editor closed");
    });
    useDictationReviewStore.getState().open({ segments: segs(), plan, fullText: "x", removedRepeats: [], commit });
    await expect(useDictationReviewStore.getState().confirm()).resolves.toBeUndefined();
    const aside = useDictationSetAsideStore.getState().items;
    expect(aside.map((i) => i.text)).toContain("Elias climbed the stairs.");
    expect(aside.find((i) => i.text.startsWith("Elias"))!.reason).toBe("insert-failed");
    expect(useDictationReviewStore.getState().pending).toBeNull();
  });
  it("insertAll failing also keeps the whole transcript", async () => {
    const commit = vi.fn(async () => {
      throw new Error("editor closed");
    });
    useDictationReviewStore.getState().open({ segments: segs(), plan, fullText: "WHOLE", removedRepeats: [], commit });
    await useDictationReviewStore.getState().insertAll();
    expect(useDictationSetAsideStore.getState().items[0]).toMatchObject({ text: "WHOLE", reason: "insert-failed" });
  });
  it("runUndo returns false for a note with no undo", () => {
    useDictationReviewStore.getState().setNote({
      removed: [{ kind: "duplicate", text: "x y z w.", keptText: "x y z w." }],
    });
    expect(useDictationReviewStore.getState().runUndo()).toBe(false);
    expect(useDictationReviewStore.getState().note).not.toBeNull();
  });
});

describe("repeat note", () => {
  it("setNote records removed repeats in Set aside and exposes undo", () => {
    const undo = vi.fn(() => true);
    useDictationReviewStore.getState().setNote({
      removed: [{ kind: "duplicate", text: "I need the key.", keptText: "I need the key." }],
      undo,
    });
    expect(useDictationReviewStore.getState().note!.removed).toHaveLength(1);
    expect(useDictationSetAsideStore.getState().items[0]).toMatchObject({
      text: "I need the key.",
      reason: "repeat",
    });
    expect(useDictationReviewStore.getState().runUndo()).toBe(true);
    expect(undo).toHaveBeenCalled();
    expect(useDictationReviewStore.getState().note).toBeNull();
  });
  it("setNote with no removals clears the note", () => {
    useDictationReviewStore.getState().setNote({ removed: [], undo: () => true });
    expect(useDictationReviewStore.getState().note).toBeNull();
  });
});
