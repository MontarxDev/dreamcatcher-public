/** @vitest-environment happy-dom */
/**
 * Insert before (proposal 2026-09-25 §8): the mirror of Insert after — same
 * tools (incl. Related Words), same anchor checks (same document, stored
 * range, unique re-anchor, else an honest refusal; never a silent caret
 * insert). After a non-moved insert the card's live range (rangeTracker)
 * follows the original text so Replace / Preview keep passing their integrity
 * check; Replace / Preview / Insert always read that live range.
 */
import { cardAction, clickCardAction, hasCardAction } from "./historyCardTestUtils";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  liveCardRange,
  resetLiveCardRanges,
  setLiveCardRange,
} from "@/domain/history/rangeTracker";
import type { HistoryCard } from "@/domain/history/types";
import { useHistoryStore } from "@/stores/historyStore";
import { useProjectStore } from "@/stores/projectStore";

const getEditorRangeText = vi.fn((_f: number, _t: number): string | null => null);
const insertAfterRange = vi.fn((_f: number, _t: number, _x: string): boolean => true);
const insertBeforeRange = vi.fn(
  (f: number, t: number, x: string): { from: number; to: number } | null => ({
    from: f + x.length + 1,
    to: t + x.length + 1,
  }),
);
const insertIntoEditor = vi.fn((_x: string): boolean => true);
const replaceRangeInEditor = vi.fn((_f: number, _t: number, _x: string, _o?: unknown) => true);
const clearRewritePreview = vi.fn();
const previewRewriteInEditor = vi.fn(
  (_f: number, _t: number, _b: string, _a: string, _o?: string | null): boolean => true,
);
const isRewritePreviewActive = vi.fn(() => false);
const copyText = vi.fn(async (_x: string) => undefined);
const findUniqueSnippetRange = vi.fn(
  (_s: string): { from: number; to: number } | null => null,
);

import { notePreviewCleared, notePreviewShown } from "@/stores/rewritePreviewStore";
vi.mock("@/lib/editorRegistry", () => ({
  clearRewritePreview: () => {
    notePreviewCleared();
    return clearRewritePreview();
  },
  copyText: (x: string) => copyText(x),
  getEditorRangeText: (f: number, t: number) => getEditorRangeText(f, t),
  findUniqueSnippetRange: (s: string) => findUniqueSnippetRange(s),
  // Shared anchor logic, driven by the primitive mocks above.
  resolveHistoryAnchor: (f: number, t: number, s: string) => {
    if (!s?.trim()) return { ok: false, reason: "no-snippet" };
    const norm = (x: string) => x.replace(/\s+/g, " ").trim();
    const live = getEditorRangeText(f, t);
    if (live != null && norm(live) === norm(s)) {
      return { ok: true, from: f, to: t, moved: false };
    }
    const found = findUniqueSnippetRange(s);
    return found ? { ok: true, ...found, moved: true } : { ok: false, reason: "missing" };
  },
  insertAfterRange: (f: number, t: number, x: string) => insertAfterRange(f, t, x),
  insertBeforeRange: (f: number, t: number, x: string) => insertBeforeRange(f, t, x),
  insertImageIntoEditor: () => true,
  insertIntoEditor: (x: string) => insertIntoEditor(x),
  isRewritePreviewActive: () => isRewritePreviewActive(),
  previewRewriteInEditor: (f: number, t: number, b: string, a: string, o?: string | null) => {
    // The real registry records the owning card (rewritePreviewStore).
    notePreviewShown(o ?? null);
    return previewRewriteInEditor(f, t, b, a, o);
  },
  replaceRangeInEditor: (f: number, t: number, x: string, o?: unknown) =>
    replaceRangeInEditor(f, t, x, o),
}));

import { HistoryCardView } from "@/components/sidebar-right/HistoryCardView";

function card(patch: Partial<HistoryCard>): HistoryCard {
  return {
    id: "card-1",
    projectId: "proj-1",
    tool: "rewrite",
    label: "Rewrite • Punch up",
    promptSummary: "test",
    content: "New words",
    status: "complete",
    chiclets: [],
    removedChicletIds: [],
    createdAt: new Date().toISOString(),
    sourceFrom: 10,
    sourceTo: 30,
    beforeSnippet: "the old blade",
    sourceDocumentId: "d1",
    ...patch,
  };
}

/** Render from the store so updateCard patches re-render the card. */
function Live({ id }: { id: string }) {
  const c = useHistoryStore((s) => s.cards.find((x) => x.id === id));
  return c ? <HistoryCardView card={c} /> : null;
}

function mount(c: HistoryCard) {
  useHistoryStore.setState({ cards: [c], activeAbort: null });
  render(<Live id={c.id} />);
}

function click(name: RegExp | string) {
  clickCardAction(name);
}

