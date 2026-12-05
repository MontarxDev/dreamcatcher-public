import { markTailCoverage } from "@/domain/bibleScan/coverage";
import { engineAiCallInFlight, waitForEngineAiCall } from "@/domain/bibleScan/flight";
import { canUseAi } from "@/ai/canUseAi";
import { runChapterBibleSync } from "@/domain/bibleSync/chapterSync";
import {
  chapterSyncHash,
  chapterSyncPlain,
} from "@/domain/bibleSync/chapterSyncText";
import { hashChapterContent } from "@/domain/bibleSync/contentHash";
import {
  __forgetIdleGateMemoryForTests,
  __resetIdleSyncGateForTests,
  idleSyncGate,
  noteIdleBaseline,
  rememberSyncedTail,
} from "@/domain/bibleSync/idleSyncGate";
import {
  loadIdleDocState,
  saveIdleDocState,
} from "@/domain/bibleSync/idleSyncPersist";
import {
  forgetPendingQuiet,
  loadPendingQuiet,
  pendingQuietFor,
  savePendingQuiet,
} from "@/domain/bibleSync/idlePendingPersist";
import { isExcludedFromAi } from "@/domain/projects/excludeFromAi";
import { useBibleStore } from "@/stores/bibleStore";
import { isProjectNavigating, useProjectStore } from "@/stores/projectStore";
import { useSettingsStore } from "@/stores/settingsStore";

/** Quiet sync fires this long after the last edit on the active chapter. */
export const IDLE_BIBLE_SYNC_MS = 45_000;

/**
 * Minimum time between AI calls for one document from the idle path. A manual
 * run is never held back, but it does start the interval.
 */
export const IDLE_MIN_AI_INTERVAL_MS = 10 * 60_000;

/**
 * Content hash at the last completed sync the AI answered, per document.
 * Memory cache over idleSyncPersist, so a restart keeps it.
 */
export const lastSyncHashByDocId = new Map<string, string>();
/** Epoch ms of the doc's last AI request (memory cache over storage). */
const lastAiAtByDocId = new Map<string, number>();

export function getLastSyncHash(docId: string): string | null {
  const mem = lastSyncHashByDocId.get(docId);
  if (mem) return mem;
  const stored = loadIdleDocState(docId)?.hash;
  if (typeof stored !== "string" || !stored) return null;
  lastSyncHashByDocId.set(docId, stored);
  return stored;
}

export function rememberSyncHash(
  docId: string,
  hash: string,
  projectId?: string | null,
): void {
  lastSyncHashByDocId.set(docId, hash);
  saveIdleDocState(docId, { hash, projectId });
}

function lastAiAt(docId: string): number | null {
  const mem = lastAiAtByDocId.get(docId);
  if (mem !== undefined) return mem;
  const stored = loadIdleDocState(docId)?.lastAiAt;
  if (typeof stored !== "number" || !Number.isFinite(stored)) return null;
  lastAiAtByDocId.set(docId, stored);
  return stored;
}

function rememberAiCall(docId: string, at: number, projectId?: string | null): void {
  lastAiAtByDocId.set(docId, at);
  saveIdleDocState(docId, { lastAiAt: at, projectId });
}

/** Ms until the idle path may call the AI for `docId` again (0 = now). */
export function idleSyncDeferMs(docId: string, now = Date.now()): number {
  const last = lastAiAt(docId);
  if (last === null) return 0;
  // A clock that went backwards shouldn't lock the doc out.
  if (now < last) return 0;
  return Math.max(0, last + IDLE_MIN_AI_INTERVAL_MS - now);
}

export function shouldSkipIdleSync(opts: {
  hash: string;
  lastHash?: string | null;
  quietEnabled: boolean;
  projectOpen: boolean;
  canAi: boolean;
}): boolean {
  if (!opts.quietEnabled) return true;
  if (!opts.projectOpen) return true;
  if (!opts.canAi) return true;
  if (opts.lastHash && opts.lastHash === opts.hash) return true;
  return false;
}

// ── Single-flight per document (shared by idle + manual) ────────────────────

type SyncOpts = Parameters<typeof runChapterBibleSync>[0];
type SyncResult = Awaited<ReturnType<typeof runChapterBibleSync>>;

