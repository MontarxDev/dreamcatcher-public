/** @vitest-environment happy-dom */
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AnalyzePanel } from "@/components/analyze/AnalyzePanel";
import { AnalyzeReviewModal } from "@/components/analyze/AnalyzeReviewModal";
import { ToastHost } from "@/components/shell/ToastHost";
import { HistoryCardView } from "@/components/sidebar-right/HistoryCardView";
import {
  clearPendingProposal,
  peekPendingProposal,
  setPendingProposal,
} from "@/domain/analyze/pendingProposal";
import type { ProposalRow, ProjectAnalyzeProposal } from "@/domain/analyze/types";
import { DEFAULT_ANALYZE_SURFACES_DEEP } from "@/domain/analyze/types";
import { useAnalyzeStore } from "@/stores/analyzeStore";
import { useHistoryStore } from "@/stores/historyStore";
import { useShellStore } from "@/stores/shellStore";
import { useToastStore } from "@/stores/toastStore";

function makeRows(n: number): ProposalRow[] {
  return Array.from({ length: n }, (_, i) => ({
    proposalId: `char:name#${i}`,
    kind: i % 3 === 0 ? "character" : i % 3 === 1 ? "location" : "keyDetail",
    title: `Item ${i}`,
    summary: `create · new: ${"detail ".repeat(20)} ${i}`,
    action: "create" as const,
    selected: true,
    payload: { i },
  }));
}

function flushFrames(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => resolve());
    });
  });
}

describe("analyze completion storm", () => {
  afterEach(() => {
    cleanup();
    clearPendingProposal();
    useAnalyzeStore.getState().reset();
    useHistoryStore.setState({ cards: [], activeAbort: null });
    useShellStore.setState({ openTool: null });
    useToastStore.setState({ toasts: [] });
  });

  it("settles history without opening review, then openReview alone mounts modal", async () => {
    const proposal: ProjectAnalyzeProposal = {
      rows: makeRows(83),
      depth: "deep",
      surfaces: { ...DEFAULT_ANALYZE_SURFACES_DEEP },
    };

    const cardId = useHistoryStore.getState().addPending({
      projectId: "p1",
      tool: "analyze",
      label: "Analyze Story • Pass A",
      promptSummary: "test",
    });
    const controller = new AbortController();
    useHistoryStore.getState().setAbort(controller);

    useShellStore.getState().setOpenTool("analyze");
    useAnalyzeStore.setState({
      phase: "running",
      panelOpen: true,
      reviewOpen: false,
      proposal: null,
      proposalReady: false,
      proposalRowCount: 0,
      historyCardId: cardId,
      progressLabel: "Working…",
    });

    function Shell() {
      const open = useShellStore((s) => s.openTool === "analyze");
      const card = useHistoryStore((s) =>
        s.cards.find((c) => c.id === cardId),
      );
      return (
        <>
          {open && <AnalyzePanel />}
          <AnalyzeReviewModal />
          <ToastHost />
          {card && <HistoryCardView card={card} />}
        </>
      );
    }

    render(<Shell />);
    expect(screen.queryByText("Review Analyze proposals")).toBeNull();

    // Phase 1 — stash + close (no large proposal on store)
    await act(async () => {
      setPendingProposal(proposal);
      useShellStore.getState().setOpenTool(null);
      useAnalyzeStore.setState({
        phase: "review",
        proposal: null,
        proposalReady: true,
        proposalRowCount: 83,
        historyCardId: cardId,
        progressLabel: "Ready to review",
        reviewOpen: false,
        panelOpen: false,
      });
    });

    expect(useAnalyzeStore.getState().proposal).toBeNull();
    expect(screen.queryByText("Review Analyze proposals")).toBeNull();

    // Phase 2 — finishCard only (no openReview)
    await act(async () => {
      useHistoryStore.getState().finishCard(cardId, {
        content: "Proposal: 83 change(s).",
        label: "Analyze Story • ready to review",
        clearAbort: true,
      });
      await flushFrames();
    });

    expect(useAnalyzeStore.getState().reviewOpen).toBe(false);
    expect(useAnalyzeStore.getState().proposal).toBeNull();
    expect(peekPendingProposal()).toBe(proposal);
    expect(screen.queryByText("Review Analyze proposals")).toBeNull();

    // Phase 3 — user gesture openReview alone
    await act(async () => {
      useAnalyzeStore.getState().openReview();
    });

    expect(useAnalyzeStore.getState().proposal?.rows.length).toBe(83);
    expect(useAnalyzeStore.getState().reviewOpen).toBe(true);
    expect(screen.getByText("Review Analyze proposals")).toBeTruthy();
    expect(screen.getByText(/83 selected/)).toBeTruthy();
  });
});
