import { canUseAi } from "@/ai/canUseAi";
import { cloudProviderId, resolveProvider } from "@/ai/resolveProvider";
import {
  aiCallsInFlight,
  backgroundCloudModel,
  backgroundModelFailed,
  getAiSettings,
} from "@/ai/router";
import { estTokens, aiCallsLeft, autoCreatesLeft, localDay, nextLocalMidnight, usageDelta } from "@/domain/bibleScan/budget";
import { chunkChapterCached as chunkChapter } from "@/domain/bibleScan/chunkChapter";
import { chunkGate, type ChunkGateDecision } from "@/domain/bibleScan/chunkGate";
import { trackEngineAiCall } from "@/domain/bibleScan/flight";
import { planScan, type PlanDoc, type ScanPlan, type WorkItem } from "@/domain/bibleScan/planScan";
import { scanStateApi } from "@/domain/bibleScan/scanState";
import { partSketch } from "@/domain/bibleScan/sketch";
import type { ScanChunkRow, ScanLedger, ScanPrefs } from "@/domain/bibleScan/types";
import { buildNameIndex } from "@/domain/bibleSync/applyPolicy";
import {
  CHAPTER_SYNC_MAX_TOKENS,
  CHAPTER_SYNC_SYSTEM_PROMPT,
  buildBibleSyncSeed,
} from "@/domain/bibleSync/chapterSync";
import { loadPendingQuiet } from "@/domain/bibleSync/idlePendingPersist";
import {
  anyBibleSyncInFlight,
  isBibleSyncInFlight,
  runChapterBibleSyncSingleFlight,
} from "@/domain/bibleSync/idleChapterSync";
import { dismissedNameTargets, idleKnownNames } from "@/domain/bibleSync/idleSyncGate";
import { seriesNameSourceForProject } from "@/domain/bibleSync/knownNames";
import { isExcludedFromAi } from "@/domain/projects/excludeFromAi";
import { useBibleScanStore, type ScanAiReason } from "@/stores/bibleScanStore";
import { useBibleStore } from "@/stores/bibleStore";
import { useBibleSyncStore } from "@/stores/bibleSyncStore";
import { selectedCloudKeyPresent, useCloudKeyStatusStore } from "@/stores/cloudKeyStatusStore";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { useProjectStore } from "@/stores/projectStore";
import { useSettingsStore } from "@/stores/settingsStore";

// ── Pacing (user-approved defaults) ─────────────────────────────────────────

/** First scan after a project opens (AI status + crash recovery settle first). */
export const BG_WARMUP_MS = 60_000;
/** Minimum gap between background AI checks on a cloud provider. */
export const BG_CLOUD_GAP_MS = 20_000;
/** Ollama "slow" pace: ≥ 3 min between checks ... */
export const BG_OLLAMA_GAP_MS = 180_000;
/** ... and only after 2 min without typing. */
export const BG_OLLAMA_QUIET_MS = 120_000;
/**
 * The chapter being edited belongs to the idle path until this long after the
 * last edit (= IDLE_BIBLE_SYNC_MS; a literal so importing the engine never
 * evaluates another module's export, e.g. under partial test mocks).
 */
export const BG_ACTIVE_QUIET_MS = 45_000;
/** Pause between local checks (keeps the UI responsive). */
export const BG_LOCAL_STEP_MS = 400;
/** A chapter changed outside the editor (Cleanup, Find & Replace, import): plan it after this. */
export const BG_CHANGE_DEBOUNCE_MS = 5_000;
/** Re-check while another AI call is running. */
export const BG_BUSY_POLL_MS = 3_000;
/** Per-part retry after a failed AI check: 10 min → 30 min → 2 h → 24 h. */
export const BG_BACKOFF_MS = [10 * 60_000, 30 * 60_000, 2 * 3_600_000, 24 * 3_600_000];
/** Consecutive failed AI checks that pause the AI tier until Resume / restart. */
export const BG_BREAKER_FAILS = 3;