export type ChapterSyncOutcome =
  | { status: "synced"; result: SyncResult }
  /** `result` is set when the run finished but was stopped before applying (usage accounting). */
  | { status: "aborted"; result?: SyncResult }
  | { status: "busy" }
  | { status: "error"; error: unknown };

type InFlight = {
  manual: boolean;
  controller: AbortController;
  promise: Promise<ChapterSyncOutcome>;
};

const inFlightByDocId = new Map<string, InFlight>();
const inFlightListeners = new Set<() => void>();

function setInFlight(docId: string, run: InFlight): void {
  inFlightByDocId.set(docId, run);
  for (const l of inFlightListeners) l();
}

function clearInFlight(docId: string): void {
  if (!inFlightByDocId.delete(docId)) return;
  for (const l of inFlightListeners) l();
}

export function isBibleSyncInFlight(docId: string): boolean {
  return inFlightByDocId.has(docId);
}

/** Any chapter sync (idle, manual or background part) is running. */
export function anyBibleSyncInFlight(): boolean {
  return inFlightByDocId.size > 0;
}

/** A manual (button) run of `docId` is in flight — every Update button spins. */
export function isManualBibleSyncInFlight(docId: string | null | undefined): boolean {
  return Boolean(docId && inFlightByDocId.get(docId)?.manual);
}

/** Subscribe to in-flight changes (for useSyncExternalStore). */
export function subscribeBibleSyncInFlight(listener: () => void): () => void {
  inFlightListeners.add(listener);
  return () => {
    inFlightListeners.delete(listener);
  };
}

/** Resolves once the doc's in-flight run (if any) settles. Never rejects. */
export function waitForBibleSyncRun(docId: string): Promise<void> {
  const current = inFlightByDocId.get(docId);
  if (!current) return Promise.resolve();
  return current.promise.then(
    () => undefined,
    () => undefined,
  );
}

function docSyncable(docId: string): boolean {
  const doc = useProjectStore.getState().documents.find((d) => d.id === docId);
  return Boolean(doc && !doc.deletedAt && !isExcludedFromAi(doc));
}

function startRun(opts: SyncOpts): Promise<ChapterSyncOutcome> {
  const controller = new AbortController();
  const outer = opts.signal;
  const onOuterAbort = () => controller.abort();
  if (outer?.aborted) controller.abort();
  else outer?.addEventListener("abort", onOuterAbort, { once: true });

  const body = opts.bodyPlain ?? opts.bodyHtmlOrPlain ?? "";
  // M1: hash the same capped tail the AI sees, so edits outside it don't
  // count as a change.
  const hash = chapterSyncHash(body);
  const startProjectId = useBibleStore.getState().projectId;

  // Assigned below; the async body only reads it after its first await.
  let promise: Promise<ChapterSyncOutcome> | undefined = undefined;
  promise = (async (): Promise<ChapterSyncOutcome> => {
    try {
      const result = await runChapterBibleSync({
        ...opts,
        signal: controller.signal,
      });
      // Background parts (plainChunk) keep their own state (bibleScan rows):
      // they never touch the idle path's per-chapter interval / hash / tail.
      const part = opts.plainChunk !== undefined;
      // Any AI request counts toward the idle interval (even a failed one).
      if (result.aiCalled && !part) rememberAiCall(opts.documentId, Date.now(), startProjectId);
      const live = useBibleStore.getState();
      if (
        controller.signal.aborted ||
        live.projectId !== startProjectId ||
        live.enabled === false
      ) {
        return { status: "aborted", result };
      }
      // A gated no-op (doc missing/deleted/excluded) isn't a sync of this text.
      if (!docSyncable(opts.documentId) || opts.excludeFromAi) {
        return { status: "synced", result };
      }
      // Only a completed run the AI answered marks this text as synced
      // (hash + gate snapshot); heuristic-only or failed runs stay retryable.
      if (result.aiAnswered && !part) {
        rememberSyncHash(opts.documentId, hash, startProjectId);
        rememberSyncedTail(opts.documentId, chapterSyncPlain(body), startProjectId);
        // The background engine needn't pay again for the parts this run saw.
        void markTailCoverage({
          projectId: startProjectId,
          documentId: opts.documentId,
          bodyHtmlOrPlain: body,
          model: result.model ?? null,
        });
      }
      return { status: "synced", result };
    } catch (error) {
      if (controller.signal.aborted) return { status: "aborted" };
      return { status: "error", error };
    } finally {
      outer?.removeEventListener("abort", onOuterAbort);
      if (inFlightByDocId.get(opts.documentId)?.promise === promise) {
        clearInFlight(opts.documentId);
      }
    }
  })();
  setInFlight(opts.documentId, {
    manual: opts.manual,
    controller,
    promise,
  });
  return promise;
}

