/**
 * Crash-recovery journal for manuscript edits.
 *
 * Every local body change is written (debounced, JOURNAL_DEBOUNCE_MS, but at
 * least every JOURNAL_MAX_WAIT_MS while typing continues) to a small local
 * journal keyed by project + document. A DB save that confirms that revision
 * clears the entry. So if the app is force-quit, killed (SIGKILL can't be
 * intercepted), crashes, or the OS logs out without a catchable event, the
 * unsaved text survives and is restored the next time the project opens
 * (see projectStore.openProject).
 *
 * Storage: a file per document under the app data dir via Tauri commands
 * (`journal_*`, src-tauri/src/commands/journal.rs); localStorage in the
 * browser/dev build. Local only; nothing is sent anywhere.
 *
 * Revisions: `rev` is the in-session local revision (projectStore
 * localRevisions, or the Story Bible's edit generation). Across sessions,
 * `baseHash` (hash of the DB body the edits were based on) and `writtenAt`
 * decide whether an entry is newer than the DB.
 *
 * Slots: each document has one *main* slot that normal edits overwrite and a
 * confirmed save clears. Recovered text that is not restored right away (the
 * user is asked, the chapter is in the Recycling Bin, or it already has newer
 * text) is moved to its own *held* slot (`<doc>__held_<writtenAt>`), which
 * edits and saves never touch; it stays until the user restores or discards it
 * (or the DB already has that text), so it can't be lost by later typing.
 *
 * Story Bible: journaled like a document under `bibleJournalId(projectId)`
 * with `kind: "bible"` (body = the Bible JSON); see bibleStore.
 */
import { invoke } from "@tauri-apps/api/core";

export const JOURNAL_DEBOUNCE_MS = 300;
export const JOURNAL_MAX_WAIT_MS = 1000;

export type JournalEntry = {
  v: 1;
  projectId: string;
  docId: string;
  /** In-session local revision of `body`. */
  rev: number;
  /** Epoch ms when this entry was written. */
  writtenAt: number;
  /** bodyHash of the DB body these edits were based on ("" if unknown). */
  baseHash: string;
  body: string;
  /** "bible" for the Story Bible entry; absent for manuscript documents. */
  kind?: "bible";
  /** A recovered entry parked until the user restores or discards it. */
  held?: boolean;
};

/** Journal "document id" of a project's Story Bible. */
export function bibleJournalId(projectId: string): string {
  return `bible-${projectId}`;
}

/** Storage slot of an entry: the doc's main slot, or its own held slot. */
export function journalSlot(
  e: Pick<JournalEntry, "docId" | "writtenAt"> & { held?: boolean },
): string {
  return e.held ? `${e.docId}__held_${Math.trunc(e.writtenAt)}` : e.docId;
}

type JournalBackend = {
  write: (entry: JournalEntry) => Promise<void>;
  /** Remove one slot (see journalSlot). */
  remove: (projectId: string, slot: string) => Promise<void>;
  list: (projectId: string) => Promise<JournalEntry[]>;
};

