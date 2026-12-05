/** @vitest-environment happy-dom */
/**
 * Analyze Story cards hold a stats summary, not prose: the card must lead with
 * Review and never offer a manuscript Insert (it pasted "Proposal: 59 changes…"
 * into the chapter).
 */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { HistoryCard } from "@/domain/history/types";
import { useHistoryStore } from "@/stores/historyStore";
import { hasCardAction } from "./historyCardTestUtils";

vi.mock("@/lib/editorRegistry", () => ({
  clearRewritePreview: () => undefined,
  copyText: async () => undefined,
  getEditorRangeText: () => null,
  findUniqueSnippetRange: () => null,
  resolveHistoryAnchor: () => ({ ok: false, reason: "missing" }),
  insertAfterRange: () => true,
  insertImageIntoEditor: () => true,
  insertIntoEditor: () => true,
  isRewritePreviewActive: () => false,
  previewRewriteInEditor: () => true,
  replaceRangeInEditor: () => true,
}));

import { HistoryCardView } from "@/components/sidebar-right/HistoryCardView";

const analyzeCard: HistoryCard = {
  id: "a1",
  projectId: "p1",
  tool: "analyze",
  label: "Analyze Story • ready to review",
  promptSummary: "quick · 1 chapter(s)",
  content: "Analyzed 235 words across 1 chapter(s).\nProposal: 59 change(s).",
  status: "complete",
  chiclets: [],
  removedChicletIds: [],
  createdAt: new Date().toISOString(),
} as HistoryCard;

afterEach(() => {
  cleanup();
  useHistoryStore.setState({ cards: [], activeAbort: null });
});

describe("HistoryCardView — Analyze card", () => {
  it("offers Review again and no manuscript Insert / Replace", () => {
    useHistoryStore.setState({ cards: [analyzeCard], activeAbort: null });
    render(<HistoryCardView card={analyzeCard} />);
    expect(hasCardAction(/Review again/i)).toBe(true);
    expect(hasCardAction(/^Insert$/i)).toBe(false);
    expect(hasCardAction(/^Replace$/i)).toBe(false);
    expect(screen.getByText(/Proposal: 59 change/)).toBeTruthy();
  });
});