type Engine = {
  installed: boolean;
  projectId: string | null;
  /** Epoch ms the warm-up ends (null = not ready: project/Bible still loading). */
  readyAt: number | null;
  timer: ReturnType<typeof setTimeout> | null;
  dueAt: number;
  ticking: boolean;
  again: boolean;
  /** App-wide: last background AI check started by the engine. */
  lastAiAt: number;
  consecutiveFails: number;
  breaker: boolean;
  noKey: boolean;
  edited: Set<string>;
  lastTypingAt: number;
  bodies: Map<string, string>;
  excluded: Map<string, boolean>;
  controller: AbortController | null;
  currentDocId: string | null;
  batchId: string;
  prefs: ScanPrefs;
  unsubs: (() => void)[];
  lastCanAi: boolean;
};

const S: Engine = {
  installed: false,
  projectId: null,
  readyAt: null,
  timer: null,
  dueAt: 0,
  ticking: false,
  again: false,
  lastAiAt: 0,
  consecutiveFails: 0,
  breaker: false,
  noKey: false,
  edited: new Set(),
  lastTypingAt: 0,
  bodies: new Map(),
  excluded: new Map(),
  controller: null,
  currentDocId: null,
  batchId: newBatchId(),
  prefs: { paused: false },
  unsubs: [],
  lastCanAi: false,
};