/** Where the card now points (live range, else its stored range). */
const live = () => liveCardRange(useHistoryStore.getState().cards[0]!);
const stored = () => {
  const c = useHistoryStore.getState().cards[0]!;
  return { from: c.sourceFrom, to: c.sourceTo };
};

beforeEach(() => {
  resetLiveCardRanges();
  useProjectStore.setState({ activeDocumentId: "d1" });
});
afterEach(() => {
  cleanup();
  useHistoryStore.setState({ cards: [], activeAbort: null });
  vi.clearAllMocks();
});

describe("HistoryCardView — Insert before", () => {
  it("sits next to Insert after in the card's menu, with Replace as the one inline action", () => {
    mount(card({}));
    const inline = screen
      .getAllByRole("button")
      .map((btn) => btn.textContent?.trim());
    expect(inline).toContain("Replace");
    expect(inline).not.toContain("Insert before");
    expect(inline).not.toContain("Insert after");
    cardAction(/Insert before/i);
    const labels = screen
      .getAllByRole("menuitem", { hidden: true })
      .map((b) => b.textContent?.trim());
    const before = labels.indexOf("Insert before");
    expect(before).toBeGreaterThanOrEqual(0);
    expect(labels[before + 1]).toBe("Insert after");
  });

  it("inserts before the stored range and the card range follows the original text", () => {
    getEditorRangeText.mockReturnValue("the old  blade");
    mount(card({}));
    click(/Insert before/i);
    expect(insertBeforeRange).toHaveBeenCalledWith(10, 30, "New words");
    expect(insertAfterRange).not.toHaveBeenCalled();
    expect(insertIntoEditor).not.toHaveBeenCalled();
    expect(screen.getByText("Inserted before")).toBeTruthy();
    expect(live()).toEqual({ from: 20, to: 40 });
    // Session-only: the stored (persisted) generation-time range is untouched.
    expect(stored()).toEqual({ from: 10, to: 30 });
  });

  it("then Replace targets the original text at its new position", () => {
    getEditorRangeText.mockImplementation((f, t) =>
      f === 20 && t === 40 ? "the old blade" : f === 10 && t === 30 ? "the old blade" : null,
    );
    mount(card({}));
    click(/Insert before/i);
    click("Replace");
    expect(replaceRangeInEditor).toHaveBeenCalledWith(20, 40, "New words", undefined);
  });

  it("Replace, Preview and Insert before read the live range (other edits moved the text)", () => {
    // Another card's insert / typing shifted the text to [50, 70]; the tracker
    // mapped it there. The stored [10, 30] no longer holds it.
    getEditorRangeText.mockImplementation((f, t) => (f === 50 && t === 70 ? "the old blade" : null));
    mount(card({}));
    act(() => setLiveCardRange(card({}), { from: 50, to: 70 }));
    click("Replace");
    expect(replaceRangeInEditor).toHaveBeenCalledWith(50, 70, "New words", undefined);
    click("Preview");
    expect(previewRewriteInEditor).toHaveBeenCalledWith(
      50,
      70,
      "the old blade",
      "New words",
      expect.any(String),
    );
    click("Clear preview");
    click(/Insert before/i);
    expect(insertBeforeRange).toHaveBeenCalledWith(50, 70, "New words");
    expect(screen.getByText("Inserted before")).toBeTruthy();
  });

  it("live range no longer holds the text (edited inside): Replace refuses, never relocates", () => {
    getEditorRangeText.mockReturnValue("the old sword");
    findUniqueSnippetRange.mockReturnValue({ from: 70, to: 90 });
    mount(card({}));
    act(() => setLiveCardRange(card({}), { from: 50, to: 70 }));
    click("Replace");
    expect(replaceRangeInEditor).not.toHaveBeenCalled();
    expect(screen.getByText("Source changed — re-select text and regenerate")).toBeTruthy();
  });

  it("clears an active Preview first (like Insert after)", () => {
    getEditorRangeText.mockReturnValue("the old blade");
    isRewritePreviewActive.mockReturnValue(true);
    mount(card({}));
    click(/Insert before/i);
    expect(clearRewritePreview).toHaveBeenCalled();
    expect(insertBeforeRange).toHaveBeenCalled();
  });

  it("refuses in another chapter (no caret fallback)", () => {
    useProjectStore.setState({ activeDocumentId: "d2" });
    getEditorRangeText.mockReturnValue("the old blade");
    mount(card({}));
    click(/Insert before/i);
    expect(insertBeforeRange).not.toHaveBeenCalled();
    expect(insertIntoEditor).not.toHaveBeenCalled();
    expect(screen.getByText("Wrong document — open the source chapter")).toBeTruthy();
    expect(live()).toEqual({ from: 10, to: 30 });
  });

  it("text moved (edit above): re-anchors on the unique match; stored range untouched", () => {
    getEditorRangeText.mockReturnValue("something else");
    findUniqueSnippetRange.mockReturnValue({ from: 42, to: 62 });
    mount(card({}));
    click(/Insert before/i);
    expect(insertBeforeRange).toHaveBeenCalledWith(42, 62, "New words");
    expect(screen.getByText("Inserted before (text had moved)")).toBeTruthy();
    // Replace / Preview never relocate (AGENTS.md): no range rewrite on a move.
    expect(live()).toEqual({ from: 10, to: 30 });
  });

  it("source changed and no unique match: refuses, offers Insert at cursor / Copy", () => {
    getEditorRangeText.mockReturnValue("something else");
    findUniqueSnippetRange.mockReturnValue(null);
    mount(card({}));
    click(/Insert before/i);
    expect(insertBeforeRange).not.toHaveBeenCalled();
    expect(insertIntoEditor).not.toHaveBeenCalled();
    expect(screen.getByText("Source changed — re-select text and regenerate")).toBeTruthy();
    click(/Insert at cursor/i);
    expect(insertIntoEditor).toHaveBeenCalledWith("New words");
  });

  it("editor refused the insert: says so and leaves the card range alone", () => {
    getEditorRangeText.mockReturnValue("the old blade");
    insertBeforeRange.mockReturnValueOnce(null);
    mount(card({}));
    click(/Insert before/i);
    expect(screen.getByText("No editor")).toBeTruthy();
    expect(live()).toEqual({ from: 10, to: 30 });
  });

  it("legacy card with a range but no stored text: explicit older-card notice", () => {
    getEditorRangeText.mockReturnValue("anything");
    mount(card({ beforeSnippet: undefined }));
    click(/Insert before/i);
    expect(insertBeforeRange).not.toHaveBeenCalled();
    expect(insertIntoEditor).not.toHaveBeenCalled();
    expect(screen.getByRole("status", { name: /older card/i })).toBeTruthy();
  });

  it("Related Words: waits for a pick, then inserts only the picked word", () => {
    getEditorRangeText.mockReturnValue("mariner");
    mount(
      card({
        tool: "describe",
        label: "Describe • Related Words",
        presetId: "related-words",
        beforeSnippet: "mariner",
        content: "captain, skipper, seafarer",
      }),
    );
    const btn = cardAction(/Insert before/i) as HTMLButtonElement;
    expect(btn.disabled).toBe(true);
    click("skipper");
    click(/Insert before/i);
    expect(insertBeforeRange).toHaveBeenCalledWith(10, 30, "skipper");
    expect(screen.getByText(/insert it before or after/i)).toBeTruthy();
  });

  it("Related Words anchor failure: same refusal as Insert after", () => {
    getEditorRangeText.mockReturnValue("nope");
    findUniqueSnippetRange.mockReturnValue(null);
    mount(card({ tool: "describe", label: "Describe • Related Words", beforeSnippet: "blade" }));
    click(/Insert before/i);
    expect(insertBeforeRange).not.toHaveBeenCalled();
    expect(screen.getByText("Source changed — re-select text and regenerate")).toBeTruthy();
  });

  it("presetId-only Related Words card (label renamed) still gets Insert before", () => {
    getEditorRangeText.mockReturnValue("the old blade");
    mount(card({ tool: "describe", label: "Describe • Thesaurus", presetId: "related-words" }));
    click(/Insert before/i);
    expect(insertBeforeRange).toHaveBeenCalledWith(10, 30, "New words");
  });

  it("expand cards get it too", () => {
    getEditorRangeText.mockReturnValue("the old blade");
    mount(card({ tool: "expand", label: "Expand" }));
    click(/Insert before/i);
    expect(insertBeforeRange).toHaveBeenCalledWith(10, 30, "New words");
  });

  it.each([
    ["describe", "Describe • Visual"],
    ["feedback", "Feedback"],
    ["continuity", "Continuity"],
    ["write", "Write"],
    ["plugin", "Story Tools"],
  ])("not offered on %s cards", (tool, label) => {
    mount(card({ tool, label }));
    expect((hasCardAction(/Insert before/i) ? cardAction(/Insert before/i) : null)).toBeNull();
  });

  it("not offered without a stored range; the insert button says what it does", () => {
    mount(card({ sourceFrom: undefined, sourceTo: undefined }));
    expect((hasCardAction(/Insert before/i) ? cardAction(/Insert before/i) : null)).toBeNull();
    // A rangeless card inserts at the cursor, so it must not claim "Insert after".
    expect((hasCardAction(/Insert after/i) ? cardAction(/Insert after/i) : null)).toBeNull();
    click(/^Insert$/);
    expect(insertIntoEditor).toHaveBeenCalledWith("New words");
  });
});