/**
 * Runs {@link runChapterBibleSync} with at most one run per document:
 * - idle while anything is in flight for the doc → `busy` (no call)
 * - manual while a manual run is in flight → shares that run
 * - manual while an idle run is in flight → aborts the idle run, then runs
 * The doc's content hash is recorded only after a completed, non-aborted run
 * (same project, Bible still on), so idle skips text a manual run just synced.
 */
export async function runChapterBibleSyncSingleFlight(
  opts: SyncOpts,
): Promise<ChapterSyncOutcome> {
  const current = inFlightByDocId.get(opts.documentId);
  if (current) {
    if (!opts.manual) return { status: "busy" };
    if (current.manual) return current.promise;
    current.controller.abort();
    // Register the manual run synchronously so nothing slips in meanwhile.
    const waitThenRun = current.promise
      .catch(() => undefined)
      .then(() => {
        clearInFlight(opts.documentId);
        return startRun(opts);
      });
    setInFlight(opts.documentId, {
      manual: true,
      // Placeholder: nothing listens to this controller. It only fills the
      // slot while the aborted idle run winds down; the real manual run
      // registers its own controller in startRun. A manual run is never
      // aborted by idle, so nobody needs to abort this one.
      controller: new AbortController(),
      promise: waitThenRun,
    });
    return waitThenRun;
  }
  return startRun(opts);
}

// ── Idle run ────────────────────────────────────────────────────────────────

export type IdleSyncStatus =
  | "synced"
  | "skipped"
  | "aborted"
  | "busy"
  | "error"
  /** Worth syncing, but the doc's AI interval hasn't elapsed (see idleSyncDeferMs). */
  | "deferred";

/**
 * One quiet, chapter-scoped sync of `documentId`. Silent (manual: false): no
 * toast; only the Bible / review-queue stores change. Skips (no AI call, no
 * hash recorded) when the toggle is off, no project is open, AI is
 * unavailable, the doc is missing/deleted/excluded, the Bible is off, the
 * body is empty, the text is unchanged since the last sync, or the cost gate
 * finds neither a new unlisted name nor >= 150 changed words (idleSyncGate).
 * Returns `deferred` (no call) when the doc had an AI call less than
 * IDLE_MIN_AI_INTERVAL_MS ago. Idle calls ask the router for the background model.
 */
export async function runIdleChapterSync(opts: {
  documentId: string;
  getBodyHtml: () => string;
  signal: AbortSignal;
}): Promise<IdleSyncStatus> {
  if (opts.signal.aborted) return "aborted";
  const html = opts.getBodyHtml();
  // M1: the capped tail chapter sync sends; same text the manual path hashes.
  const plain = chapterSyncPlain(html);
  const hash = hashChapterContent(plain);
  const project = useProjectStore.getState();
  if (
    shouldSkipIdleSync({
      hash,
      lastHash: getLastSyncHash(opts.documentId),
      quietEnabled: useSettingsStore.getState().quietBibleUpdates,
      projectOpen: Boolean(project.activeProjectId),
      canAi: canUseAi(),
    })
  ) {
    return "skipped";
  }
  const doc = project.documents.find((d) => d.id === opts.documentId);
  if (!doc || !docSyncable(doc.id)) return "skipped";
  const bible = useBibleStore.getState();
  if (bible.enabled === false) return "skipped";
  if (!plain.trim()) return "skipped";
  // I6: heuristics first — new unlisted names or a real change, else no AI.
  const gate = idleSyncGate({
    docId: opts.documentId,
    plainTail: plain,
    data: bible.data,
    projectId: bible.projectId,
  });
  if (!gate.run) return "skipped";
  if (idleSyncDeferMs(opts.documentId) > 0) return "deferred";
  // One background AI call app-wide: let a background-sync check finish first.
  if (engineAiCallInFlight()) {
    await waitForEngineAiCall();
    if (opts.signal.aborted) return "aborted";
  }

  const out = await runChapterBibleSyncSingleFlight({
    documentId: opts.documentId,
    title: doc.title,
    bodyHtmlOrPlain: html,
    excludeFromAi: doc.excludeFromAi,
    manual: false,
    background: true,
    signal: opts.signal,
  });
  return out.status;
}

