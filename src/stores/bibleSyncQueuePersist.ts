/**
 * Review queue persistence (per project, localStorage) — like the dismissed
 * keys, so a restart doesn't lose pending Bible decisions.
 *
 * - Write-through: every queue change rewrites the touched projects' slots
 *   (newest QUEUE_MAX items that fit QUEUE_MAX_BYTES kept; at most
 *   QUEUE_MAX_PROJECTS project slots, least recently written dropped).
 * - Project delete: the project's slot, queued items, dismissed keys,
 *   idle-sync memory and pending quiet updates are forgotten (review I4).
 * - Hydrate: when a project's Bible finishes loading, its stored items are
 *   re-queued, minus items whose target card no longer exists, creates that
 *   are already in the Bible, dismissed keys and malformed entries.
 */
import type { StoryBibleData } from "@/domain/bible/types";
import { forgetIdleProjectDocs } from "@/domain/bibleSync/idleSyncPersist";
import { forgetPendingQuietProject } from "@/domain/bibleSync/idlePendingPersist";
import { pruneStaleReviewItems } from "@/domain/bibleSync/reviewResolve";
import {
  BIBLE_SYNC_REVIEW_KINDS,
  type BibleSyncReviewItem,
} from "@/domain/bibleSync/types";
import { useBibleStore } from "@/stores/bibleStore";
import { useBibleSyncStore } from "@/stores/bibleSyncStore";
import { onProjectDeleted } from "@/stores/projectStore";

export const QUEUE_STORAGE_PREFIX = "dreamcatcher.bibleSync.queue.";
/** Most recent review items kept per project. */
export const QUEUE_MAX = 100;
/** Upper bound of one project's stored JSON (UTF-16 chars). */
export const QUEUE_MAX_BYTES = 64 * 1024;
/** Project slots kept in storage (least recently written dropped). */
export const QUEUE_MAX_PROJECTS = 20;
/** JSON array of slots, least recently written first. */
export const QUEUE_INDEX_KEY = "dreamcatcher.bibleSync.queueIndex";
const NO_PROJECT = "_";

const KINDS = new Set<string>(BIBLE_SYNC_REVIEW_KINDS);

/** Slots whose stored items were already merged into the in-memory queue. */
const hydratedSlots = new Set<string>();

function slotOf(projectId: string | null | undefined): string {
  return projectId || NO_PROJECT;
}

function storage(): Storage | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

function isItem(v: unknown): v is BibleSyncReviewItem {
  if (!v || typeof v !== "object") return false;
  const o = v as Record<string, unknown>;
  return (
    typeof o.id === "string" &&
    typeof o.kind === "string" &&
    KINDS.has(o.kind) &&
    typeof o.title === "string" &&
    typeof o.detail === "string" &&
    typeof o.createdAt === "number" &&
    (o.key === undefined || typeof o.key === "string")
  );
}

export function loadStoredQueue(slot: string): BibleSyncReviewItem[] {
  const ls = storage();
  if (!ls) return [];
  try {
    const raw = ls.getItem(QUEUE_STORAGE_PREFIX + slot);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter(isItem) : [];
  } catch {
    return [];
  }
}

/** Slots in write order (seeded from existing keys when there is no index). */
function readIndex(ls: Storage): string[] {
  try {
    const raw = ls.getItem(QUEUE_INDEX_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed.filter((x): x is string => typeof x === "string");
    }
  } catch {
    /* rebuild below */
  }
  const out: string[] = [];
  for (let i = 0; i < ls.length; i++) {
    const k = ls.key(i);
    if (k && k.startsWith(QUEUE_STORAGE_PREFIX)) out.push(k.slice(QUEUE_STORAGE_PREFIX.length));
  }
  return out;
}

function writeIndex(ls: Storage, slots: string[]): void {
  if (slots.length === 0) ls.removeItem(QUEUE_INDEX_KEY);
  else ls.setItem(QUEUE_INDEX_KEY, JSON.stringify(slots));
}

/** Newest items (≤ QUEUE_MAX) whose JSON fits QUEUE_MAX_BYTES. */
function boundedJson(items: BibleSyncReviewItem[]): string | null {
  let capped = items.slice(-QUEUE_MAX);
  let json = JSON.stringify(capped);
  while (capped.length > 0 && json.length > QUEUE_MAX_BYTES) {
    // Drop roughly the overflow share at once, at least one item.
    const drop = Math.max(1, Math.floor((capped.length * (json.length - QUEUE_MAX_BYTES)) / json.length));
    capped = capped.slice(drop);
    json = JSON.stringify(capped);
  }
  return capped.length ? json : null;
}

