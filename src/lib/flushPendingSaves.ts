/**
 * Registry of "flush pending save" hooks (manuscript editor, failed-save retry,
 * Story Bible). Callers (chapter switch, Home, blur, Cmd+S, quit) await
 * `flushAllPendingSaves()`.
 *
 * Safety contract:
 * - Each flusher is a no-op when nothing is dirty (no blind re-writes).
 * - Flushers keep unsaved text in memory (store) BEFORE awaiting the write, so
 *   a failed write never loses text; the owning store surfaces the error
 *   (toast + per-document "error" status) and retries on the next flush.
 * - `flushAllPendingSaves` never rejects: a failed save must not silently
 *   block navigation. It reports `{ ok: false }` so callers can react.
 */
type FlushFn = () => Promise<unknown>;

let manuscriptFlush: FlushFn | null = null;
let bibleFlush: FlushFn | null = null;
let retryFlush: FlushFn | null = null;

export type FlushResult = { ok: boolean; errors: unknown[] };

type PendingProbe = () => boolean;
const pendingProbes: Partial<Record<"manuscript" | "bible" | "retry", PendingProbe>> = {};

/** Cheap synchronous "is anything unsaved?" probe per source (for beforeunload). */
export function registerPendingProbe(
  key: "manuscript" | "bible" | "retry",
  fn: PendingProbe | null,
): void {
  if (fn) pendingProbes[key] = fn;
  else delete pendingProbes[key];
}

/** Unregister the manuscript probe only if `fn` is still the registered one. */
export function unregisterPendingProbe(
  key: "manuscript" | "bible" | "retry",
  fn: PendingProbe,
): void {
  if (pendingProbes[key] === fn) delete pendingProbes[key];
}

export function hasPendingSaves(): boolean {
  return Object.values(pendingProbes).some((probe) => {
    try {
      return probe?.() === true;
    } catch {
      return false;
    }
  });
}

export function registerManuscriptFlush(fn: FlushFn | null): void {
  manuscriptFlush = fn;
}

/** Clear manuscript flush only if `fn` is still the registered one (keyed remount safe). */
export function unregisterManuscriptFlush(fn: FlushFn): void {
  if (manuscriptFlush === fn) {
    manuscriptFlush = null;
  }
}

export function registerBibleFlush(fn: FlushFn | null): void {
  bibleFlush = fn;
}

/** Retry of manuscript bodies whose earlier save failed (owned by projectStore). */
export function registerRetryFlush(fn: FlushFn | null): void {
  retryFlush = fn;
}

async function runSteps(steps: (FlushFn | null)[]): Promise<FlushResult> {
  const errors: unknown[] = [];
  let ok = true;
  for (const step of steps) {
    if (!step) continue;
    try {
      const res = await step();
      if (res === false) ok = false;
    } catch (err) {
      ok = false;
      errors.push(err);
      console.error("flush pending save failed", err);
    }
  }
  return { ok, errors };
}

export async function flushPendingManuscriptSave(): Promise<FlushResult> {
  // Retry earlier failures first; a fresh failure is retried on the next flush.
  return runSteps([retryFlush, manuscriptFlush]);
}

export async function flushAllPendingSaves(): Promise<FlushResult> {
  return runSteps([retryFlush, manuscriptFlush, bibleFlush]);
}
