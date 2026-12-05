import { create } from "zustand";
import type { ChapterScanSummary, ScanCounts } from "@/domain/bibleScan/planScan";

/**
 * Why the engine (or its AI tier) is not running right now.
 * Whole engine: `user` (paused by you), `bible_off`, `mode_off`.
 * AI tier only (the local tier keeps going): the rest.
 */
export type ScanAiReason =
  | "mode_local"
  | "import_hold"
  | "offline"
  | "no_key"
  | "breaker"
  | "ollama_off"
  | "budget"
  | "queue_full";

export type ScanEngineState =
  /** Setting off / Bible off / no project. */
  | "off"
  /** Warm-up after opening a project. */
  | "starting"
  | "scanning"
  /** Paused by you (per project). */
  | "paused"
  /** Nothing to do right now (up to date, or waiting on the AI tier). */
  | "idle";

export type ScanEvent = {
  at: string;
  docId: string;
  title: string;
  part: number;
  parts: number;
  tier: "ai" | "local";
  outcome: "ai" | "local" | "failed" | "skipped";
  added: number;
  queued: number;
  model?: string | null;
};

export type BibleScanStatus = {
  projectId: string | null;
  state: ScanEngineState;
  /** AI tier paused (local tier continues). */
  aiReason: ScanAiReason | null;
  /** Part being checked right now. */
  current: {
    docId: string;
    title: string;
    part: number;
    parts: number;
    tier: "ai" | "local";
  } | null;
  counts: ScanCounts;
  chapters: ChapterScanSummary[];
  today: {
    day: string;
    aiCalls: number;
    cap: number;
    estIn: number;
    estOut: number;
    autoCreates: number;
    autoCap: number;
  };
  /** Pending review items of this project (for the pause-at-N wording). */
  reviewPending: number;
  reviewPauseAt: number;
  /** Model the next background AI check would use (honest label). */
  modelLabel: string | null;
  /** Epoch ms when the warm-up ends (state "starting"). */
  startsAt: number | null;
  /** Parts waiting for the AI gap / a foreground call. */
  aiWaiting: boolean;
  recent: ScanEvent[];
};

export const EMPTY_COUNTS: ScanCounts = {
  chapters: 0,
  hidden: 0,
  empty: 0,
  upToDate: 0,
  localOnly: 0,
  waiting: 0,
  failed: 0,
  aiOwedParts: 0,
};

export const INITIAL_SCAN_STATUS: BibleScanStatus = {
  projectId: null,
  state: "off",
  aiReason: null,
  current: null,
  counts: EMPTY_COUNTS,
  chapters: [],
  today: { day: "", aiCalls: 0, cap: 30, estIn: 0, estOut: 0, autoCreates: 0, autoCap: 20 },
  reviewPending: 0,
  reviewPauseAt: 50,
  modelLabel: null,
  startsAt: null,
  aiWaiting: false,
  recent: [],
};

type Store = BibleScanStatus & {
  /** Story Bible → Background sync section open (the chip opens it). UI only. */
  panelOpen: boolean;
  setPanelOpen: (open: boolean) => void;
  patch: (p: Partial<BibleScanStatus>) => void;
  pushEvent: (e: ScanEvent) => void;
  reset: () => void;
};

/** Background Bible sync status (memory only; the engine is the writer). */
export const useBibleScanStore = create<Store>()((set) => ({
  ...INITIAL_SCAN_STATUS,
  panelOpen: false,
  setPanelOpen: (open) => set({ panelOpen: open }),
  patch: (p) => set(p),
  pushEvent: (e) => set((s) => ({ recent: [e, ...s.recent].slice(0, 20) })),
  reset: () => set({ ...INITIAL_SCAN_STATUS }),
}));