// ── Pending quiet updates survive a restart (write-through) ─────────────────

/** Live-editor writes are skipped unless the due time moved this much. */
const PENDING_PERSIST_THROTTLE_MS = 2_000;
/** Due time last written per chapter (throttle; memory only). */
const persistedDueAt = new Map<string, number>();

/**
 * Record the pending quiet update of `docId` (see idlePendingPersist). The
 * live editor passes `hash: null` (text still changing; stamped at quit), the
 * carry-over queue the hash of the chapter's saved text.
 */
function persistPending(
  docId: string,
  dueAt: number,
  opts: { projectId?: string | null; hash?: string | null; force?: boolean } = {},
): void {
  const projectId = opts.projectId ?? useProjectStore.getState().activeProjectId;
  if (!projectId) return;
  const last = persistedDueAt.get(docId);
  if (!opts.force && last !== undefined && Math.abs(dueAt - last) < PENDING_PERSIST_THROTTLE_MS) {
    return;
  }
  persistedDueAt.set(docId, dueAt);
  savePendingQuiet(docId, { projectId, dueAt, hash: opts.hash });
}

function forgetPending(docId: string): void {
  persistedDueAt.delete(docId);
  forgetPendingQuiet(docId);
}

type LiveScheduler = {
  /** A timer or a live run of this scheduler is for `docId`. */
  owns: (docId: string) => boolean;
  /** The pending update of this scheduler, if any (for the quit stamp). */
  pending: () => { docId: string; dueAt: number } | null;
  /** Test-only restart: stop everything, keep storage. */
  kill: () => void;
};
/** Mounted editors' schedulers (to tell whether a chapter is still pending). */
const liveSchedulers = new Set<LiveScheduler>();

/** Is a quiet update of `docId` still pending anywhere in this session? */
function pendingInMemory(docId: string, except?: LiveScheduler): boolean {
  if (carriedByDocId.has(docId)) return true;
  for (const s of liveSchedulers) if (s !== except && s.owns(docId)) return true;
  return false;
}

/** The quiet update of `docId` ended (ran / skipped / failed): forget it. */
function settlePending(docId: string, except?: LiveScheduler): void {
  if (pendingInMemory(docId, except)) return;
  forgetPending(docId);
}

/**
 * A pending update can't run now. Keep it stored when its project is just
 * not open (it resumes on the next open); forget it when its chapter was
 * deleted or hidden from AI in that project.
 */
function forgetIfChapterGone(docId: string): void {
  const stored = loadPendingQuiet()[docId];
  if (!stored) return;
  if (useProjectStore.getState().activeProjectId !== stored.projectId) return;
  if (!docSyncable(docId)) forgetPending(docId);
}

// ── Carry-over across a chapter switch ──────────────────────────────────────

/**
 * The saved text of `docId` (the project store body, kept current by the
 * editor's setDocumentBodyLocal and flushed on switch). Carried runs use this,
 * never the chapter that happens to be open.
 */
export function savedChapterHtml(docId: string): string {
  return useProjectStore.getState().documents.find((d) => d.id === docId)?.body ?? "";
}

type CarriedIdleSync = {
  /** Pending timer for the carried run (null while it runs / is adopted). */
  timer: ReturnType<typeof setTimeout> | null;
  /** Epoch ms the timer fires (0 while it runs / is adopted). */
  dueAt: number;
  /** In-flight run (carried or adopted from the unmounted editor). */
  controller: AbortController | null;
  projectId: string | null;
};

/**
 * Pending quiet updates handed off by an editor that unmounted (chapter switch,
 * Home). One entry per chapter (dedupe); each still goes through
 * runIdleChapterSync, so the toggle, hash skip, cost gate, min AI interval and
 * hidden-from-AI rules all apply at fire time.
 */
