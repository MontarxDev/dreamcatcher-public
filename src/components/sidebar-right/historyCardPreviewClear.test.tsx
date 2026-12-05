/** @vitest-environment happy-dom */
/**
 * Clear preview tells the truth, and the card follows the one shared Preview
 * (rewritePreviewStore): when the app closes it (chapter left, reload, the
 * original edited) the card says so; the original was never touched.
 */
import { cardAction, clickCardAction } from "./historyCardTestUtils";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HistoryCard } from "@/domain/history/types";
import { resetLiveCardRanges } from "@/domain/history/rangeTracker";
import { useHistoryStore } from "@/stores/historyStore";
import { useProjectStore } from "@/stores/projectStore";
import {
  notePreviewCleared,
  notePreviewClosed,
  notePreviewShown,
  useRewritePreviewStore,
} from "@/stores/rewritePreviewStore";

type ClearResult = "cleared" | "none";
const clearRewritePreview = vi.fn((): ClearResult => "cleared");
const previewRewriteInEditor = vi.fn(
  (_f: number, _t: number, _b: string, _a: string, _o?: string | null) => true,
);
let previewActive = false;

vi.mock("@/lib/editorRegistry", () => ({
  clearRewritePreview: () => {
    previewActive = false;
    notePreviewCleared();
    return clearRewritePreview();
  },
  copyText: async () => undefined,
  getActiveEditorDocumentId: () => "d1",
  getEditorRangeText: () => "the old blade",
  findUniqueSnippetRange: () => null,
  resolveHistoryAnchor: (f: number, t: number) => ({ ok: true, from: f, to: t, moved: false }),
  insertAfterRange: () => true,
  insertBeforeRange: () => null,
  insertImageIntoEditor: () => true,
  insertIntoEditor: () => true,
  isRewritePreviewActive: () => previewActive,
  previewRewriteInEditor: (f: number, t: number, b: string, a: string, o?: string | null) => {
    previewActive = true;
    notePreviewShown(o ?? null);
    return previewRewriteInEditor(f, t, b, a, o);
  },
  replaceRangeInEditor: () => true,
}));

import { HistoryCardView } from "@/components/sidebar-right/HistoryCardView";

const CARD: HistoryCard = {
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
};

function click(name: RegExp | string) {
  clickCardAction(name);
}

beforeEach(() => {
  resetLiveCardRanges();
  previewActive = false;
  useRewritePreviewStore.setState({ ownerId: null, notice: null });
  useProjectStore.setState({ activeDocumentId: "d1" });
  useHistoryStore.setState({ cards: [CARD], activeAbort: null });
  render(<HistoryCardView card={CARD} />);
});
afterEach(() => {
  cleanup();
  useHistoryStore.setState({ cards: [], activeAbort: null });
  vi.clearAllMocks();
});

describe("HistoryCardView — Clear preview", () => {
  it("Preview then Clear preview: says Preview cleared", () => {
    click("Preview");
    expect(previewRewriteInEditor).toHaveBeenCalledWith(10, 30, "the old blade", "New words", "card-1");
    expect(useRewritePreviewStore.getState().ownerId).toBe("card-1");
    click("Clear preview");
    expect(screen.getByText("Preview cleared")).toBeTruthy();
    expect(cardAction("Preview")).toBeTruthy();
  });

  it("Preview already ended (it closed on its own): says so instead of 'cleared'", () => {
    click("Preview");
    clearRewritePreview.mockReturnValueOnce("none");
    click("Clear preview");
    expect(screen.getByText("Preview already closed")).toBeTruthy();
    expect(screen.queryByText("Preview cleared")).toBeNull();
  });

  it("the app closed it (chapter left): the card says the Preview was closed, original kept", () => {
    click("Preview");
    act(() => notePreviewClosed("chapter-closed", "card-1"));
    expect(
      screen.getByText("Preview closed when you left the chapter — original kept"),
    ).toBeTruthy();
    expect(cardAction("Preview")).toBeTruthy();
  });

  it("the original was edited / the chapter reloaded: says so", () => {
    click("Preview");
    act(() => notePreviewClosed("source-changed", "card-1"));
    expect(screen.getByText("Preview closed — the original text was edited")).toBeTruthy();
    click("Preview");
    act(() => notePreviewClosed("reloaded", "card-1"));
    expect(screen.getByText("Preview closed — the chapter was reloaded")).toBeTruthy();
  });

  it("an old notice is not replayed when the card mounts again later (e.g. History reopened)", () => {
    act(() => notePreviewShown("card-1"));
    act(() => notePreviewClosed("chapter-closed", "card-1"));
    cleanup();
    const n = useRewritePreviewStore.getState().notice!;
    useRewritePreviewStore.setState({ notice: { ...n, at: Date.now() - 60_000 } });
    render(<HistoryCardView card={CARD} />);
    expect(screen.queryByText(/Preview closed/)).toBeNull();
  });

  it("another card's Preview: this card shows Preview, and a notice for it isn't shown here", () => {
    act(() => notePreviewShown("card-other"));
    expect(cardAction("Preview")).toBeTruthy();
    act(() => notePreviewClosed("chapter-closed", "card-other"));
    expect(screen.queryByText(/Preview closed/)).toBeNull();
  });

  it("clicking Preview while another card previews switches to this card in one click", () => {
    act(() => notePreviewShown("card-other"));
    previewActive = true;
    click("Preview");
    expect(previewRewriteInEditor).toHaveBeenCalledTimes(1);
    expect(useRewritePreviewStore.getState().ownerId).toBe("card-1");
    expect(cardAction("Clear preview")).toBeTruthy();
  });
});
