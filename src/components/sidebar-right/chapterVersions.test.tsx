/** @vitest-environment happy-dom */
import { cardAction } from "./historyCardTestUtils";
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
  getEditorForDocument: () => null,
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
import { waitFor } from "@testing-library/react";
import { ChapterVersionsModal } from "@/components/sidebar-right/ChapterVersionsModal";
import { chapterDiff, diffStats } from "@/domain/snapshots/chapterDiff";
import { listSnapshots, resetSnapshotStoreForTests } from "@/domain/snapshots/chapterSnapshots";
import { useProjectStore } from "@/stores/projectStore";
import { useVersionsStore } from "@/stores/versionsStore";
import { useToastStore } from "@/stores/toastStore";

vi.mock("@/lib/flushPendingSaves", async (orig) => ({ ...(await orig<typeof import("@/lib/flushPendingSaves")>()), flushPendingManuscriptSave: async () => ({ ok: true }) }));

describe("chapter snapshots + compare", () => {
  afterEach(() => {
    cleanup();
    useHistoryStore.setState({ cards: [], activeAbort: null });
    useVersionsStore.setState({ documentId: null, snapshotId: null });
    vi.clearAllMocks();
  });

  it("chapterDiff: paragraph LCS with word diff inside changed paragraphs", () => {
    const d = chapterDiff("A one.\n\nB two three.\n\nC.", "A one.\n\nB two four.\n\nC.\n\nD new.");
    expect(d.map((p) => p.kind)).toEqual(["same", "change", "same", "add"]);
    expect(diffStats(d)).toEqual({ added: 3, removed: 1 });
  });

  it("Replace saves a snapshot first; toast offers Compare; card Versions opens the diff; Restore puts it back", async () => {
    resetSnapshotStoreForTests();
    useProjectStore.setState({
      activeProjectId: "proj-1",
      activeDocumentId: "doc-1",
      unsavedBodies: {},
      documents: [{ id: "doc-1", projectId: "proj-1", title: "Ch 1", kind: "document", body: "<p>Original window text and more.</p>", sortOrder: 0, createdAt: "", updatedAt: "" }],
      setDocumentBodyLocal: (id: string, body: string) =>
        useProjectStore.setState((s) => ({ documents: s.documents.map((d) => (d.id === id ? { ...d, body } : d)) })),
      persistDocumentBody: async () => true,
    } as never);
    const card = baseCard({ sourceFrom: 10, sourceTo: 50, beforeSnippet: "Original window text" });
    getEditorRangeText.mockReturnValue("Original window text");
    useHistoryStore.setState({ cards: [card], activeAbort: null });
    const { rerender } = render(<><HistoryCardView card={card} /><ChapterVersionsModal /></>);
    act(() => void fireEvent.click(cardAction(/Replace/i)!));
    expect(replaceRangeInEditor).toHaveBeenCalled();
    await waitFor(async () => expect((await listSnapshots("proj-1", "doc-1")).length).toBe(1));
    await waitFor(() => expect(useToastStore.getState().toasts.some((t) => t.message === "Snapshot saved")).toBe(true));

    // The chapter changes after the replace.
    useProjectStore.getState().setDocumentBodyLocal("doc-1", "<p>Rewritten window text and more.</p>");
    const updated = useHistoryStore.getState().cards[0]!;
    expect(updated.snapshotId).toBeTruthy();
    rerender(<><HistoryCardView card={updated} /><ChapterVersionsModal /></>);
    fireEvent.click(screen.getByText(/Snapshot before this replace/));
    await waitFor(() => expect(screen.getByTestId("versions-stats").textContent).toMatch(/1 word added, 1 removed/));
    fireEvent.click(screen.getByRole("button", { name: "Restore this version" }));
    await waitFor(() => expect(useProjectStore.getState().documents[0]!.body).toContain("Original window text"));
  });
});