const carriedByDocId = new Map<string, CarriedIdleSync>();
let unwatchCarried: (() => void) | null = null;

/** Doc ids with a carried quiet update (tests / diagnostics). */
export function carriedIdleSyncDocIds(): string[] {
  return [...carriedByDocId.keys()];
}

function watchCarried(): void {
  if (unwatchCarried) return;
  // Cancel (not just skip) as soon as the chapter is deleted / hidden from AI
  // or its project closes, so un-hiding later can't resurrect the update.
  unwatchCarried = useProjectStore.subscribe((state) => {
    for (const [docId, entry] of [...carriedByDocId]) {
      if (state.activeProjectId !== entry.projectId) {
        // Project closed / switched: stop for now, keep it stored for later.
        cancelCarriedIdleSync(docId);
      } else if (!docSyncable(docId)) {
        cancelCarriedIdleSync(docId);
        forgetPending(docId);
      }
    }
  });
}

function unwatchIfIdle(): void {
  if (carriedByDocId.size > 0 || !unwatchCarried) return;
  unwatchCarried();
  unwatchCarried = null;
}

/** Drop the carried quiet update for `docId` (aborts it if running). */
export function cancelCarriedIdleSync(docId: string): void {
  const entry = carriedByDocId.get(docId);
  if (!entry) return;
  carriedByDocId.delete(docId);
  if (entry.timer !== null) clearTimeout(entry.timer);
  entry.controller?.abort();
  unwatchIfIdle();
}

function carriedProjectId(docId: string): string | null | undefined {
  const projectId = useProjectStore.getState().activeProjectId;
  if (!projectId || !docSyncable(docId)) return undefined;
  return projectId;
}

/**
 * Queue a quiet update of `docId` (its saved text) in `delayMs`, replacing any
 * carried one for the same chapter. No-op when the chapter is gone / hidden.
 */
export function carryIdleSync(docId: string, delayMs: number): void {
  const projectId = carriedProjectId(docId);
  cancelCarriedIdleSync(docId);
  if (projectId === undefined) {
    forgetIfChapterGone(docId);
    return;
  }
  const ms = Math.max(1, delayMs);
  const entry: CarriedIdleSync = { timer: null, dueAt: Date.now() + ms, controller: null, projectId };
  entry.timer = setTimeout(() => {
    entry.timer = null;
    entry.dueAt = 0;
    void runCarried(docId, entry);
  }, ms);
  carriedByDocId.set(docId, entry);
  watchCarried();
  persistPending(docId, entry.dueAt, {
    projectId,
    hash: chapterSyncHash(savedChapterHtml(docId)),
    force: true,
  });
}

/**
 * Track an idle run that was in flight when its editor unmounted: it is not
 * aborted (the AI call is already paid for), but deleting / hiding the
 * chapter or closing the project still aborts it.
 */
function adoptInFlightIdleSync(docId: string, controller: AbortController): void {
  const projectId = carriedProjectId(docId);
  cancelCarriedIdleSync(docId);
  if (projectId === undefined) {
    controller.abort();
    forgetIfChapterGone(docId);
    return;
  }
  carriedByDocId.set(docId, { timer: null, dueAt: 0, controller, projectId });
  watchCarried();
}

/** The adopted run settled with nothing left to do: forget it. */
function releaseAdopted(docId: string, controller: AbortController): void {
  const entry = carriedByDocId.get(docId);
  if (entry?.controller !== controller || entry.timer !== null) return;
  carriedByDocId.delete(docId);
  unwatchIfIdle();
  settlePending(docId);
}

async function runCarried(docId: string, entry: CarriedIdleSync): Promise<void> {
  const ctrl = new AbortController();
  entry.controller = ctrl;
  const stale = () => ctrl.signal.aborted || carriedByDocId.get(docId) !== entry;
  const once = () =>
    runIdleChapterSync({
      documentId: docId,
      getBodyHtml: () => savedChapterHtml(docId),
      signal: ctrl.signal,
    }).catch((): IdleSyncStatus => "error");
  const displaced = (st: IdleSyncStatus) => st === "busy" || st === "aborted";
  let status = await once();
  if (!stale() && displaced(status)) {
    // Another run of this chapter (e.g. a manual click) got in first: retry
    // once when it settles; the hash skip makes that free if it covered us.
    await waitForBibleSyncRun(docId);
    if (!stale()) status = await once();
  }
  if (stale()) return;
  if (status === "deferred") return carryIdleSync(docId, idleSyncDeferMs(docId));
  if (displaced(status)) return carryIdleSync(docId, IDLE_BIBLE_SYNC_MS);
  carriedByDocId.delete(docId);
  unwatchIfIdle();
  settlePending(docId);
}

