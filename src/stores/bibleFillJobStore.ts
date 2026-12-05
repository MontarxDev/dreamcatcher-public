import { create } from "zustand";
import { importProgressFraction } from "@/domain/import/importProgress";

/**
 * One whole-book Story Bible fill at a time per project (tester round,
 * item 2). The import's first fill, the "Fill from my story" button and the
 * cleanup follow-up all go through here, so a second full analyze can never
 * start while one is running (the StormView log showed two overlapping runs),
 * and every screen can show the same live progress.
 */
type BibleFillJob = {
  projectId: string | null;
  label: string;
  fraction: number | null;
  startedAt: number | null;
};

/** 0–1 within the fill itself (the import bar's 0.33–0.96 stretch). */
export function fillFraction(label: string): number | null {
  if (/^Appl(y|ied)/i.test(label)) return 0.98;
  const f = importProgressFraction("analyzing", label);
  if (f == null || f <= 0.33) return null;
  return Math.min(1, (f - 0.33) / 0.6);
}

type BibleFillJobState = BibleFillJob & {
  report: (label: string) => void;
};

let current: { projectId: string; promise: Promise<unknown> } | null = null;

const IDLE: BibleFillJob = { projectId: null, label: "", fraction: null, startedAt: null };

export const useBibleFillJobStore = create<BibleFillJobState>((set) => ({
  ...IDLE,
  report: (label) => set({ label, fraction: fillFraction(label) }),
}));

export function bibleFillRunning(projectId: string): boolean {
  return current?.projectId === projectId;
}

/** Resolves when the running fill for this project (if any) has finished. */
export async function waitForBibleFill(projectId: string): Promise<void> {
  if (current?.projectId !== projectId) return;
  await current.promise.catch(() => undefined);
}

/**
 * Run `job` as the project's fill. Returns `{ busy: true }` without running
 * anything when a fill for the same project is already going.
 */
export async function runBibleFillJob<T>(
  projectId: string,
  job: (report: (label: string) => void) => Promise<T>,
): Promise<{ busy: true } | { busy: false; value: T }> {
  if (current?.projectId === projectId) return { busy: true };
  const report = (label: string) => useBibleFillJobStore.getState().report(label);
  useBibleFillJobStore.setState({
    projectId,
    label: "Starting the Story Bible fill…",
    fraction: null,
    startedAt: Date.now(),
  });
  const promise = job(report);
  const mine = { projectId, promise };
  current = mine;
  try {
    return { busy: false, value: await promise };
  } finally {
    if (current === mine) {
      current = null;
      useBibleFillJobStore.setState({ ...IDLE });
    }
  }
}
