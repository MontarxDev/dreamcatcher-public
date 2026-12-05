import { create } from "zustand";
import { ANALYZE_LOG_PATH_HINT } from "@/domain/analyze/analyzeLog";
import { applySelectedProposal } from "@/domain/analyze/applySelectedProposal";
import { needsNameDecision } from "@/domain/analyze/mergeBibleProposal";
import {
  clearPendingProposal,
  loadPendingProposalFromStorage,
  setPendingProposal,
  takePendingProposal,
} from "@/domain/analyze/pendingProposal";
import { runAnalyzeStory } from "@/domain/analyze/runAnalyzeStory";
import type {
  AnalyzeDepth,
  AnalyzeScope,
  AnalyzeSurfaces,
  MergeTarget,
  ProjectAnalyzeProposal,
  ProposalRow,
} from "@/domain/analyze/types";
import {
  DEFAULT_ANALYZE_SURFACES_DEEP,
  DEFAULT_ANALYZE_SURFACES_QUICK,
} from "@/domain/analyze/types";
import { useHistoryStore } from "@/stores/historyStore";
import {
  closePeerOverlays,
  registerOverlayCloser,
} from "@/stores/overlayExclusive";
import { useProjectStore } from "@/stores/projectStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useShellStore } from "@/stores/shellStore";
import { toast } from "@/stores/toastStore";

export type AnalyzePhase = "idle" | "running" | "review" | "applying";

type AnalyzeState = {
  phase: AnalyzePhase;
  panelOpen: boolean;
  reviewOpen: boolean;
  scope: AnalyzeScope;
  depth: AnalyzeDepth;
  surfaces: AnalyzeSurfaces;
  documentIds: string[];
  selectionText: string;
  progressLabel: string;
  error: string | null;
  proposal: ProjectAnalyzeProposal | null;
  /** True when a proposal is stashed/ready even if not yet on the store. */
  proposalReady: boolean;
  proposalRowCount: number;
  historyCardId: string | null;
  /** Last analyze-story.log path from Tauri (or null in browser). */
  lastLogPath: string | null;
  openPanel: (opts?: {
    scope?: AnalyzeScope;
    selectionText?: string;
    documentIds?: string[];
    depth?: AnalyzeDepth;
  }) => void;
  closePanel: () => void;
  setScope: (scope: AnalyzeScope) => void;
  setDepth: (depth: AnalyzeDepth) => void;
  setSurfaces: (partial: Partial<AnalyzeSurfaces>) => void;
  setDocumentIds: (ids: string[]) => void;
  setSelectionText: (text: string) => void;
  start: (liveEditorText?: string | null) => Promise<void>;
  /**
   * Chat → Bible/Outline: extract from a chat answer (Bible incl. plot beats &
   * scenes only) and open the usual review modal. Nothing applies without review.
   */
  extractFromChat: (text: string) => Promise<void>;
  cancel: () => void;
  openReview: () => void;
  closeReview: () => void;
  setRowSelected: (proposalId: string, selected: boolean) => void;
  setTabSelected: (kinds: ProposalRow["kind"][], selected: boolean) => void;
  /** Tick creates, untick the rest (creates needing a name decision stay unticked). */
  selectCreatesOnly: (kinds: ProposalRow["kind"][]) => void;
  /**
   * Name-overlap choice for a character/location row: merge into `target`
   * (adds the proposal name as an alias) or `null` = keep as a new card.
   * Selects the row.
   */
  setRowMergeInto: (proposalId: string, target: MergeTarget | null) => void;
  apply: () => ApplyResult | null;
  reset: () => void;
};

export type ApplyResult = ReturnType<typeof applySelectedProposal>;

function scheduleAnalyzeSettle(fn: () => void): void {
  // Double rAF: let ToolBar unmount AnalyzePanel before history + proposal hydrate.
  if (typeof requestAnimationFrame === "function") {
    requestAnimationFrame(() => {
      requestAnimationFrame(fn);
    });
    return;
  }
  setTimeout(fn, 0);
}