/** Cheap content fingerprint (FNV-1a 32-bit + length). */
export function bodyHash(body: string | null | undefined): string {
  const s = body ?? "";
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${h.toString(16)}:${s.length}`;
}

export type RecoveryDecision = "restore" | "ask" | "discard" | "missing";

/**
 * Should a journal entry left from an earlier session replace the DB body?
 * - DB already has that text → discard.
 * - DB still holds the body the edits were based on → restore (newer).
 * - Otherwise the DB changed after the journal's base: restore only if the
 *   journal was written after the DB copy; if not, ask the user.
 */
export function decideRecovery(
  entry: JournalEntry,
  db: { body: string; updatedAt: string } | null,
): RecoveryDecision {
  if (!db) return "missing";
  const dbBody = db.body ?? "";
  if (entry.body === dbBody) return "discard";
  if (entry.baseHash && entry.baseHash === bodyHash(dbBody)) return "restore";
  const dbTime = Date.parse(db.updatedAt);
  if (Number.isNaN(dbTime)) return "ask";
  return entry.writtenAt >= dbTime ? "restore" : "ask";
}

function isEntry(x: unknown): x is JournalEntry {
  if (!x || typeof x !== "object") return false;
  const e = x as Record<string, unknown>;
  return (
    e.v === 1 &&
    typeof e.projectId === "string" &&
    typeof e.docId === "string" &&
    typeof e.rev === "number" &&
    typeof e.writtenAt === "number" &&
    typeof e.baseHash === "string" &&
    typeof e.body === "string" &&
    (e.kind === undefined || e.kind === "bible") &&
    (e.held === undefined || typeof e.held === "boolean")
  );
}

function parseEntries(raw: string[]): JournalEntry[] {
  const out: JournalEntry[] = [];
  for (const r of raw) {
    try {
      const e: unknown = JSON.parse(r);
      if (isEntry(e)) out.push(e);
    } catch {
      // Corrupt/partial file: ignore (the DB copy stands).
    }
  }
  return out;
}

const LS_PREFIX = "dc.journal.v1.";

const localStorageBackend: JournalBackend = {
  async write(entry) {
    localStorage.setItem(
      `${LS_PREFIX}${entry.projectId}.${journalSlot(entry)}`,
      JSON.stringify(entry),
    );
  },
  async remove(projectId, slot) {
    localStorage.removeItem(`${LS_PREFIX}${projectId}.${slot}`);
  },
  async list(projectId) {
    const prefix = `${LS_PREFIX}${projectId}.`;
    const raw: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(prefix)) {
        const v = localStorage.getItem(key);
        if (v) raw.push(v);
      }
    }
    return parseEntries(raw);
  },
};

const tauriBackend: JournalBackend = {
  async write(entry) {
    await invoke("journal_write", {
      projectId: entry.projectId,
      docId: journalSlot(entry),
      contents: JSON.stringify(entry),
    });
  },
  async remove(projectId, slot) {
    await invoke("journal_remove", { projectId, docId: slot });
  },
  async list(projectId) {
    return parseEntries(await invoke<string[]>("journal_list", { projectId }));
  },
};

function backend(): JournalBackend {
  const tauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
  return tauri ? tauriBackend : localStorageBackend;
}

type DocJournal = {
  projectId: string;
  kind?: "bible";
  rev: number;
  /** Newest body, or a builder called only when the entry is written. */
  body: string | (() => string);
  /** A write is due (debounce timer running). */
  pending: boolean;
  /** An entry for this doc exists (or may exist) in storage. */
  onDisk: boolean;
  timer: ReturnType<typeof setTimeout> | null;
  firstPendingAt: number | null;
};

const docs = new Map<string, DocJournal>();
/** bodyHash of the newest body known to be in the DB, per doc. */
const confirmedHash = new Map<string, { hash: string; projectId?: string }>();
/** Docs whose main slot this session has written (so a listed entry is ours). */
const writtenThisSession = new Set<string>();
/** Per-slot op chain so a remove can never overtake an earlier write. */
const chains = new Map<string, Promise<void>>();

function chainKey(projectId: string, slot: string): string {
  return `${projectId}/${slot}`;
}

function enqueue(
  projectId: string,
  slot: string,
  op: () => Promise<void>,
): Promise<void> {
  const key = chainKey(projectId, slot);
  const prev = chains.get(key) ?? Promise.resolve();
  const next: Promise<void> = prev
    .then(op)
    .catch((err) => {
      console.warn("edit journal write failed", err);
    })
    .finally(() => {
      // Settled and nothing queued behind it: drop the bookkeeping (M4).
      if (chains.get(key) === next) chains.delete(key);
    });
  chains.set(key, next);
  return next;
}

function resolveBody(body: string | (() => string)): string {
  return typeof body === "function" ? body() : body;
}

function schedule(docId: string, st: DocJournal): void {
  const now = Date.now();
  st.pending = true;
  if (st.firstPendingAt == null) st.firstPendingAt = now;
  if (st.timer) clearTimeout(st.timer);
  const wait = Math.max(
    0,
    Math.min(JOURNAL_DEBOUNCE_MS, st.firstPendingAt + JOURNAL_MAX_WAIT_MS - now),
  );
  st.timer = setTimeout(() => {
    void writeNow(docId);
  }, wait);
}

function writeNow(docId: string): Promise<void> {
  const st = docs.get(docId);
  if (!st) return Promise.resolve();
  // Nothing new to write: still let callers (quit) wait for an in-flight write.
  if (!st.pending) return chains.get(chainKey(st.projectId, docId)) ?? Promise.resolve();
  if (st.timer) clearTimeout(st.timer);
  st.timer = null;
  st.pending = false;
  st.firstPendingAt = null;
  st.onDisk = true;
  let body: string;
  try {
    body = resolveBody(st.body);
  } catch (err) {
    console.warn("edit journal: could not serialize body", err);
    return Promise.resolve();
  }
  st.body = body;
  writtenThisSession.add(docId);
  const entry: JournalEntry = {
    v: 1,
    projectId: st.projectId,
    docId,
    rev: st.rev,
    writtenAt: Date.now(),
    baseHash: confirmedHash.get(docId)?.hash ?? "",
    body,
    ...(st.kind ? { kind: st.kind } : {}),
  };
  return enqueue(st.projectId, docId, () => backend().write(entry));
}

/** Test-only view of the in-memory bookkeeping sizes. */
export function journalStateSizeForTests(): {
  docs: number;
  chains: number;
  confirmedFor: (projectId: string) => number;
} {
  return {
    docs: docs.size,
    chains: chains.size,
    confirmedFor: (projectId) =>
      [...confirmedHash.values()].filter((c) => c.projectId === projectId).length,
  };
}

export const editJournal = {
  /**
   * A local (not yet confirmed saved) body for `docId` at revision `rev`.
   * `body` may be a builder (e.g. the Story Bible JSON), called only when
   * the debounced entry is written.
   */
  noteLocalBody(
    projectId: string,
    docId: string,
    rev: number,
    body: string | (() => string),
    kind?: "bible",
  ): void {
    const st: DocJournal = docs.get(docId) ?? {
      projectId,
      rev,
      body,
      pending: false,
      onDisk: false,
      timer: null,
      firstPendingAt: null,
    };
    st.projectId = projectId;
    st.rev = rev;
    st.body = body;
    if (kind) st.kind = kind;
    docs.set(docId, st);
    schedule(docId, st);
  },

  /** The DB holds `body` for `docId` (open/relist): the base for new edits. */
  noteConfirmedBody(docId: string, body: string, projectId?: string): void {
    const prevProject = confirmedHash.get(docId)?.projectId;
    confirmedHash.set(docId, { hash: bodyHash(body), projectId: projectId ?? prevProject });
  },

  /**
   * The DB confirmed revision `rev` (`body`). Clears the main entry unless a
   * newer revision is journaled; then re-bases that entry on the saved body.
   * Held entries are never touched here.
   */
  async noteSaved(docId: string, rev: number, body: string): Promise<void> {
    const st = docs.get(docId);
    const prevProject = confirmedHash.get(docId)?.projectId;
    confirmedHash.set(docId, {
      hash: bodyHash(body),
      projectId: st?.projectId ?? prevProject,
    });
    if (!st) return;
    if (st.rev <= rev) {
      if (st.timer) clearTimeout(st.timer);
      docs.delete(docId);
      if (st.onDisk) {
        await enqueue(st.projectId, docId, () => backend().remove(st.projectId, docId));
      }
      return;
    }
    if (!st.pending) schedule(docId, st);
  },

  /**
   * Track a main-slot entry found at project open that is being restored, so
   * the confirming save clears it.
   */
  adopt(entry: JournalEntry): void {
    docs.set(entry.docId, {
      projectId: entry.projectId,
      ...(entry.kind ? { kind: entry.kind } : {}),
      rev: 0,
      body: entry.body,
      pending: false,
      onDisk: true,
      timer: null,
      firstPendingAt: null,
    });
  },

  /**
   * Park a recovered entry in its own held slot, where later edits and saves
   * of the document can't overwrite or clear it (C1). `dropMain` also removes
   * the main-slot copy (only when this session has no newer text for the doc:
   * the main slot then holds nothing but this entry).
   */
  async hold(entry: JournalEntry, opts: { dropMain: boolean }): Promise<JournalEntry> {
    const held: JournalEntry = { ...entry, held: true };
    await enqueue(entry.projectId, journalSlot(held), () => backend().write(held));
    if (opts.dropMain && !entry.held) {
      const st = docs.get(entry.docId);
      if (st && !st.pending && st.rev === 0) docs.delete(entry.docId);
      await enqueue(entry.projectId, entry.docId, () =>
        backend().remove(entry.projectId, entry.docId),
      );
    }
    return held;
  },

  /** Remove exactly this entry's slot (restored, discarded, or already in the DB). */
  async discard(entry: JournalEntry): Promise<void> {
    const slot = journalSlot(entry);
    if (!entry.held) {
      const st = docs.get(entry.docId);
      if (st && !st.pending && st.rev === 0) docs.delete(entry.docId);
    }
    await enqueue(entry.projectId, slot, () => backend().remove(entry.projectId, slot));
  },

  /**
   * True if this session has written `docId`'s main slot, i.e. a main entry
   * listed now is this session's own (managed by its saves), not one left by
   * an earlier session.
   */
  wroteThisSession(docId: string): boolean {
    return writtenThisSession.has(docId);
  },

  /** Write every pending entry now (blur, quit). */
  async flushWrites(): Promise<void> {
    await Promise.all([...docs.keys()].map((id) => writeNow(id)));
  },

  /** Drop every entry of a document, held ones included (purged). */
  async forget(projectId: string, docId: string): Promise<void> {
    const st = docs.get(docId);
    if (st?.timer) clearTimeout(st.timer);
    docs.delete(docId);
    confirmedHash.delete(docId);
    writtenThisSession.delete(docId);
    const held = (await editJournal.list(projectId)).filter(
      (e) => e.held && e.docId === docId,
    );
    await Promise.all([
      enqueue(projectId, docId, () => backend().remove(projectId, docId)),
      ...held.map((e) => editJournal.discard(e)),
    ]);
  },

  /** Drop every entry of a permanently deleted project. */
  async forgetProject(projectId: string): Promise<void> {
    for (const [docId, st] of docs) {
      if (st.projectId !== projectId) continue;
      if (st.timer) clearTimeout(st.timer);
      docs.delete(docId);
    }
    const entries = await editJournal.list(projectId);
    await Promise.all(entries.map((e) => editJournal.discard(e)));
  },

  /**
   * Forget in-memory bookkeeping of other projects' documents that have
   * nothing pending (M4). Storage is untouched.
   */
  pruneExcept(projectId: string | null): void {
    for (const [docId, c] of confirmedHash) {
      if (c.projectId && c.projectId !== projectId && !docs.has(docId)) {
        confirmedHash.delete(docId);
      }
    }
  },

  async list(projectId: string): Promise<JournalEntry[]> {
    try {
      return await backend().list(projectId);
    } catch (err) {
      console.warn("edit journal list failed", err);
      return [];
    }
  },
};
