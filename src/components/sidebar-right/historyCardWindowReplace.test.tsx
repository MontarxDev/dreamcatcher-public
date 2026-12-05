/** @vitest-environment happy-dom */
/**
 * P1-1 trust: History Replace/Preview for a Partial (truncated) card should
 * target the stored **window** range — never fall back to live-selection
 * Replace, and never silently no-op when the window range is missing.
 */
import { cardAction, clickCardAction } from "./historyCardTestUtils";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { HistoryCard } from "@/domain/history/types";
import { useHistoryStore } from "@/stores/historyStore";

const clearRewritePreview = vi.fn((): void => undefined);
const getEditorRangeText = vi.fn(
  (_from: number, _to: number): string | null => null,
);
const insertAfterRange = vi.fn(
  (_from: number, _to: number, _text: string): boolean => true,
);
const insertBeforeRange = vi.fn(
  (from: number, to: number, _text: string): { from: number; to: number } | null => ({
    from,
    to,
  }),
);
const insertImageIntoEditor = vi.fn(
  (_src: string, _alt?: string): boolean => true,
);
const insertIntoEditor = vi.fn((_text: string): boolean => true);
const isRewritePreviewActive = vi.fn((): boolean => false);
const previewRewriteInEditor = vi.fn(
  (_from: number, _to: number, _original: string, _rewrite: string): boolean =>
    true,
);
const replaceRangeInEditor = vi.fn(
  (_from: number, _to: number, _text: string): boolean => true,
);
const copyText = vi.fn(async (_text: string): Promise<void> => undefined);

vi.mock("@/lib/editorRegistry", () => ({
  clearRewritePreview: () => clearRewritePreview(),
  copyText: (text: string) => copyText(text),
  getEditorRangeText: (from: number, to: number) => getEditorRangeText(from, to),
  findUniqueSnippetRange: () => null,
  resolveHistoryAnchor: (from: number, to: number, snippet: string) => {
    const norm = (x: string) => x.replace(/\s+/g, " ").trim();
    const live = getEditorRangeText(from, to);
    return live != null && norm(live) === norm(snippet)
      ? { ok: true, from, to, moved: false }
      : { ok: false, reason: snippet.trim() ? "missing" : "no-snippet" };
  },
  insertAfterRange: (from: number, to: number, text: string) =>
    insertAfterRange(from, to, text),
  insertBeforeRange: (from: number, to: number, text: string) =>
    insertBeforeRange(from, to, text),
  insertImageIntoEditor: (src: string, alt?: string) =>
    insertImageIntoEditor(src, alt),
  insertIntoEditor: (text: string) => insertIntoEditor(text),
  isRewritePreviewActive: () => isRewritePreviewActive(),
  previewRewriteInEditor: (
    from: number,
    to: number,
    original: string,
    rewrite: string,
  ) => previewRewriteInEditor(from, to, original, rewrite),
  replaceRangeInEditor: (from: number, to: number, text: string) =>
    replaceRangeInEditor(from, to, text),
}));

import { HistoryCardView } from "@/components/sidebar-right/HistoryCardView";

function baseCard(patch: Partial<HistoryCard>): HistoryCard {
  return {
    id: "card-1",
    projectId: "proj-1",
    tool: "rewrite",
    label: "Rewrite • Punch up",
    promptSummary: "test",
    content: "Rewritten window text",
    status: "complete",
    chiclets: [],
    removedChicletIds: [],
    createdAt: new Date().toISOString(),
    ...patch,
  };
}

