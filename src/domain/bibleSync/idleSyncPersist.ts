/**
 * Per-document idle-sync memory that survives a restart (item 5): the content
 * hash of the last AI-answered sync, a hashed word sketch of that text for the
 * gate, and when the doc last cost an AI call. Stored in localStorage.
 *
 * Bounds (review I4): no manuscript words are stored — only IDLE_SKETCH_BUCKETS
 * hashed word-count buckets per doc (a few KB) — capped to the
 * IDLE_SYNC_MAX_DOCS most recently touched documents and IDLE_SYNC_MAX_BYTES
 * in total. Each doc records its project, so deleting a project forgets its
 * docs (forgetIdleProjectDocs).
 */

export const IDLE_SYNC_STORAGE_KEY = "dreamcatcher.bibleSync.idle.v2";
/** v1 stored a plain word map per doc (15–20 KB each); removed on first write. */
const LEGACY_KEYS = ["dreamcatcher.bibleSync.idle.v1"];
export const IDLE_SYNC_MAX_DOCS = 30;
/** Upper bound for the whole stored JSON (UTF-16 chars ≈ bytes for ASCII). */
export const IDLE_SYNC_MAX_BYTES = 96 * 1024;
export const IDLE_SKETCH_BUCKETS = 1024;

export type IdleDocState = {
  /** Project the doc belonged to when last written (for delete cleanup). */
  projectId?: string | null;
  hash?: string;
  /**
   * Word counts of the last synced capped tail, hashed into
   * IDLE_SKETCH_BUCKETS buckets (see encodeSketch). Not reversible to text.
   */
  sketch?: string;
  /** Epoch ms of the last AI request for this doc (idle or manual). */
  lastAiAt?: number;
  /** Epoch ms of the last write (LRU). */
  touchedAt: number;
};

type Stored = { v: 2; docs: Record<string, IdleDocState> };

function storage(): Storage | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}

/** FNV-1a 32-bit bucket of a word. */
export function sketchBucket(word: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < word.length; i++) {
    h ^= word.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) % IDLE_SKETCH_BUCKETS;
}

/** Word multiset → bucket counts (keys are bucket indexes as strings). */
export function bucketizeWords(words: Map<string, number>): Map<string, number> {
  const out = new Map<string, number>();
  for (const [w, n] of words) {
    const k = String(sketchBucket(w));
    out.set(k, (out.get(k) ?? 0) + n);
  }
  return out;
}

/** Dense base-36 counts, "" for an empty bucket, comma separated. */
export function encodeSketch(buckets: Map<string, number>): string {
  const parts: string[] = [];
  for (let i = 0; i < IDLE_SKETCH_BUCKETS; i++) {
    const n = buckets.get(String(i)) ?? 0;
    parts.push(n > 0 ? n.toString(36) : "");
  }
  return parts.join(",").replace(/,+$/, "");
}

export function decodeSketch(sketch: string): Map<string, number> | null {
  if (typeof sketch !== "string") return null;
  const parts = sketch.split(",");
  if (parts.length > IDLE_SKETCH_BUCKETS) return null;
  const out = new Map<string, number>();
  for (let i = 0; i < parts.length; i++) {
    if (!parts[i]) continue;
    const n = parseInt(parts[i]!, 36);
    if (!Number.isFinite(n) || n < 0) return null;
    if (n > 0) out.set(String(i), n);
  }
  return out;
}

function readAll(): Record<string, IdleDocState> {
  const ls = storage();
  if (!ls) return {};
  try {
    const raw = ls.getItem(IDLE_SYNC_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<Stored> | null;
    if (!parsed || typeof parsed !== "object" || !parsed.docs) return {};
    if (typeof parsed.docs !== "object") return {};
    return parsed.docs as Record<string, IdleDocState>;
  } catch {
    return {};
  }
}

const payload = (d: Record<string, IdleDocState>) =>
  JSON.stringify({ v: 2, docs: d } satisfies Stored);

/** Newest docs whose JSON fits IDLE_SYNC_MAX_BYTES. */
function withinBytes(docs: Record<string, IdleDocState>): Record<string, IdleDocState> {
  let current = docs;
  let json = payload(current);
  if (json.length <= IDLE_SYNC_MAX_BYTES) return current;
  const entries = Object.entries(docs).sort(
    (a, b) => (b[1].touchedAt ?? 0) - (a[1].touchedAt ?? 0),
  );
  while (entries.length > 0 && json.length > IDLE_SYNC_MAX_BYTES) {
    entries.pop();
    current = Object.fromEntries(entries);
    json = payload(current);
  }
  return current;
}

function writeAll(docs: Record<string, IdleDocState>): void {
  const ls = storage();
  if (!ls) return;
  for (const k of LEGACY_KEYS) {
    try {
      ls.removeItem(k);
    } catch {
      /* ignore */
    }
  }
  const bounded = withinBytes(docs);
  try {
    if (Object.keys(bounded).length === 0) ls.removeItem(IDLE_SYNC_STORAGE_KEY);
    else ls.setItem(IDLE_SYNC_STORAGE_KEY, payload(bounded));
  } catch {
    // Quota: keep only the newest half and try once more; else give up
    // (this is a cost optimisation, never required state).
    try {
      ls.setItem(IDLE_SYNC_STORAGE_KEY, payload(newest(bounded, IDLE_SYNC_MAX_DOCS / 2)));
    } catch {
      /* ignore */
    }
  }
}

function newest(
  docs: Record<string, IdleDocState>,
  max: number,
): Record<string, IdleDocState> {
  const entries = Object.entries(docs);
  if (entries.length <= max) return docs;
  entries.sort((a, b) => (b[1].touchedAt ?? 0) - (a[1].touchedAt ?? 0));
  return Object.fromEntries(entries.slice(0, max));
}

export function loadIdleDocState(docId: string): IdleDocState | null {
  const st = readAll()[docId];
  return st && typeof st === "object" ? st : null;
}

/** Merge `patch` into the doc's stored state (LRU- and byte-capped). */
export function saveIdleDocState(
  docId: string,
  patch: Partial<Omit<IdleDocState, "touchedAt">>,
): void {
  const docs = readAll();
  const next: IdleDocState = { ...(docs[docId] ?? {}), touchedAt: Date.now() };
  for (const [k, v] of Object.entries(patch)) {
    // An unknown project (undefined) never erases a known one.
    if (v !== undefined) (next as Record<string, unknown>)[k] = v;
  }
  docs[docId] = next;
  writeAll(newest(docs, IDLE_SYNC_MAX_DOCS));
}

/** Forget every stored doc of a deleted project. */
export function forgetIdleProjectDocs(projectId: string): void {
  const docs = readAll();
  let changed = false;
  for (const [id, st] of Object.entries(docs)) {
    if (st && st.projectId === projectId) {
      delete docs[id];
      changed = true;
    }
  }
  if (changed) writeAll(docs);
}

export function clearIdleSyncStorage(): void {
  try {
    storage()?.removeItem(IDLE_SYNC_STORAGE_KEY);
    for (const k of LEGACY_KEYS) storage()?.removeItem(k);
  } catch {
    /* ignore */
  }
}
