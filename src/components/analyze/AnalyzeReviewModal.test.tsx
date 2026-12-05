/** @vitest-environment happy-dom */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AnalyzeReviewModal } from "@/components/analyze/AnalyzeReviewModal";
import type { ProposalRow, ProjectAnalyzeProposal } from "@/domain/analyze/types";
import { DEFAULT_ANALYZE_SURFACES_DEEP } from "@/domain/analyze/types";
import { useAnalyzeStore } from "@/stores/analyzeStore";

function makeRows(n: number): ProposalRow[] {
  return Array.from({ length: n }, (_, i) => ({
    proposalId: `row-${i}`,
    kind: i % 2 === 0 ? "keyDetail" : "overviewField",
    title: `Item ${i}`,
    summary: `create · new: ${"word ".repeat(40)} ${i}`,
    action: "create" as const,
    selected: true,
    payload: { i },
  }));
}

describe("AnalyzeReviewModal", () => {
  afterEach(() => {
    cleanup();
    useAnalyzeStore.getState().reset();
  });

  it("renders many proposal rows without max update depth", () => {
    const proposal: ProjectAnalyzeProposal = {
      rows: makeRows(83),
      depth: "deep",
      surfaces: { ...DEFAULT_ANALYZE_SURFACES_DEEP },
    };
    useAnalyzeStore.setState({
      reviewOpen: true,
      proposal,
      phase: "review",
    });

    render(<AnalyzeReviewModal />);
    expect(screen.getByText("Review Analyze proposals")).toBeTruthy();
    expect(screen.getByText(/83 selected/)).toBeTruthy();
  });
});

import { fireEvent } from "@testing-library/react";

describe("AnalyzeReviewModal merge suggestions", () => {
  afterEach(() => {
    cleanup();
    useAnalyzeStore.getState().reset();
  });

  it("offers 'merge into' choices and 'keep as new' for overlapping names", () => {
    const row: ProposalRow = {
      proposalId: "char:mara",
      kind: "character",
      title: "Mara",
      summary: "overlaps “Mara Voss”, “Mara Kell”",
      action: "merge",
      selected: false,
      payload: {
        name: "Mara",
        aliases: [],
        role: "Supporting",
        species: "",
        humanoidForm: null,
        personality: "",
        appearance: "",
        relationships: [],
        mergeCandidates: [
          { id: "c1", name: "Mara Voss" },
          { id: "c2", name: "Mara Kell" },
        ],
        mergeInto: null,
      },
    };
    useAnalyzeStore.setState({
      reviewOpen: true,
      phase: "review",
      proposal: { rows: [row], depth: "deep", surfaces: { ...DEFAULT_ANALYZE_SURFACES_DEEP } },
    });
    render(<AnalyzeReviewModal />);
    fireEvent.click(screen.getByText("Characters"));
    fireEvent.click(screen.getByLabelText(/Merge into Mara Kell/));
    let r = useAnalyzeStore.getState().proposal!.rows[0]!;
    expect(r.selected).toBe(true);
    expect((r.payload as { mergeInto: unknown }).mergeInto).toEqual({ id: "c2", name: "Mara Kell" });
    fireEvent.click(screen.getByLabelText(/Keep as a new card/));
    r = useAnalyzeStore.getState().proposal!.rows[0]!;
    expect((r.payload as { mergeInto: unknown }).mergeInto).toBeNull();
    expect(r.selected).toBe(true);
    // Dark themes: the choices carry theme ink explicitly (not inherited).
    expect(screen.getByLabelText(/Keep as a new card/).closest("fieldset")!.className).toContain(
      "text-[var(--dc-ink)]",
    );
  });
});

import { proposalSubtitle } from "@/components/analyze/AnalyzeReviewModal";

describe("AnalyzeReviewModal row subtitle shows the action once", () => {
  afterEach(() => {
    cleanup();
    useAnalyzeStore.getState().reset();
  });

  it("strips a summary's own leading action word", () => {
    expect(proposalSubtitle({ action: "update", summary: "update · new: Southern Gothic." })).toBe(
      "update · new: Southern Gothic.",
    );
    expect(proposalSubtitle({ action: "create", summary: "create · new: x" })).toBe("create · new: x");
    expect(proposalSubtitle({ action: "update", summary: "update scene fields" })).toBe(
      "update · scene fields",
    );
    expect(proposalSubtitle({ action: "create", summary: "new scene" })).toBe("create · new scene");
    expect(proposalSubtitle({ action: "create", summary: "creature card" })).toBe(
      "create · creature card",
    );
    expect(proposalSubtitle({ action: "merge", summary: "" })).toBe("merge");
  });

  it("renders 'update · new: …' (not 'update · update · new: …') in the dialog", () => {
    const rows: ProposalRow[] = [
      {
        proposalId: "ov:genre",
        kind: "overviewField",
        title: "Genre",
        summary: "update · new: Southern Gothic lake-town story.",
        action: "update",
        selected: true,
        payload: {},
      },
      {
        proposalId: "kd:vortex",
        kind: "keyDetail",
        title: "Key detail: the vortex engine",
        summary: "new: Southern Gothic lake-town story.",
        action: "create",
        selected: false,
        payload: {},
      },
    ];
    useAnalyzeStore.setState({
      reviewOpen: true,
      phase: "review",
      proposal: { rows, depth: "deep", surfaces: { ...DEFAULT_ANALYZE_SURFACES_DEEP } },
    });
    render(<AnalyzeReviewModal />);
    expect(screen.getByText("update · new: Southern Gothic lake-town story.")).toBeTruthy();
    expect(screen.getByText("create · new: Southern Gothic lake-town story.")).toBeTruthy();
    expect(screen.queryByText(/update · update|create · create/)).toBeNull();
  });
});