// ── Resume after a restart ──────────────────────────────────────────────────

/**
 * A resumed update waits at least this long after its project opens: AI
 * status and crash-journal recovery settle first, and it stays "quiet".
 */
export const RESUME_MIN_DELAY_MS = IDLE_BIBLE_SYNC_MS;
/** Several chapters resumed at once start this far apart (no burst of AI calls). */
export const RESUME_STAGGER_MS = 15_000;

export type QuietResumeOutcome =
  /** Same text as when it was planned: runs at its due time (≥ the resume delay). */
  | "resumed"
  /** Text changed meanwhile (or wasn't stamped): a fresh quiet update of the new text. */
  | "replanned"
  // Dropped (nothing runs, entry forgotten): Story Bible off, quiet updates
  // off, chapter deleted / gone, hidden from AI, or empty.
  | "bible-off"
  | "quiet-off"
  | "deleted"
  | "hidden"
  | "empty";

export type QuietResumeItem = { docId: string; outcome: QuietResumeOutcome };

let lastResume: QuietResumeItem[] = [];

/** What the last resume that found stored updates did (diagnostics / QA). */
export function lastQuietResumeReport(): QuietResumeItem[] {
  return lastResume.map((r) => ({ ...r }));
}

/**
 * Resume the stored pending quiet updates of the open project (after a
 * restart, or reopening a project closed in this session). Returns null (and
 * does nothing) until the project is open and settled — no open / close in
 * flight, its Bible loaded. Idempotent: chapters already pending in this
 * session are left alone. Every run still goes through runIdleChapterSync at
 * fire time (toggle, Bible on, hash / cost gate, min AI interval).
 */
export function resumePendingQuietUpdates(): QuietResumeItem[] | null {
  const project = useProjectStore.getState();
  const projectId = project.activeProjectId;
  if (!projectId || isProjectNavigating()) return null;
  const bible = useBibleStore.getState();
  if (bible.projectId !== projectId || !bible.hydrated) return null;
  const report: QuietResumeItem[] = [];
  const drop = (docId: string, outcome: QuietResumeOutcome) => {
    forgetPending(docId);
    report.push({ docId, outcome });
  };
  const now = Date.now();
  let scheduled = 0;
  for (const entry of pendingQuietFor(projectId)) {
    const { docId } = entry;
    if (pendingInMemory(docId)) continue;
    if (bible.enabled === false) {
      drop(docId, "bible-off");
      continue;
    }
    if (!useSettingsStore.getState().quietBibleUpdates) {
      drop(docId, "quiet-off");
      continue;
    }
    const doc = project.documents.find((d) => d.id === docId);
    if (!doc || doc.deletedAt) {
      drop(docId, "deleted");
      continue;
    }
    if (isExcludedFromAi(doc)) {
      drop(docId, "hidden");
      continue;
    }
    const body = doc.body ?? "";
    if (!chapterSyncPlain(body).trim()) {
      drop(docId, "empty");
      continue;
    }
    const stagger = scheduled * RESUME_STAGGER_MS;
    scheduled += 1;
    if (entry.hash && entry.hash === chapterSyncHash(body)) {
      carryIdleSync(docId, Math.max(RESUME_MIN_DELAY_MS + stagger, entry.dueAt - now));
      report.push({ docId, outcome: "resumed" });
    } else {
      carryIdleSync(docId, IDLE_BIBLE_SYNC_MS + stagger);
      report.push({ docId, outcome: "replanned" });
    }
  }
  if (report.length > 0) lastResume = report;
  return report;
}

/**
 * Stamp the stored pending updates of `projectId` with the hash of their
 * chapter text in `docs` (that project's documents as they are now). Used
 * when the app closes and when the project closes / switches in-session.
 */
