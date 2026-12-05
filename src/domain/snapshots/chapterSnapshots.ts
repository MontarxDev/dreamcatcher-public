/**
 * Chapter snapshots: a copy of a chapter's body saved automatically before an
 * AI change (Rewrite/Expand replace, cleanup, Change POV). Stored per project
 * in IndexedDB (memory fallback in tests/old webviews), capped per chapter.
 * A `groupId` ties the snapshots of one whole-story change together so it can
 * be undone at once.
 */

export type SnapshotReason = "rewrite" | "expand" | "cleanup" | "pov" | "manual" | "restore";

export type ChapterSnapshot = {
  id: string;
  projectId: string;
  documentId: string;
  title: string;
  body: string;
  reason: SnapshotReason;
  label: string;
  createdAt: string;
  groupId?: string;
};

export const MAX_SNAPSHOTS_PER_CHAPTER = 15;

type Kv = {
  get(key: string): Promise<ChapterSnapshot[] | undefined>;
  set(key: string, value: ChapterSnapshot[]): Promise<void>;
};

function memoryKv(): Kv {
  const m = new Map<string, ChapterSnapshot[]>();
  return {
    get: async (k) => m.get(k),
    set: async (k, v) => void m.set(k, v),
  };
}

function idbKv(): Kv | null {
  if (typeof indexedDB === "undefined") return null;
  let dbp: Promise<IDBDatabase> | null = null;
  const db = () =>
    (dbp ??= new Promise((resolve, reject) => {
      const req = indexedDB.open("dreamcatcher-snapshots", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("projects");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    }));
  const run = <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) =>
    db().then(
      (d) =>
        new Promise<T>((resolve, reject) => {
          const r = fn(d.transaction("projects", mode).objectStore("projects"));
          r.onsuccess = () => resolve(r.result);
          r.onerror = () => reject(r.error);
        }),
    );
  return {
    get: (k) => run("readonly", (s) => s.get(k) as IDBRequest<ChapterSnapshot[] | undefined>),
    set: async (k, v) => void (await run("readwrite", (s) => s.put(v, k))),
  };
}

let kv: Kv | null = null;
function store(): Kv {
  if (kv) return kv;
  const idb = idbKv();
  kv = idb ?? memoryKv();
  return kv;
}

/** Tests: swap in a fresh memory store. */
export function resetSnapshotStoreForTests(): void {
  kv = memoryKv();
}

let chain: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const next = chain.then(fn, fn);
  chain = next.catch(() => undefined);
  return next;
}

async function load(projectId: string): Promise<ChapterSnapshot[]> {
  try {
    return (await store().get(projectId)) ?? [];
  } catch {
    kv = memoryKv();
    return [];
  }
}

export async function saveSnapshots(
  items: Omit<ChapterSnapshot, "id" | "createdAt">[],
): Promise<ChapterSnapshot[]> {
  if (!items.length) return [];
  const projectId = items[0]!.projectId;
  return serial(async () => {
    const all = await load(projectId);
    const at = new Date().toISOString();
    const made = items.map((i) => ({ ...i, id: crypto.randomUUID(), createdAt: at }));
    let next = [...all, ...made];
    // Cap per chapter: drop the oldest beyond the limit.
    const byDoc = new Map<string, ChapterSnapshot[]>();
    for (const s of next) byDoc.set(s.documentId, [...(byDoc.get(s.documentId) ?? []), s]);
    const drop = new Set<string>();
    for (const list of byDoc.values()) {
      list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      for (const s of list.slice(0, Math.max(0, list.length - MAX_SNAPSHOTS_PER_CHAPTER))) drop.add(s.id);
    }
    next = next.filter((s) => !drop.has(s.id));
    await store().set(projectId, next);
    return made;
  });
}

export async function saveSnapshot(
  item: Omit<ChapterSnapshot, "id" | "createdAt">,
): Promise<ChapterSnapshot> {
  return (await saveSnapshots([item]))[0]!;
}

/** Newest first. */
export async function listSnapshots(projectId: string, documentId?: string): Promise<ChapterSnapshot[]> {
  const all = await load(projectId);
  return all
    .filter((s) => !documentId || s.documentId === documentId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getSnapshot(projectId: string, id: string): Promise<ChapterSnapshot | null> {
  return (await load(projectId)).find((s) => s.id === id) ?? null;
}

export async function snapshotGroup(projectId: string, groupId: string): Promise<ChapterSnapshot[]> {
  return (await load(projectId)).filter((s) => s.groupId === groupId);
}