export const useAnalyzeStore = create<AnalyzeState>((set, get) => ({
  phase: "idle",
  panelOpen: false,
  reviewOpen: false,
  scope: "document",
  depth: "quick",
  surfaces: { ...DEFAULT_ANALYZE_SURFACES_QUICK },
  documentIds: [],
  selectionText: "",
  progressLabel: "",
  error: null,
  proposal: null,
  proposalReady: false,
  proposalRowCount: 0,
  historyCardId: null,
  lastLogPath: null,

  openPanel: (opts) => {
    closePeerOverlays("analyze");
    const depth =
      opts?.depth ??
      useSettingsStore.getState().analyzeDefaultDepth ??
      "quick";
    set({
      panelOpen: true,
      phase: get().phase === "review" ? "review" : "idle",
      scope: opts?.scope ?? get().scope,
      selectionText: opts?.selectionText ?? get().selectionText,
      documentIds: opts?.documentIds ?? get().documentIds,
      depth,
      surfaces:
        depth === "deep"
          ? { ...DEFAULT_ANALYZE_SURFACES_DEEP }
          : { ...DEFAULT_ANALYZE_SURFACES_QUICK },
      error: null,
    });
    useShellStore.getState().setOpenTool("analyze");
  },

  closePanel: () => {
    set({ panelOpen: false });
    if (useShellStore.getState().openTool === "analyze") {
      useShellStore.getState().setOpenTool(null);
    }
  },

  setScope: (scope) => set({ scope }),
  setDepth: (depth) =>
    set({
      depth,
      surfaces:
        depth === "deep"
          ? { ...DEFAULT_ANALYZE_SURFACES_DEEP }
          : { ...DEFAULT_ANALYZE_SURFACES_QUICK },
    }),
  setSurfaces: (partial) =>
    set((s) => ({ surfaces: { ...s.surfaces, ...partial } })),
  setDocumentIds: (ids) => set({ documentIds: ids }),
  setSelectionText: (text) => set({ selectionText: text }),

  extractFromChat: async (text) => {
    const prev = get();
    if (prev.phase === "running") return;
    const keep = { scope: prev.scope, selectionText: prev.selectionText, surfaces: prev.surfaces };
    set({
      scope: "selection",
      selectionText: text,
      surfaces: { bible: true, style: false, canvas: false, draft: false, worldMap: false },
    });
    try {
      await get().start(null);
    } finally {
      set(keep);
    }
    if (get().phase === "review" && get().proposalReady) {
      scheduleAnalyzeSettle(() => get().openReview());
    }
  },

  start: async (liveEditorText) => {
    const state = get();
    if (state.phase === "running") return;
    clearPendingProposal();
    set({
      phase: "running",
      error: null,
      progressLabel: "Starting…",
      proposal: null,
      proposalReady: false,
      proposalRowCount: 0,
      panelOpen: true,
      reviewOpen: false,
      lastLogPath: null,
    });
    try {
      const result = await runAnalyzeStory({
        scope: state.scope,
        depth: state.depth,
        surfaces: state.surfaces,
        documentIds: state.documentIds,
        selectionText: state.selectionText,
        liveEditorText,
        onProgress: (label) => set({ progressLabel: label }),
      });
      const logHint = result.logPath ?? ANALYZE_LOG_PATH_HINT;
      const n = result.proposal.rows.length;

      // Phase 1: stash proposal off the reactive store, close Analyze popover.
      setPendingProposal(
        result.proposal,
        useProjectStore.getState().activeProjectId,
      );
      useShellStore.getState().setOpenTool(null);
      set({
        phase: "review",
        proposal: null,
        proposalReady: true,
        proposalRowCount: n,
        historyCardId: result.historyCardId,
        progressLabel: "Ready to review",
        reviewOpen: false,
        lastLogPath: result.logPath,
        panelOpen: false,
      });

      // Phase 2: after unmount/paint, finish history only — do not open review
      // in this turn (mounting the modal with finishCard caused React #185).
      scheduleAnalyzeSettle(() => {
        const s = get();
        if (s.phase !== "review" || !s.proposalReady) return;
        useHistoryStore.getState().finishCard(result.historyCardId, {
          content: result.summary,
          label: "Analyze Story • ready to review",
          clearAbort: true,
        });
        // Toast after finishCard so Review cannot race the abort-clear flush.
        toast(`Analyze ready (${n} changes) · ${logHint}`, "success", {
          ttlMs: 10000,
          action: {
            label: "Review",
            onClick: () => get().openReview(),
          },
        });
      });
    } catch (err) {
      clearPendingProposal();
      const msg =
        err instanceof Error
          ? err.name === "AbortError"
            ? "Canceled"
            : err.message
          : "Analyze failed";
      set({
        phase: "idle",
        error: msg,
        progressLabel: "",
        proposalReady: false,
        proposalRowCount: 0,
      });
      if (msg !== "Canceled") {
        toast(`${msg} · see ${ANALYZE_LOG_PATH_HINT}`, "error", {
          ttlMs: 9000,
        });
      }
    }
  },

  cancel: () => {
    clearPendingProposal();
    useHistoryStore.getState().cancelActive();
    set({
      phase: "idle",
      progressLabel: "",
      error: "Canceled",
      proposalReady: false,
      proposalRowCount: 0,
    });
  },

  openReview: () => {
    let pending = takePendingProposal();
    if (!pending) {
      pending = loadPendingProposalFromStorage(
        useProjectStore.getState().activeProjectId,
      );
      if (pending) takePendingProposal(); // clear storage once loaded into UI
    }
    if (pending) {
      set({
        proposal: pending,
        proposalReady: true,
        proposalRowCount: pending.rows.length,
        reviewOpen: true,
        phase: "review",
      });
      return;
    }
    if (get().proposal) {
      set({ reviewOpen: true, phase: "review" });
    }
  },

  closeReview: () => {
    const proposal = get().proposal;
    const projectId = useProjectStore.getState().activeProjectId;
    // Re-stash so Review again / reload still works until Apply or Reset.
    if (proposal && projectId) {
      setPendingProposal(proposal, projectId);
    }
    set({ reviewOpen: false });
  },

  setRowSelected: (proposalId, selected) =>
    set((s) => {
      if (!s.proposal) return s;
      const row = s.proposal.rows.find((r) => r.proposalId === proposalId);
      if (!row || row.selected === selected) return s;
      return {
        proposal: {
          ...s.proposal,
          rows: s.proposal.rows.map((r) =>
            r.proposalId === proposalId ? { ...r, selected } : r,
          ),
        },
      };
    }),

  setRowMergeInto: (proposalId, target) =>
    set((s) => {
      if (!s.proposal) return s;
      return {
        proposal: {
          ...s.proposal,
          rows: s.proposal.rows.map((r) =>
            r.proposalId === proposalId
              ? {
                  ...r,
                  selected: true,
                  payload: { ...(r.payload as object), mergeInto: target, mergeChosen: true },
                }
              : r,
          ),
        },
      };
    }),
  setTabSelected: (kinds, selected) =>
    set((s) => {
      if (!s.proposal) return s;
      const kindSet = new Set(kinds);
      // Select-all never ticks rows that need a name decision (overlaps
      // with no chosen target, Codex names): they'd merge or duplicate.
      const affected = (r: ProposalRow) =>
        kindSet.has(r.kind) && !(selected && needsNameDecision(r));
      const needsUpdate = s.proposal.rows.some(
        (r) => affected(r) && r.selected !== selected,
      );
      if (!needsUpdate) return s;
      return {
        proposal: {
          ...s.proposal,
          rows: s.proposal.rows.map((r) =>
            affected(r) ? { ...r, selected } : r,
          ),
        },
      };
    }),

  selectCreatesOnly: (kinds) =>
    set((s) => {
      if (!s.proposal) return s;
      const kindSet = new Set(kinds);
      return {
        proposal: {
          ...s.proposal,
          rows: s.proposal.rows.map((r) =>
            kindSet.has(r.kind)
              ? { ...r, selected: r.action === "create" && !needsNameDecision(r) }
              : r,
          ),
        },
      };
    }),

  apply: () => {
    const projectId = useProjectStore.getState().activeProjectId;
    const proposal = get().proposal;
    if (!projectId || !proposal) return null;
    set({ phase: "applying" });
    const result = applySelectedProposal(projectId, proposal);
    clearPendingProposal();
    set({
      phase: "idle",
      reviewOpen: false,
      panelOpen: false,
      proposal: null,
      proposalReady: false,
      proposalRowCount: 0,
    });
    useShellStore.getState().setOpenTool(null);
    return result;
  },

  reset: () => {
    clearPendingProposal();
    set({
      phase: "idle",
      panelOpen: false,
      reviewOpen: false,
      proposal: null,
      proposalReady: false,
      proposalRowCount: 0,
      progressLabel: "",
      error: null,
      historyCardId: null,
      lastLogPath: null,
    });
  },
}));

registerOverlayCloser("analyze", () =>
  useAnalyzeStore.getState().closePanel(),
);