export function stampStoredPendingQuiet(
  projectId: string,
  docs: readonly { id: string; body?: string | null; deletedAt?: string | null; excludeFromAi?: boolean | null }[],
): void {
  for (const entry of pendingQuietFor(projectId)) {
    const doc = docs.find((d) => d.id === entry.docId);
    if (!doc || doc.deletedAt || isExcludedFromAi(doc)) continue;
    savePendingQuiet(entry.docId, {
      projectId,
      dueAt: entry.dueAt,
      hash: chapterSyncHash(doc.body ?? ""),
    });
  }
}

/**
 * Quit / close hook: store every pending quiet update of the open project
 * with its exact due time and a hash of the chapter text it is for, so the
 * next start can tell "same text" (resume) from "changed" (re-plan).
 */
export function stampPendingQuietUpdates(): void {
  const project = useProjectStore.getState();
  const projectId = project.activeProjectId;
  if (!projectId) return;
  const pending = new Map<string, number>();
  for (const [docId, entry] of carriedByDocId) {
    if (entry.projectId === projectId) pending.set(docId, entry.dueAt || Date.now());
  }
  for (const s of liveSchedulers) {
    const p = s.pending();
    if (p) pending.set(p.docId, p.dueAt);
  }
  for (const [docId, dueAt] of pending) {
    if (!docSyncable(docId)) continue;
    persistPending(docId, dueAt, { projectId, force: true });
  }
  stampStoredPendingQuiet(projectId, project.documents);
}

// ── Debounced scheduler ─────────────────────────────────────────────────────

export type IdleBibleSyncScheduler = {
  /** Call on every edit: resets the debounce and aborts an in-flight idle run. */
  noteEdit: (docId: string) => void;
  /** Cancel the pending timer and abort any in-flight idle run (hard cancel). */
  cancel: () => void;
  /**
   * Editor unmount (chapter switch, Home): ignore further edits and hand any
   * pending update to the carry-over queue (see carryIdleSync) instead of
   * dropping it; an in-flight run keeps going for its chapter.
   */
  dispose: () => void;
};