describe("HistoryCardView — Partial (truncated) window Replace/Preview", () => {
  afterEach(() => {
    cleanup();
    useHistoryStore.setState({ cards: [], activeAbort: null });
    vi.clearAllMocks();
  });

  it("Replace stays enabled and targets the stored window range when Partial", () => {
    const card = baseCard({
      sourceTruncated: true,
      sourceFrom: 10,
      sourceTo: 50,
      beforeSnippet: "Original window text",
    });
    getEditorRangeText.mockReturnValue("Original window text");
    useHistoryStore.setState({ cards: [card], activeAbort: null });

    render(<HistoryCardView card={card} />);

    expect(screen.getByText("Partial")).toBeTruthy();
    const replaceBtn = cardAction(/Replace/i) as HTMLButtonElement;
    expect(replaceBtn.disabled).toBe(false);

    act(() => {
      fireEvent.click(replaceBtn);
    });

    expect(replaceRangeInEditor).toHaveBeenCalledWith(
      10,
      50,
      "Rewritten window text",
    );
    expect(screen.getByText("Replaced (window)")).toBeTruthy();
  });

  it("Replace flashes and does not fall back to live selection when no window range is stored", () => {
    const card = baseCard({
      sourceTruncated: true,
      sourceFrom: undefined,
      sourceTo: undefined,
      beforeSnippet: undefined,
    });
    useHistoryStore.setState({ cards: [card], activeAbort: null });

    render(<HistoryCardView card={card} />);

    const replaceBtn = cardAction(/Replace/i) as HTMLButtonElement;
    expect(replaceBtn.disabled).toBe(false);

    act(() => {
      fireEvent.click(replaceBtn);
    });

    expect(replaceRangeInEditor).not.toHaveBeenCalled();
    expect(
      screen.getByText("No stored selection range — re-select and regenerate"),
    ).toBeTruthy();
  });

  it("Replace flashes and returns (no fallback) when the live range no longer matches beforeSnippet", () => {
    const card = baseCard({
      sourceTruncated: true,
      sourceFrom: 10,
      sourceTo: 50,
      beforeSnippet: "Original window text",
    });
    getEditorRangeText.mockReturnValue("Something else entirely");
    useHistoryStore.setState({ cards: [card], activeAbort: null });

    render(<HistoryCardView card={card} />);

    clickCardAction(/Replace/i);

    expect(replaceRangeInEditor).not.toHaveBeenCalled();
    expect(
      screen.getByText("Source changed — re-select text and regenerate"),
    ).toBeTruthy();
  });

  it("Preview is allowed for a Partial card with a stored range (previews the window)", () => {
    const card = baseCard({
      sourceTruncated: true,
      sourceFrom: 10,
      sourceTo: 50,
      beforeSnippet: "Original window text",
    });
    getEditorRangeText.mockReturnValue("Original window text");
    useHistoryStore.setState({ cards: [card], activeAbort: null });

    render(<HistoryCardView card={card} />);

    const previewBtn = cardAction(/Preview/i) as HTMLButtonElement;
    expect(previewBtn.disabled).toBe(false);

    act(() => {
      fireEvent.click(previewBtn);
    });

    expect(previewRewriteInEditor).toHaveBeenCalledWith(
      10,
      50,
      "Original window text",
      "Rewritten window text",
    );
    expect(screen.getByText("Preview (window)")).toBeTruthy();
  });

  it("Insert-after uses the window range even when Partial", () => {
    const card = baseCard({
      sourceTruncated: true,
      sourceFrom: 10,
      sourceTo: 50,
      beforeSnippet: "Original window text",
    });
    useHistoryStore.setState({ cards: [card], activeAbort: null });

    render(<HistoryCardView card={card} />);

    clickCardAction(/Insert after/i);

    expect(insertAfterRange).toHaveBeenCalledWith(
      10,
      50,
      "Rewritten window text",
    );
  });

  it("Insert before uses the window range even when Partial", () => {
    const card = baseCard({
      sourceTruncated: true,
      sourceFrom: 10,
      sourceTo: 50,
      beforeSnippet: "Original window text",
    });
    getEditorRangeText.mockReturnValue("Original window text");
    useHistoryStore.setState({ cards: [card], activeAbort: null });

    render(<HistoryCardView card={card} />);

    clickCardAction(/Insert before/i);

    expect(insertBeforeRange).toHaveBeenCalledWith(
      10,
      50,
      "Rewritten window text",
    );
    expect(insertIntoEditor).not.toHaveBeenCalled();
  });

  it("Related Words Insert uses insertAfterRange, not caret insert", () => {
    const card = baseCard({
      tool: "describe",
      label: "Related Words",
      content: "gleaming",
      sourceFrom: 10,
      sourceTo: 16,
      beforeSnippet: "bright",
    });
    // I8: Insert after verifies the stored range still holds the source text.
    getEditorRangeText.mockReturnValue("bright");
    useHistoryStore.setState({ cards: [card], activeAbort: null });
    render(<HistoryCardView card={card} />);
    clickCardAction(/insert after/i);
    expect(insertAfterRange).toHaveBeenCalledWith(10, 16, "gleaming");
    expect(insertIntoEditor).not.toHaveBeenCalled();
  });
});