function saveStoredQueue(slot: string, items: BibleSyncReviewItem[]): void {
  const ls = storage();
  if (!ls) return;
  try {
    const json = boundedJson(items);
    const index = readIndex(ls).filter((s) => s !== slot);
    if (json === null) {
      ls.removeItem(QUEUE_STORAGE_PREFIX + slot);
    } else {
      ls.setItem(QUEUE_STORAGE_PREFIX + slot, json);
      index.push(slot);
      while (index.length > QUEUE_MAX_PROJECTS) {
        const old = index.shift()!;
        ls.removeItem(QUEUE_STORAGE_PREFIX + old);
      }
    }
    writeIndex(ls, index);
  } catch {
    /* quota / private mode: memory-only */
  }
}

/** A deleted project: forget its stored + queued items, dismissed keys and idle memory. */
export function forgetProjectReviewState(projectId: string): void {
  const slot = slotOf(projectId);
  useBibleSyncStore.getState().forgetProject(projectId);
  const ls = storage();
  if (ls) {
    try {
      ls.removeItem(QUEUE_STORAGE_PREFIX + slot);
      writeIndex(ls, readIndex(ls).filter((s) => s !== slot));
    } catch {
      /* ignore */
    }
  }
  hydratedSlots.delete(slot);
  forgetIdleProjectDocs(projectId);
  forgetPendingQuietProject(projectId);
}

/** Re-queue a project's stored items against its freshly loaded Bible. */
export function hydrateReviewQueue(projectId: string, data: StoryBibleData): void {
  const slot = slotOf(projectId);
  const sync = useBibleSyncStore.getState();
  const stored = loadStoredQueue(slot).filter(
    (i) => slotOf(i.projectId) === slot && !sync.isDismissed(projectId, i.key),
  );
  const kept = pruneStaleReviewItems(stored, data);
  hydratedSlots.add(slot);
  if (kept.length) sync.enqueue(kept);
  // Rewrite the slot so pruned items don't linger in storage.
  const inMemory = useBibleSyncStore
    .getState()
    .reviewQueue.filter((i) => slotOf(i.projectId) === slot);
  saveStoredQueue(slot, inMemory);
}

function persistSlots(queue: BibleSyncReviewItem[], slots: Set<string>): void {
  for (const slot of slots) {
    const mine = queue.filter((i) => slotOf(i.projectId) === slot);
    if (!hydratedSlots.has(slot)) {
      // Not loaded this session: keep what's stored, add the new items.
      const ids = new Set(mine.map((i) => i.id));
      const keys = new Set(mine.map((i) => i.key).filter(Boolean));
      const old = loadStoredQueue(slot).filter(
        (i) => !ids.has(i.id) && !(i.key && keys.has(i.key)),
      );
      const dismissed = new Set(useBibleSyncStore.getState().dismissedKeysFor(
        slot === NO_PROJECT ? null : slot,
      ));
      saveStoredQueue(slot, [...old.filter((i) => !i.key || !dismissed.has(i.key)), ...mine]);
    } else {
      saveStoredQueue(slot, mine);
    }
  }
}

/**
 * Wire write-through + hydrate-on-load. Idempotent per call site; returns
 * an uninstaller.
 */
export function installReviewQueuePersistence(): () => void {
  const unsubQueue = useBibleSyncStore.subscribe((s, prev) => {
    if (s.reviewQueue === prev.reviewQueue) return;
    const slots = new Set<string>();
    for (const i of s.reviewQueue) slots.add(slotOf(i.projectId));
    for (const i of prev.reviewQueue) slots.add(slotOf(i.projectId));
    // Only slots whose items changed.
    for (const slot of [...slots]) {
      const a = s.reviewQueue.filter((i) => slotOf(i.projectId) === slot);
      const b = prev.reviewQueue.filter((i) => slotOf(i.projectId) === slot);
      if (a.length === b.length && a.every((x, k) => x === b[k])) slots.delete(slot);
    }
    if (slots.size) persistSlots(s.reviewQueue, slots);
  });
  const maybeHydrate = () => {
    const b = useBibleStore.getState();
    if (b.projectId && b.hydrated && !hydratedSlots.has(slotOf(b.projectId))) {
      hydrateReviewQueue(b.projectId, b.data);
    }
  };
  const unsubBible = useBibleStore.subscribe((s, prev) => {
    if (s.projectId !== prev.projectId || s.hydrated !== prev.hydrated) maybeHydrate();
  });
  maybeHydrate();
  const unsubDelete = onProjectDeleted(forgetProjectReviewState);
  return () => {
    unsubQueue();
    unsubBible();
    unsubDelete();
  };
}

export function __resetReviewQueuePersistenceForTests(): void {
  hydratedSlots.clear();
}
