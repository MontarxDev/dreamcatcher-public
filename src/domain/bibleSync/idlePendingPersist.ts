/**
 * Pending quiet (idle) Story Bible updates that must survive a restart: one
 * entry per chapter with its project, when it was due and — once stamped at
 * quit / carry time — a hash of the chapter text it was planned for. No
 * manuscript text is stored. localStorage, like idleSyncPersist and the review
 * queue. See idleChapterSync (write-through + resume).
 */

export const PENDING_QUIET_STORAGE_KEY = "dreamcatcher.bibleSync.idlePending.v1";
/** Most recently written entries kept. */
export const PENDING_QUIET_MAX = 30;

export type PendingQuietEntry = {
  projectId: string;
  /** Epoch ms the quiet update was due to fire. */
  dueAt: number;
  /** chapterSyncHash of the chapter text it was planned for (when known). */
  hash?: string;
  /** Epoch ms of the last write (LRU). */
  savedAt: number;
};

type Stored = { v: 1; entries: Record<string, PendingQuietEntry> };

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

function isEntry(v: unknown): v is PendingQuietEntry {
  if (!v || typeof v !== "object") return false;
  const o = v as Record<string, unknown>;
  return (
    typeof o.projectId === "string" &&
    o.projectId !== "" &&
    typeof o.dueAt === "number" &&
    Number.isFinite(o.dueAt) &&
    typeof o.savedAt === "number" &&
    (o.hash === undefined || typeof o.hash === "string")
  );
}

/** Every stored entry by chapter id (malformed ones left out). */
export function loadPendingQuiet(): Record<string, PendingQuietEntry> {
  const ls = storage();
  if (!ls) return {};
  try {
    const raw = ls.getItem(PENDING_QUIET_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<Stored> | null;
    const entries = parsed && typeof parsed === "object" ? parsed.entries : null;
    if (!entries || typeof entries !== "object") return {};
    const out: Record<string, PendingQuietEntry> = {};
    for (const [docId, e] of Object.entries(entries)) {
      if (isEntry(e)) out[docId] = e;
    }
    return out;
  } catch {
    return {};
  }
}

function writeAll(entries: Record<string, PendingQuietEntry>): void {
  const ls = storage();
  if (!ls) return;
  let list = Object.entries(entries);
  if (list.length > PENDING_QUIET_MAX) {
    list = list.sort((a, b) => b[1].savedAt - a[1].savedAt).slice(0, PENDING_QUIET_MAX);
  }
  try {
    if (list.length === 0) ls.removeItem(PENDING_QUIET_STORAGE_KEY);
    else {
      ls.setItem(
        PENDING_QUIET_STORAGE_KEY,
        JSON.stringify({ v: 1, entries: Object.fromEntries(list) } satisfies Stored),
      );
    }
  } catch {
    /* quota / private mode: a lost pending update is a missed optimisation only */
  }
}

/** Entries of one project, oldest due first. */
export function pendingQuietFor(
  projectId: string,
): (PendingQuietEntry & { docId: string })[] {
  return Object.entries(loadPendingQuiet())
    .filter(([, e]) => e.projectId === projectId)
    .map(([docId, e]) => ({ docId, ...e }))
    .sort((a, b) => a.dueAt - b.dueAt);
}

/**
 * Record (or move) the pending quiet update of `docId`. `hash` undefined keeps
 * a stored hash of the same project; null clears it.
 */
export function savePendingQuiet(
  docId: string,
  patch: { projectId: string; dueAt: number; hash?: string | null; savedAt?: number },
): void {
  const all = loadPendingQuiet();
  const prev = all[docId];
  const keepHash = patch.hash === undefined && prev?.projectId === patch.projectId;
  const hash = patch.hash ?? (keepHash ? prev?.hash : undefined);
  all[docId] = {
    projectId: patch.projectId,
    dueAt: patch.dueAt,
    ...(hash ? { hash } : {}),
    savedAt: patch.savedAt ?? Date.now(),
  };
  writeAll(all);
}

export function forgetPendingQuiet(docId: string): void {
  const all = loadPendingQuiet();
  if (!(docId in all)) return;
  delete all[docId];
  writeAll(all);
}

/** Forget every pending quiet update of a (deleted) project. */
export function forgetPendingQuietProject(projectId: string): void {
  const all = loadPendingQuiet();
  let changed = false;
  for (const [docId, e] of Object.entries(all)) {
    if (e.projectId === projectId) {
      delete all[docId];
      changed = true;
    }
  }
  if (changed) writeAll(all);
}

export function clearPendingQuietStorage(): void {
  try {
    storage()?.removeItem(PENDING_QUIET_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}
