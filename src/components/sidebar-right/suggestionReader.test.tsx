/** @vitest-environment happy-dom */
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
import { SuggestionReaderModal } from "@/components/sidebar-right/SuggestionReaderModal";
import { suggestionPreview, useSuggestionReaderStore } from "@/stores/suggestionReaderStore";

const LONG = "She pulled the red speedo from the bag and laughed. ".repeat(12);

describe("Suggestion cards: preview + big reader", () => {
  afterEach(() => {
    cleanup();
    useHistoryStore.setState({ cards: [], activeAbort: null });
    useSuggestionReaderStore.setState({ openId: null, replaceRequest: null });
    vi.clearAllMocks();
  });

  it("preview is ~140 chars cut at a word", () => {
    const p = suggestionPreview(LONG);
    expect(p.length).toBeLessThanOrEqual(141);
    expect(p.endsWith("…")).toBe(true);
    expect(suggestionPreview("short")).toBe("short");
  });

  it("card shows no crossed-out old text, only a short preview; click opens reader; Next/Prev/arrow keys; Replace with this one", () => {
    const a = baseCard({ id: "a", content: `ALPHA ${LONG}`, sourceFrom: 10, sourceTo: 50, beforeSnippet: "OLD TEXT HERE" });
    const b = baseCard({ id: "b", content: "BRAVO full text", sourceFrom: 10, sourceTo: 50, beforeSnippet: "OLD TEXT HERE" });
    getEditorRangeText.mockReturnValue("OLD TEXT HERE");
    useHistoryStore.setState({ cards: [a, b], activeAbort: null });
    render(
      <>
        <HistoryCardView card={a} />
        <HistoryCardView card={b} />
        <SuggestionReaderModal />
      </>,
    );
    expect(screen.queryByText("OLD TEXT HERE")).toBeNull();
    expect(document.querySelector("del, s, .line-through")).toBeNull();
    const previews = screen.getAllByTestId("suggestion-preview");
    expect(previews[0]!.textContent!.length).toBeLessThan(200);

    fireEvent.click(previews[0]!);
    expect(screen.getByTestId("reader-position").textContent).toBe("1 of 2");
    expect(screen.getByTestId("reader-text").textContent).toContain("ALPHA");
    fireEvent.click(screen.getByRole("button", { name: /^Next/ }));
    expect(screen.getByTestId("reader-text").textContent).toContain("BRAVO");
    fireEvent.keyDown(window, { key: "ArrowLeft" });
    expect(screen.getByTestId("reader-text").textContent).toContain("ALPHA");
    fireEvent.keyDown(window, { key: "ArrowRight" });

    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "Replace with this one" }));
    });
    expect(replaceRangeInEditor).toHaveBeenCalledWith(10, 50, "BRAVO full text");
    expect(useSuggestionReaderStore.getState().openId).toBeNull();
  });

  it("partial accept: highlight part of the suggestion → only that change replaces (tester item 14)", () => {
    const original = "Tom stood at the edge. He was sad. Ruth watched.";
    const card = baseCard({
      id: "p",
      content: "Tom planted his feet at the edge. Grief sat on him. Ruth watched.",
      sourceFrom: 5,
      sourceTo: 60,
      beforeSnippet: original,
    });
    getEditorRangeText.mockReturnValue(original);
    useHistoryStore.setState({ cards: [card], activeAbort: null });
    render(
      <>
        <HistoryCardView card={card} />
        <SuggestionReaderModal />
      </>,
    );
    act(() => useSuggestionReaderStore.getState().open("p"));
    const box = screen.getByTestId("reader-text");
    // Changed words are highlighted in the reader.
    expect(box.querySelectorAll("ins").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByLabelText("Highlight what changed"));
    const walker = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
    let node: Text | null = null;
    while (walker.nextNode()) if ((walker.currentNode.textContent ?? "").includes("Grief")) node = walker.currentNode as Text;
    const at = node!.textContent!.indexOf("Grief sat on him.");
    const range = document.createRange();
    range.setStart(node!, at);
    range.setEnd(node!, at + "Grief sat on him.".length);
    window.getSelection()!.removeAllRanges();
    window.getSelection()!.addRange(range);
    fireEvent.mouseUp(box);
    expect(screen.getByTestId("reader-partial").textContent).toContain("Grief sat on him.");
    act(() => {
      fireEvent.click(screen.getByTestId("reader-use-partial"));
    });
    expect(replaceRangeInEditor).toHaveBeenCalledWith(5, 60, "Tom stood at the edge. Grief sat on him. Ruth watched.");
  });

  it("each finished card has a close button with Undo (tester item 15)", async () => {
    const { useToastStore } = await import("@/stores/toastStore");
    const c = baseCard({ id: "x1" });
    useHistoryStore.setState({ cards: [c], activeAbort: null });
    render(<HistoryCardView card={c} />);
    fireEvent.click(screen.getByTestId("history-card-close"));
    expect(useHistoryStore.getState().cards).toHaveLength(0);
    const t = useToastStore.getState().toasts[useToastStore.getState().toasts.length - 1]!;
    expect(t.action?.label).toBe("Undo");
    act(() => t.action!.onClick());
    expect(useHistoryStore.getState().cards.map((x) => x.id)).toEqual(["x1"]);
  });
});
