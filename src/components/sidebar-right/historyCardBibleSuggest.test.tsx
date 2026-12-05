/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { HistoryCard } from "@/domain/history/types";
import { emptyStoryBibleData } from "@/domain/bible/types";
import { useHistoryStore } from "@/stores/historyStore";

const insertIntoEditor = vi.fn((_text: string): boolean => true);

vi.mock("@/lib/editorRegistry", () => ({
  clearRewritePreview: () => undefined,
  copyText: async () => undefined,
  getEditorRangeText: () => null,
  insertAfterRange: () => true,
  insertImageIntoEditor: () => true,
  insertIntoEditor: (text: string) => insertIntoEditor(text),
  isRewritePreviewActive: () => false,
  previewRewriteInEditor: () => true,
  replaceRangeInEditor: () => true,
}));

const bibleState = {
  data: emptyStoryBibleData(),
  setData: (d: ReturnType<typeof emptyStoryBibleData>) => {
    bibleState.data = d;
  },
};

vi.mock("@/stores/bibleStore", () => ({
  useBibleStore: Object.assign(
    (selector: (s: typeof bibleState) => unknown) => selector(bibleState),
    { getState: () => bibleState },
  ),
}));

import { HistoryCardView } from "@/components/sidebar-right/HistoryCardView";

function baseCard(patch: Partial<HistoryCard>): HistoryCard {
  return {
    id: "card-bible",
    projectId: "proj-1",
    tool: "bible-suggest",
    label: "Bible Suggest · ready",
    promptSummary: "writing style sample",
    content: "Wry close-third, clipped dialogue.",
    status: "complete",
    chiclets: [],
    removedChicletIds: [],
    createdAt: new Date().toISOString(),
    bibleSuggestTarget: { kind: "styleSample" },
    ...patch,
  };
}

describe("HistoryCardView — bible-suggest Accept into Style", () => {
  afterEach(() => {
    cleanup();
    bibleState.data = emptyStoryBibleData();
    useHistoryStore.setState({ cards: [], activeAbort: null });
    vi.clearAllMocks();
  });

  it("shows Accept into Style and does not offer manuscript Insert", () => {
    render(<HistoryCardView card={baseCard({})} />);
    expect(screen.getByRole("button", { name: /Accept into Style/i })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Insert$/i })).toBeNull();
  });

  it("Accept into Style fills overview.styleSample without inserting manuscript", () => {
    render(<HistoryCardView card={baseCard({})} />);
    fireEvent.click(screen.getByRole("button", { name: /Accept into Style/i }));
    expect(bibleState.data.overview.styleSample).toBe(
      "Wry close-third, clipped dialogue.",
    );
    expect(insertIntoEditor).not.toHaveBeenCalled();
  });
});