function newBatchId(): string {
  return `bgs-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

// ── Context ─────────────────────────────────────────────────────────────────

/** Is the Bible-sync route Ollama right now (pacing / "ollama off")? */
function routeIsOllama(): boolean {
  try {
    return (
      resolveProvider(
        getAiSettings(),
        { tool: "bible-suggest", prompt: "" },
        {
          ollamaConnected: useOllamaStatusStore.getState().connected,
          cloudKeyPresent: selectedCloudKeyPresent(),
        },
      ) === "ollama"
    );
  } catch {
    return false;
  }
}

/** Honest label of the model a background check would use. */
export function backgroundModelLabel(): string | null {
  if (!canUseAi()) return null;
  const settings = getAiSettings();
  if (routeIsOllama()) return `${settings.ollamaModel || "Ollama"} · Ollama`;
  const provider = cloudProviderId(settings);
  const bg = backgroundCloudModel(settings, provider);
  if (bg && backgroundModelFailed(provider, bg)) return null;
  return bg || null;
}

/** Why the whole engine is off (null = may run). */
function offReason(): "no_project" | "loading" | "bible_off" | "mode_off" | null {
  const project = useProjectStore.getState();
  const bible = useBibleStore.getState();
  if (!project.activeProjectId) return "no_project";
  if ((project.navInFlight ?? 0) > 0) return "loading";
  if (bible.projectId !== project.activeProjectId || !bible.hydrated) return "loading";
  if (bible.enabled === false) return "bible_off";
  if (useSettingsStore.getState().backgroundBibleScan === "off") return "mode_off";
  return null;
}

function reviewPending(projectId: string): number {
  return useBibleSyncStore.getState().reviewQueue.filter((i) => i.projectId === projectId).length;
}

/** AI tier pause reason (null = the AI may be asked). The local tier ignores these. */
function aiReason(ledger: ScanLedger, projectId: string): ScanAiReason | null {
  const settings = useSettingsStore.getState();
  if (settings.backgroundBibleScan === "local") return "mode_local";
  if (S.prefs.aiHold) return "import_hold";
  if (!canUseAi()) return "offline";
  if (S.noKey) return "no_key";
  if (S.breaker) return "breaker";
  if (routeIsOllama() && settings.backgroundBibleOllamaPace === "off") return "ollama_off";
  if (aiCallsLeft(ledger, settings.backgroundBibleDailyCalls) <= 0) return "budget";
  if (reviewPending(projectId) >= settings.backgroundBibleQueuePause) return "queue_full";
  return null;
}

/** Ms until a background AI call may start (0 = now). */
function aiWaitMs(now: number): number {
  const flight = aiCallsInFlight();
  if (flight.foreground > 0 || flight.background > 0) return BG_BUSY_POLL_MS;
  if (anyBibleSyncInFlight()) return BG_BUSY_POLL_MS;
  const slow = routeIsOllama() && useSettingsStore.getState().backgroundBibleOllamaPace === "slow";
  const gap = slow ? BG_OLLAMA_GAP_MS : BG_CLOUD_GAP_MS;
  let wait = S.lastAiAt ? S.lastAiAt + gap - now : 0;
  if (slow && S.lastTypingAt) wait = Math.max(wait, S.lastTypingAt + BG_OLLAMA_QUIET_MS - now);
  return Math.max(0, wait);
}

function waitingDocIds(projectId: string, docs: PlanDoc[], now: number): Set<string> {
  const out = new Set<string>();
  const active = useProjectStore.getState().activeDocumentId;
  if (active && S.lastTypingAt && now - S.lastTypingAt < BG_ACTIVE_QUIET_MS) out.add(active);
  // #57: a pending quiet update (in memory or stored) owns its chapter.
  for (const [docId, entry] of Object.entries(loadPendingQuiet())) {
    if (entry.projectId === projectId) out.add(docId);
  }
  for (const d of docs) if (isBibleSyncInFlight(d.id)) out.add(d.id);
  return out;
}

/** Poll for chapters held by a pending quiet update / sync in flight. */
const BG_WAITING_POLL_MS = 30_000;

function waitingWakeMs(projectId: string, plan: ScanPlan, now: number): number | null {
  const held = plan.chapters.filter((c) => c.kind === "waiting_edit");
  if (!held.length) return null;
  const active = useProjectStore.getState().activeDocumentId;
  const typingEnd = S.lastTypingAt + BG_ACTIVE_QUIET_MS - now;
  const onlyTyping =
    held.every((c) => c.docId === active) && !(active && loadPendingQuiet()[active]?.projectId === projectId);
  if (onlyTyping && typingEnd > 0) return typingEnd + 500;
  return BG_WAITING_POLL_MS;
}

function planDocs(): PlanDoc[] {
  return useProjectStore.getState().documents as unknown as PlanDoc[];
}

// ── Scheduling ──────────────────────────────────────────────────────────────

function schedule(ms: number): void {
  if (!S.installed) return;
  const due = Date.now() + Math.max(0, ms);
  if (S.timer !== null && S.dueAt <= due) return;
  if (S.timer !== null) clearTimeout(S.timer);
  S.dueAt = due;
  S.timer = setTimeout(() => {
    S.timer = null;
    void tick();
  }, Math.max(0, ms));
}

function publish(p: Parameters<ReturnType<typeof useBibleScanStore.getState>["patch"]>[0]): void {
  useBibleScanStore.getState().patch(p);
}

async function readLedger(projectId: string): Promise<ScanLedger> {
  return scanStateApi().ledgerGet(projectId, localDay());
}

function todayFrom(ledger: ScanLedger) {
  const s = useSettingsStore.getState();
  return {
    day: ledger.day,
    aiCalls: ledger.aiCalls,
    cap: s.backgroundBibleDailyCalls,
    estIn: ledger.estInTokens,
    estOut: ledger.estOutTokens,
    autoCreates: ledger.autoCreates,
    autoCap: s.backgroundBibleDailyAutoCreates,
  };
}

function gateFor(item: WorkItem): ChunkGateDecision {
  const bible = useBibleStore.getState();
  const series = seriesNameSourceForProject(bible.projectId);
  return chunkGate({
    text: item.chunk.text,
    known: idleKnownNames(bible.data, bible.projectId),
    knownIndex: buildNameIndex(bible.data, series ? [series.source] : []),
    dismissed: dismissedNameTargets(bible.projectId),
    prevSketch: item.row?.sketch ?? null,
    backfill: useSettingsStore.getState().backgroundBibleBackfill,
    editedThisSession: item.editedThisSession,
    forceAi: item.row?.reason === "recheck",
  });
}

/**
 * One engine step: plan, then run at most one part (local, or one AI check).
 * Never throws.
 */
async function tick(): Promise<void> {
  if (!S.installed) return;
  if (S.ticking) {
    S.again = true;
    return;
  }
  S.ticking = true;
  let next: number | null = null;
  try {
    next = await step();
  } catch {
    next = BG_BUSY_POLL_MS * 10;
  } finally {
    S.ticking = false;
    publish({ current: null });
  }
  if (S.again) {
    S.again = false;
    schedule(0);
  } else if (next !== null) {
    schedule(next);
  }
}

/** Returns ms until the next step (null = wait for a trigger). */
async function step(): Promise<number | null> {
  const off = offReason();
  const settings = useSettingsStore.getState();
  if (off) {
    publish({ state: "off", aiReason: null, aiWaiting: false, current: null, startsAt: null });
    return null;
  }
  const projectId = useProjectStore.getState().activeProjectId!;
  if (projectId !== S.projectId) switchProject(projectId);
  const now = Date.now();
  if (S.readyAt === null) S.readyAt = now + BG_WARMUP_MS;
  const api = scanStateApi();
  const ledger = await readLedger(projectId);
  if (useProjectStore.getState().activeProjectId !== projectId) return 0;

  const docs = planDocs();
  const rows = await api.load(projectId);
  const plan: ScanPlan = planScan({
    projectId,
    docs,
    rows,
    waitingDocIds: waitingDocIds(projectId, docs, now),
    editedDocIds: S.edited,
    now,
  });
  const reason = aiReason(ledger, projectId);
  publish({
    projectId,
    counts: plan.counts,
    chapters: plan.chapters,
    today: todayFrom(ledger),
    reviewPending: reviewPending(projectId),
    reviewPauseAt: settings.backgroundBibleQueuePause,
    modelLabel: backgroundModelLabel(),
    aiReason: reason,
  });
  if (S.prefs.paused) {
    publish({ state: "paused", aiWaiting: false, startsAt: null });
    return null;
  }
  if (now < S.readyAt) {
    publish({ state: "starting", startsAt: S.readyAt });
    return S.readyAt - now;
  }
  if (plan.upserts.length) await api.upsert(plan.upserts);
  for (const p of plan.prunes) await api.prune(p.documentId, p.keep);

  const wait = reason ? null : aiWaitMs(now);
  let wakeAi: number | null = null;
  for (const item of plan.items) {
    const force = item.row?.reason === "recheck";
    if (item.kind === "retry_ai" || force) {
      if (reason) continue;
      const gate = gateFor(item);
      if (!gate.unclear) {
        // Names became known meanwhile: nothing left for the AI.
        await markRow(item, { status: "ai_not_needed", reason: "gate_clear" });
        return 0;
      }
      if (wait! > 0) {
        wakeAi = Math.min(wakeAi ?? Infinity, wait!);
        continue;
      }
      await runItem(item, "ai", null);
      return 0;
    }
    const gate = gateFor(item);
    // Q7: at the review-queue limit, parts that would propose names wait
    // (neither tier adds to a full queue); clear parts still settle locally.
    if (gate.unclear && reason === "queue_full") continue;
    if (gate.unclear && !reason) {
      if (wait! > 0) {
        wakeAi = Math.min(wakeAi ?? Infinity, wait!);
        continue;
      }
      await runItem(item, "ai", null);
      return 0;
    }
    const localReason = gate.unclear
      ? reason
      : gate.why === "backfill_off"
        ? "backfill_off"
        : null;
    await runItem(item, "local", localReason);
    return BG_LOCAL_STEP_MS;
  }
  publish({ state: "idle", aiWaiting: wakeAi !== null, startsAt: null });
  // Chapters held for the idle path come back on their own: typing quiet
  // ends, or a pending quiet update / sync finishes (polled).
  const wakeWaiting = waitingWakeMs(projectId, plan, now);
  if (wakeAi !== null || wakeWaiting !== null) {
    return Math.min(wakeAi ?? Infinity, wakeWaiting ?? Infinity);
  }
  if (reason === "budget") return nextLocalMidnight().getTime() - Date.now() + 1_000;
  // Failed parts retry at their backoff time.
  const retry = rows
    .filter((r) => r.status === "failed" && r.nextRetryAt)
    .map((r) => Date.parse(r.nextRetryAt!) - Date.now())
    .filter((ms) => Number.isFinite(ms) && ms > 0);
  return retry.length ? Math.min(...retry) + 500 : null;
}

function blankRow(item: WorkItem): ScanChunkRow {
  return {
    projectId: S.projectId!,
    documentId: item.docId,
    chunkHash: item.chunk.hash,
    ordinal: item.chunk.ordinal,
    words: item.chunk.words,
    localAt: null,
    aiAt: null,
    aiModel: null,
    status: "pending",
    reason: null,
    failCount: 0,
    nextRetryAt: null,
    sketch: null,
  };
}

async function markRow(item: WorkItem, patch: Partial<ScanChunkRow>): Promise<void> {
  const row = { ...(item.row ?? blankRow(item)), ...patch };
  await scanStateApi().upsert([row]);
}

function shortError(e: unknown): string {
  const msg = e instanceof Error ? e.message : typeof e === "string" ? e : "no valid reply";
  return msg.replace(/\s+/g, " ").trim().slice(0, 60) || "no valid reply";
}

/** Run one part through runChapterBibleSync (the only sync entry point). */
async function runItem(item: WorkItem, tier: "ai" | "local", localReason: string | null): Promise<void> {
  const projectId = S.projectId!;
  const doc = useProjectStore.getState().documents.find((d) => d.id === item.docId);
  if (!doc || doc.deletedAt || isExcludedFromAi(doc)) return;
  const api = scanStateApi();
  const ledger = await readLedger(projectId);
  const settings = useSettingsStore.getState();
  const controller = new AbortController();
  S.controller = controller;
  S.currentDocId = item.docId;
  publish({
    state: "scanning",
    current: { docId: item.docId, title: doc.title, part: item.part, parts: item.parts, tier },
  });
  const run = runChapterBibleSyncSingleFlight({
    documentId: item.docId,
    title: doc.title,
    plainChunk: item.chunk.text,
    chunkLabel: item.parts > 1 ? `part ${item.part}/${item.parts}` : undefined,
    excludeFromAi: doc.excludeFromAi,
    allowAi: tier === "ai",
    origin: "background",
    background: true,
    manual: false,
    maxAutoCreates: autoCreatesLeft(ledger, settings.backgroundBibleDailyAutoCreates),
    syncBatchId: S.batchId,
    signal: controller.signal,
  });
  if (tier === "ai") {
    S.lastAiAt = Date.now();
    trackEngineAiCall(run);
  }
  const outcome = await run;
  if (S.controller === controller) {
    S.controller = null;
    S.currentDocId = null;
  }
  const stopped =
    controller.signal.aborted || S.projectId !== projectId || outcome.status === "aborted";
  if (stopped && tier === "ai") {
    // The request may already have been sent: count it (honest daily limit).
    // A finished-but-stopped run reports exactly what was sent (a background
    // → main model retry is 2 requests); otherwise assume one request.
    const done = outcome.status === "synced" || outcome.status === "aborted" ? outcome.result : undefined;
    const sent = done ? done.aiCalled : true;
    if (sent) {
      await api.ledgerAdd(
        usageDelta({
          projectId,
          day: localDay(),
          aiCalled: true,
          retried: Boolean(done?.retried),
          promptChars: done?.promptChars || CHAPTER_SYNC_SYSTEM_PROMPT.length + item.chunk.text.length,
          replyChars: 0,
          autoCreates: 0,
        }),
      );
    }
  }
  if (stopped || outcome.status === "busy") return;
  const nowIso = new Date().toISOString();
  const base: ScanChunkRow = {
    ...(item.row ?? blankRow(item)),
    ordinal: item.chunk.ordinal,
    words: item.chunk.words,
  };
  let row: ScanChunkRow;
  let added = 0;
  let queued = 0;
  let model: string | null = null;
  let eventOutcome: "ai" | "local" | "failed" | "skipped";
  if (outcome.status === "error") {
    if (tier !== "ai") return;
    row = failRow(base, shortError(outcome.error));
    eventOutcome = "failed";
  } else {
    const r = outcome.result;
    if (r.skipped) return;
    added = r.addedCharacters + r.addedLocations + r.addedFactions;
    queued = r.reviewQueued;
    await api.ledgerAdd(
      usageDelta({
        projectId,
        day: localDay(),
        aiCalled: r.aiCalled,
        retried: Boolean(r.retried),
        promptChars: r.promptChars ?? 0,
        replyChars: r.replyChars ?? 0,
        autoCreates: added,
      }),
    );
    model = r.model ? (r.provider === "ollama" ? `${r.model} · Ollama` : r.model) : null;
    if (tier === "ai" && r.aiAnswered) {
      S.consecutiveFails = 0;
      row = {
        ...base,
        status: "ai",
        localAt: nowIso,
        aiAt: nowIso,
        aiModel: model,
        reason: null,
        failCount: 0,
        nextRetryAt: null,
        sketch: partSketch(item.chunk.text),
      };
      eventOutcome = "ai";
    } else if (tier === "ai" && r.aiError === "no_key") {
      S.noKey = true;
      row = { ...base, status: "local", localAt: nowIso, reason: "no_key" };
      eventOutcome = "local";
    } else if (tier === "ai" && !r.aiCalled) {
      row = { ...base, status: "local", localAt: nowIso, reason: "offline" };
      eventOutcome = "local";
    } else if (tier === "ai") {
      row = failRow({ ...base, localAt: nowIso }, r.aiError ?? "no valid reply");
      eventOutcome = "failed";
    } else {
      row = {
        ...base,
        status: localReason && localReason !== "backfill_off" ? "local" : "ai_not_needed",
        localAt: nowIso,
        reason: localReason ?? "gate_clear",
      };
      eventOutcome = "local";
    }
  }
  await api.upsert([row]);
  useBibleScanStore.getState().pushEvent({
    at: nowIso,
    docId: item.docId,
    title: doc.title,
    part: item.part,
    parts: item.parts,
    tier,
    outcome: eventOutcome,
    added,
    queued,
    model,
  });
}

function failRow(base: ScanChunkRow, why: string): ScanChunkRow {
  const failCount = base.failCount + 1;
  const wait = BG_BACKOFF_MS[Math.min(failCount - 1, BG_BACKOFF_MS.length - 1)]!;
  S.consecutiveFails += 1;
  if (S.consecutiveFails >= BG_BREAKER_FAILS) S.breaker = true;
  return {
    ...base,
    status: "failed",
    reason: `error:${why.slice(0, 60)}`,
    failCount,
    nextRetryAt: new Date(Date.now() + wait).toISOString(),
  };
}

// ── Triggers ────────────────────────────────────────────────────────────────

function switchProject(projectId: string | null): void {
  S.controller?.abort();
  S.controller = null;
  S.projectId = projectId;
  S.readyAt = null;
  S.edited = new Set();
  S.lastTypingAt = 0;
  S.bodies = new Map();
  S.excluded = new Map();
  S.batchId = newBatchId();
  S.prefs = { paused: false };
  useBibleScanStore.getState().reset();
  publish({ projectId });
  if (projectId) {
    void scanStateApi()
      .prefsGet(projectId)
      .then((p) => {
        if (S.projectId !== projectId) return;
        S.prefs = p;
        schedule(0);
      })
      .catch(() => {});
  }
}

function onDocuments(): void {
  const project = useProjectStore.getState();
  if (project.activeProjectId !== S.projectId) return;
  let outside = false;
  const now = Date.now();
  for (const d of project.documents) {
    const body = d.body ?? "";
    const prev = S.bodies.get(d.id);
    if (prev !== undefined && prev !== body) {
      if (d.id === project.activeDocumentId) {
        S.lastTypingAt = now;
        S.edited.add(d.id);
        // Picked up once typing has been quiet long enough.
        schedule(BG_ACTIVE_QUIET_MS + 500);
      } else {
        outside = true;
      }
    }
    S.bodies.set(d.id, body);
    const hidden = Boolean(d.deletedAt) || isExcludedFromAi(d);
    const was = S.excluded.get(d.id);
    if (was !== undefined && was !== hidden) outside = true;
    S.excluded.set(d.id, hidden);
    // Hidden / deleted mid-run: stop that run (no writes, no hash).
    if (hidden && S.currentDocId === d.id) S.controller?.abort();
  }
  if (outside) schedule(BG_CHANGE_DEBOUNCE_MS);
}

function install(): () => void {
  if (S.installed) return uninstall;
  S.installed = true;
  S.lastCanAi = canUseAi();
  S.unsubs.push(
    useProjectStore.subscribe((state, prev) => {
      if (state.activeProjectId !== S.projectId) {
        switchProject(state.activeProjectId);
        schedule(0);
      }
      if (state.documents !== prev.documents) onDocuments();
      if (state.activeDocumentId !== prev.activeDocumentId && prev.activeDocumentId) {
        // Leaving a chapter: plan it once the idle path had its turn.
        if (S.edited.has(prev.activeDocumentId)) S.lastTypingAt = 0;
        schedule(BG_CHANGE_DEBOUNCE_MS);
      }
      if ((state.navInFlight ?? 0) !== (prev.navInFlight ?? 0)) schedule(0);
    }),
    useBibleStore.subscribe((state, prev) => {
      if (
        state.hydrated !== prev.hydrated ||
        state.projectId !== prev.projectId ||
        state.enabled !== prev.enabled
      ) {
        schedule(0);
      }
    }),
    useSettingsStore.subscribe((state, prev) => {
      if (
        state.backgroundBibleScan !== prev.backgroundBibleScan ||
        state.backgroundBibleBackfill !== prev.backgroundBibleBackfill ||
        state.backgroundBibleDailyCalls !== prev.backgroundBibleDailyCalls ||
        state.backgroundBibleOllamaPace !== prev.backgroundBibleOllamaPace ||
        state.backgroundBibleQueuePause !== prev.backgroundBibleQueuePause ||
        state.backgroundBibleDailyAutoCreates !== prev.backgroundBibleDailyAutoCreates ||
        state.aiMode !== prev.aiMode
      ) {
        schedule(0);
      }
    }),
    useBibleSyncStore.subscribe((state, prev) => {
      if (state.reviewQueue.length < prev.reviewQueue.length) schedule(1_000);
    }),
  );
  const onAiStatus = () => {
    const now = canUseAi();
    if (now && !S.lastCanAi) schedule(0);
    S.lastCanAi = now;
  };
  S.unsubs.push(useOllamaStatusStore.subscribe(onAiStatus), useCloudKeyStatusStore.subscribe(onAiStatus));
  const project = useProjectStore.getState();
  if (project.activeProjectId) {
    switchProject(project.activeProjectId);
    onDocuments();
  }
  schedule(0);
  return uninstall;
}

function uninstall(): void {
  S.installed = false;
  for (const u of S.unsubs.splice(0)) u();
  if (S.timer !== null) clearTimeout(S.timer);
  S.timer = null;
  S.controller?.abort();
  S.controller = null;
}

// ── Public API ──────────────────────────────────────────────────────────────

/** Install once from App (idempotent). Returns the uninstaller. */
export function installBibleScanEngine(): () => void {
  return install();
}

/** Parts a Re-check all would send to the AI, with an estimate (no spend). */
export async function estimateRecheckAll(): Promise<{
  parts: number;
  estInTokens: number;
  maxOutTokens: number;
  callsLeftToday: number;
  hidden: number;
  model: string | null;
}> {
  const bible = useBibleStore.getState();
  const docs = planDocs().filter((d) => d.kind === "document" && !d.deletedAt);
  const seed = buildBibleSyncSeed(bible.data).seed;
  let parts = 0;
  let chars = 0;
  let hidden = 0;
  for (const d of docs) {
    if (isExcludedFromAi(d)) {
      hidden += 1;
      continue;
    }
    for (const c of chunkChapter(d.body ?? "").chunks) {
      parts += 1;
      chars += CHAPTER_SYNC_SYSTEM_PROMPT.length + seed.length + d.title.length + c.text.length + 60;
    }
  }
  const projectId = useProjectStore.getState().activeProjectId;
  const ledger = projectId ? await readLedger(projectId) : null;
  return {
    parts,
    estInTokens: estTokens(chars),
    maxOutTokens: parts * CHAPTER_SYNC_MAX_TOKENS,
    callsLeftToday: ledger ? aiCallsLeft(ledger, useSettingsStore.getState().backgroundBibleDailyCalls) : 0,
    hidden,
    model: backgroundModelLabel(),
  };
}

export const bibleScanEngine = {
  /** "Scan now": skip the warm-up and plan immediately. */
  scanNow(): void {
    S.readyAt = Date.now();
    schedule(0);
  },
  /** "Re-check all": forget AI checks (by hash) so every part is asked again, within the daily limit. */
  async recheckAll(): Promise<number> {
    const projectId = useProjectStore.getState().activeProjectId;
    if (!projectId) return 0;
    const n = await scanStateApi().clearAi(projectId);
    S.breaker = false;
    S.consecutiveFails = 0;
    this.scanNow();
    return n;
  },
  async pause(): Promise<void> {
    const projectId = S.projectId;
    if (!projectId) return;
    S.prefs = S.prefs.aiHold ? { paused: true, aiHold: true } : { paused: true };
    S.controller?.abort();
    publish({ state: "paused" });
    await scanStateApi().prefsSet(projectId, S.prefs);
  },
  /** Resume also clears the error circuit breaker. */
  async resume(): Promise<void> {
    const projectId = S.projectId;
    if (!projectId) return;
    S.prefs = S.prefs.aiHold ? { paused: false, aiHold: true } : { paused: false };
    S.breaker = false;
    S.consecutiveFails = 0;
    S.noKey = false;
    await scanStateApi().prefsSet(projectId, S.prefs);
    this.scanNow();
  },
  /** You agreed to cloud AI for this project (after an import): release the AI hold. */
  async allowAi(projectId?: string): Promise<void> {
    const id = projectId ?? S.projectId;
    if (!id) return;
    const api = scanStateApi();
    const cur = await api.prefsGet(id);
    await api.prefsSet(id, { paused: cur.paused });
    if (S.projectId === id) {
      S.prefs = { paused: S.prefs.paused };
      this.scanNow();
    }
  },
  isPaused(): boolean {
    return S.prefs.paused;
  },
  /** Current batch id (cards created by this scan session carry it). */
  batchId(): string {
    return S.batchId;
  },
};

/** Tests: run one engine step now and wait for it. */
export async function __tickBibleScanForTests(): Promise<void> {
  if (S.timer !== null) {
    clearTimeout(S.timer);
    S.timer = null;
  }
  await tick();
}

export function __resetBibleScanEngineForTests(): void {
  uninstall();
  S.projectId = null;
  S.readyAt = null;
  S.ticking = false;
  S.again = false;
  S.lastAiAt = 0;
  S.consecutiveFails = 0;
  S.breaker = false;
  S.noKey = false;
  S.edited = new Set();
  S.lastTypingAt = 0;
  S.bodies = new Map();
  S.excluded = new Map();
  S.prefs = { paused: false };
  S.batchId = newBatchId();
  useBibleScanStore.getState().reset();
}
