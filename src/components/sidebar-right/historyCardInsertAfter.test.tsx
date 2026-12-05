/** @vitest-environment happy-dom */
/** I8: Insert after gets the same staleness checks as Replace. */
import { clickCardAction } from "./historyCardTestUtils";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HistoryCard } from "@/domain/history/types";
import { useHistoryStore } from "@/stores/historyStore";
import { useProjectStore } from "@/stores/projectStore";

const getEditorRangeText = vi.fn((_f: number, _t: number): string | null => null);
const insertAfterRange = vi.fn((_f: number, _t: number, _x: string): boolean => true);
const insertIntoEditor = vi.fn((_x: string): boolean => true);
const copyText = vi.fn(async (_x: string) => undefined);
const findUniqueSnippetRange = vi.fn(
  (_s: string): { from: number; to: number } | null => null,
);

vi.mock("@/lib/editorRegistry", () => ({
  clearRewritePreview: () => undefined,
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
  insertImageIntoEditor: () => true,
  insertIntoEditor: (x: string) => insertIntoEditor(x),
  isRewritePreviewActive: () => false,
  previewRewriteInEditor: () => true,
  replaceRangeInEditor: () => true,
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

function clickInsertAfter(c: HistoryCard) {
  useHistoryStore.setState({ cards: [c], activeAbort: null });
  render(<HistoryCardView card={c} />);
  clickCardAction(/Insert after/i);
}

beforeEach(() => {
  useProjectStore.setState({ activeDocumentId: "d1" });
});
afterEach(() => {
  cleanup();
  useHistoryStore.setState({ cards: [], activeAbort: null });
  vi.clearAllMocks();
});

describe("HistoryCardView — Insert after integrity (I8)", () => {
  it("inserts after the stored range when the doc and text still match", () => {
    getEditorRangeText.mockReturnValue("the old  blade");
    clickInsertAfter(card({}));
    expect(insertAfterRange).toHaveBeenCalledWith(10, 30, "New words");
    expect(screen.getByText("Inserted after")).toBeTruthy();
  });

  it("refuses in another chapter (no caret fallback)", () => {
    useProjectStore.setState({ activeDocumentId: "d2" });
    getEditorRangeText.mockReturnValue("the old blade");
    clickInsertAfter(card({}));
    expect(insertAfterRange).not.toHaveBeenCalled();
    expect(insertIntoEditor).not.toHaveBeenCalled();
    expect(screen.getByText("Wrong document — open the source chapter")).toBeTruthy();
  });

  it("text moved (edit above): relocates to the unique snippet match", () => {
    getEditorRangeText.mockReturnValue("something else");
    findUniqueSnippetRange.mockReturnValue({ from: 42, to: 62 });
    clickInsertAfter(card({}));
    expect(findUniqueSnippetRange).toHaveBeenCalledWith("the old blade");
    expect(insertAfterRange).toHaveBeenCalledWith(42, 62, "New words");
    expect(screen.getByText("Inserted after (text had moved)")).toBeTruthy();
  });

  it("source changed and no unique match: refuses with a message", () => {
    getEditorRangeText.mockReturnValue("something else");
    findUniqueSnippetRange.mockReturnValue(null);
    clickInsertAfter(card({}));
    expect(insertAfterRange).not.toHaveBeenCalled();
    expect(insertIntoEditor).not.toHaveBeenCalled();
    expect(screen.getByText("Source changed — re-select text and regenerate")).toBeTruthy();
  });

  it("range out of bounds and no unique match: refuses, offers Insert at cursor", () => {
    getEditorRangeText.mockReturnValue(null);
    clickInsertAfter(card({}));
    expect(insertAfterRange).not.toHaveBeenCalled();
    expect(insertIntoEditor).not.toHaveBeenCalled();
    expect(screen.getByText("Source changed — re-select text and regenerate")).toBeTruthy();
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: /Insert at cursor/i }));
    });
    expect(insertIntoEditor).toHaveBeenCalledWith("New words");
  });

  it("Related Words cards get the same checks", () => {
    getEditorRangeText.mockReturnValue("nope");
    findUniqueSnippetRange.mockReturnValue(null);
    clickInsertAfter(
      card({ tool: "describe", label: "Describe • Related Words", beforeSnippet: "blade" }),
    );
    expect(insertAfterRange).not.toHaveBeenCalled();
    expect(screen.getByText("Source changed — re-select text and regenerate")).toBeTruthy();
  });

  it("Task 4: a presetId-only Related Words card (label renamed) still gets Insert after", () => {
    getEditorRangeText.mockReturnValue("the old blade");
    clickInsertAfter(
      card({ tool: "describe", label: "Describe • Thesaurus", presetId: "related-words" }),
    );
    expect(insertAfterRange).toHaveBeenCalledWith(10, 30, "New words");
  });

  it("legacy card with a range but no stored text: offers explicit Insert at cursor / Copy", async () => {
    getEditorRangeText.mockReturnValue("anything");
    clickInsertAfter(card({ beforeSnippet: undefined }));
    expect(insertAfterRange).not.toHaveBeenCalled();
    expect(insertIntoEditor).not.toHaveBeenCalled();
    const notice = screen.getByRole("status", { name: /older card/i });
    expect(notice.textContent).toMatch(/didn.t save the text you selected/i);

    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "Insert at cursor" }));
    });
    expect(insertIntoEditor).toHaveBeenCalledWith("New words");
    expect(screen.getByText("Inserted at cursor")).toBeTruthy();
    expect(screen.queryByRole("status", { name: /older card/i })).toBeNull();
  });

  it("legacy card: Copy copies the card text", async () => {
    clickInsertAfter(card({ beforeSnippet: "   " }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy card text" }));
    });
    expect(copyText).toHaveBeenCalledWith("New words");
    expect(insertIntoEditor).not.toHaveBeenCalled();
  });

  it("legacy card in another chapter still refuses (wrong document first)", () => {
    useProjectStore.setState({ activeDocumentId: "d2" });
    clickInsertAfter(card({ beforeSnippet: undefined }));
    expect(screen.getByText("Wrong document — open the source chapter")).toBeTruthy();
    expect(screen.queryByRole("status", { name: /older card/i })).toBeNull();
  });

  it("legacy card: Replace (can't verify the range) makes the same explicit offer", () => {
    const c = card({ beforeSnippet: undefined });
    useHistoryStore.setState({ cards: [c], activeAbort: null });
    render(<HistoryCardView card={c} />);
    clickCardAction("Replace");
    expect(screen.getByRole("status", { name: /older card/i })).toBeTruthy();
    expect(insertIntoEditor).not.toHaveBeenCalled();
  });
});