export function createIdleBibleSyncScheduler(opts: {
  /** Body HTML of `docId` (the doc the pending update is for). */
  getBodyHtml: (docId: string) => string;
  delayMs?: number;
}): IdleBibleSyncScheduler {
  const delay = opts.delayMs ?? IDLE_BIBLE_SYNC_MS;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let timerDocId: string | null = null;
  let timerDueAt = 0;
  let controller: AbortController | null = null;
  let controllerDocId: string | null = null;
  /** The in-flight run handed to the carry-over queue on dispose. */
  let handedOff: AbortController | null = null;
  let disposed = false;
  const self: LiveScheduler = {
    owns: (docId) =>
      timerDocId === docId ||
      (controllerDocId === docId && controller !== null && !controller.signal.aborted),
    pending: () =>
      timer !== null && timerDocId
        ? { docId: timerDocId, dueAt: timerDueAt }
        : controller && controllerDocId && !controller.signal.aborted
          ? { docId: controllerDocId, dueAt: Date.now() }
          : null,
    kill: () => {
      disposed = true;
      cancel();
    },
  };
  liveSchedulers.add(self);

  const cancel = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    timerDocId = null;
    controller?.abort();
    controller = null;
    controllerDocId = null;
  };

  const arm = (docId: string, ms = delay) => {
    timerDocId = docId;
    timerDueAt = Date.now() + ms;
    timer = setTimeout(() => {
      timer = null;
      timerDocId = null;
      fire(docId);
    }, ms);
    // Survives a restart (text still changing: hash stamped at quit).
    persistPending(docId, timerDueAt, { hash: null });
  };

  const runOnce = (docId: string, signal: AbortSignal) =>
    runIdleChapterSync({
      documentId: docId,
      getBodyHtml: () => opts.getBodyHtml(docId),
      signal,
    }).catch((): IdleSyncStatus => "error");

  const fire = (docId: string) => {
    const ctrl = new AbortController();
    controller = ctrl;
    controllerDocId = docId;
    const stale = () => ctrl.signal.aborted || controller !== ctrl;
    const carried = () => handedOff === ctrl;
    // "busy" = another run of this doc was in flight; "aborted" while not
    // stale = our run was preempted from outside (a manual click takes over
    // an idle run). Either way the latest edits may not be covered yet.
    const displaced = (st: IdleSyncStatus) =>
      !stale() && (st === "busy" || st === "aborted");
    /** Deferred by the AI interval: try again once it has elapsed. */
    const onDeferred = () => {
      if (carried()) return carryIdleSync(docId, idleSyncDeferMs(docId));
      if (stale() || disposed || timer !== null) return;
      arm(docId, Math.max(1, idleSyncDeferMs(docId)));
    };
    /** The update ended (ran / skipped / failed) with nothing re-armed. */
    const settled = () => {
      if (!stale() && !carried() && !(timer !== null && timerDocId === docId)) {
        settlePending(docId, self);
      }
    };
    void (async () => {
      const first = await runOnce(docId, ctrl.signal);
      if (first === "deferred") return onDeferred();
      if (!displaced(first)) return settled();
      // After a hand-off the carry-over queue does the wait-and-retry.
      if (carried()) return carryIdleSync(docId, 1);
      // M3: don't drop the latest edits: retry once when that run settles
      // (hash skip makes this free if it already covered the text) ...
      await waitForBibleSyncRun(docId);
      if (stale()) return;
      if (carried()) return carryIdleSync(docId, 1);
      const second = await runOnce(docId, ctrl.signal);
      if (second === "deferred") return onDeferred();
      if (!displaced(second)) return settled();
      // ... and if yet another run got in first, re-arm the idle timer.
      if (carried()) return carryIdleSync(docId, delay);
      if (!disposed) arm(docId);
    })().finally(() => {
      if (carried()) releaseAdopted(docId, ctrl);
      if (controller === ctrl) {
        controller = null;
        controllerDocId = null;
      }
    });
  };

  return {
    noteEdit(docId) {
      if (disposed) return;
      // The live editor owns this chapter again: drop any carried update.
      cancelCarriedIdleSync(docId);
      // Idle-gate baseline for a chapter not yet synced this session.
      noteIdleBaseline(docId, () => chapterSyncPlain(opts.getBodyHtml(docId)));
      cancel();
      arm(docId);
    },
    cancel,
    dispose() {
      if (disposed) return;
      disposed = true;
      liveSchedulers.delete(self);
      // Live-pass r2: a chapter switch no longer drops the pending update.
      if (controller && controllerDocId && !controller.signal.aborted) {
        handedOff = controller;
        adoptInFlightIdleSync(controllerDocId, controller);
      }
      if (timer !== null && timerDocId) {
        const docId = timerDocId;
        clearTimeout(timer);
        timer = null;
        timerDocId = null;
        carryIdleSync(docId, timerDueAt - Date.now());
      }
    },
  };
}

/**
 * Test-only restart: timers, carried updates, editors and runs vanish as if
 * the process ended (nothing settles, storage kept); memory caches cleared.
 */
export function __simulateRestartForTests(): void {
  for (const entry of carriedByDocId.values()) {
    if (entry.timer !== null) clearTimeout(entry.timer);
    entry.controller?.abort();
  }
  carriedByDocId.clear();
  unwatchCarried?.();
  unwatchCarried = null;
  for (const s of liveSchedulers) s.kill();
  liveSchedulers.clear();
  for (const f of inFlightByDocId.values()) f.controller.abort();
  inFlightByDocId.clear();
  persistedDueAt.clear();
  lastResume = [];
  __forgetIdleSyncMemoryForTests();
}

/** Test-only: forget in-memory idle state but keep storage (a restart). */
export function __forgetIdleSyncMemoryForTests(): void {
  lastSyncHashByDocId.clear();
  lastAiAtByDocId.clear();
  __forgetIdleGateMemoryForTests();
}

/** Test-only: clear hashes (memory + storage) and in-flight runs. */
export function __resetIdleBibleSyncForTests(): void {
  lastSyncHashByDocId.clear();
  lastAiAtByDocId.clear();
  __resetIdleSyncGateForTests();
  persistedDueAt.clear();
  liveSchedulers.clear();
  lastResume = [];
  for (const id of [...carriedByDocId.keys()]) cancelCarriedIdleSync(id);
  for (const f of inFlightByDocId.values()) f.controller.abort();
  inFlightByDocId.clear();
  for (const l of inFlightListeners) l();
}
