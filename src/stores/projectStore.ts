import { create } from "zustand";
import { projectsApi } from "@/domain/projects/api";
import type { DocumentNode, Project, SaveStatus } from "@/domain/projects/types";
import {
  flushAllPendingSaves,
  registerPendingProbe,
  registerRetryFlush,
} from "@/lib/flushPendingSaves";
import {
  decideRecovery,
  editJournal,
  journalSlot,
  type JournalEntry,
} from "@/lib/editJournal";
import { applyHtmlAsEditorEdit } from "@/lib/applyHtmlToEditor";
import { getEditorForDocument } from "@/lib/editorRegistry";
import { flushPendingManuscriptSave } from "@/lib/flushPendingSaves";
import { bodyToEditorHtml } from "@/lib/wordCount";
import { toast } from "@/stores/toastStore";

function errText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/**
 * The document no longer exists in the DB (purged): retrying can never
 * succeed. Only the DB's own not-found error for a document counts
 * (`DbError::NotFound("document …")`); an I/O error such as "No such file or
 * directory" or a SQLite "no such table" must keep the text for retry (I3).
 */
function isDocumentGone(err: unknown): boolean {
  return /\bnot found: document\b/i.test(errText(err));
}

function formatUpdatedLabel(iso: string): string {
  const then = new Date(iso).getTime();
  const diff = Date.now() - then;
  if (Number.isNaN(diff) || diff < 60_000) return "just now";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} min ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} h ago`;
  return `${Math.floor(diff / 86_400_000)} d ago`;
}

type ProjectState = {
  projects: Project[];
  documents: DocumentNode[];
  activeProjectId: string | null;
  activeDocumentId: string | null;
  hydrated: boolean;
  /**
   * Project opens / creates / closes still running (incl. the crash-journal
   * recovery after an open). Non-zero = mid-switch: background work that
   * depends on the open project (e.g. resuming quiet Bible updates) waits.
   */
  navInFlight: number;
  liveWordCount: number;
  /**
   * Manuscript bodies whose last save failed, keyed by doc id. The text stays
   * here (and in `documents`) until a later save succeeds; every flush retries.
   */
  unsavedBodies: Record<string, string>;
  /**
   * Per-doc edit revisions (R1). `localRevisions[id]` bumps on every local body
   * change (`setDocumentBodyLocal`); `savedRevisions[id]` is the newest local
   * revision confirmed written to the DB. local > saved means the store holds
   * text the DB may not have yet (dirty or save in flight).
   */
  localRevisions: Record<string, number>;
  savedRevisions: Record<string, number>;
  /** Number of DB body writes in flight per doc (drives "saving"). */
  savingCounts: Record<string, number>;
  /** Wall clock of the last confirmed save, per document. Never set on failure. */
  lastSavedAt: Record<string, number>;
  /** Why the last save failed, per document. Cleared only after a later save succeeds. */
  saveErrors: Record<string, string>;
  /**
   * Save status of one document, derived from its own state only (R5, M7):
   * "error" while a failed body awaits retry, "saving" while a write is in
   * flight, "dirty" while it holds edits the DB hasn't confirmed, else "saved".
   */
  saveStatusFor: (id: string | null | undefined) => SaveStatus;
  loadProjects: () => Promise<void>;
  createProject: (name?: string) => Promise<Project>;
  openProject: (id: string) => Promise<void>;
  closeProject: () => Promise<void>;
  renameProject: (id: string, name: string) => Promise<void>;
  deleteProject: (id: string) => Promise<void>;
  createDocument: (title?: string, kind?: string) => Promise<void>;
  selectDocument: (id: string) => Promise<void>;
  renameDocument: (id: string, title: string) => Promise<void>;
  setDocumentExcludeFromAi: (
    id: string,
    excludeFromAi: boolean,
  ) => Promise<void>;
  deleteDocument: (id: string) => Promise<void>;
  reorderDocuments: (orderedIds: string[]) => Promise<void>;
  setDocumentBodyLocal: (id: string, body: string) => void;
  /** Resolves true on success; on failure keeps the body in `unsavedBodies`, toasts, resolves false. */
  persistDocumentBody: (id: string, body: string) => Promise<boolean>;
  /** Re-attempt saves that failed earlier. Resolves false if any still fail. */
  retryUnsavedBodies: () => Promise<boolean>;
  /**
   * The one way to put a DB re-list of the active project's documents into the
   * store (reorder, create/delete, recycle restore, Cleanup refresh…). Keeps
   * unsaved (failed-save) and not-yet-confirmed local bodies instead of the
   * DB copy, so a relist can never reload stale text into the editor.
   */
  setDocumentsFromDb: (dbDocs: DocumentNode[]) => void;
  /**
   * A body written to the DB by other code (Cleanup, …) replaces the store copy
   * and becomes the confirmed revision. The open editor reloads it (non-undoable).
   */
  applyExternalDocument: (doc: DocumentNode) => void;
  /** True if the store holds text for `id` that isn't confirmed in the DB. */
  hasUnconfirmedLocalBody: (id: string) => boolean;
  /** Drop retry/revision state for documents that no longer exist (purged). */
  forgetDocuments: (ids: string[]) => void;
  setLiveWordCount: (count: number) => void;
  /** Mark a chapter dirty without copying its body. Save status updates immediately. */
  bumpLocalRevision: (id: string) => number;
  activeProject: () => Project | null;
  activeDocument: () => DocumentNode | null;
  projectCardMeta: (project: Project) => { wordCount: number; updatedLabel: string };
};

/**
 * Called after a project is deleted in the DB, so per-project local state
 * (review queue, dismissed keys, idle-sync memory…) can be forgotten without
 * this store importing those modules. Returns an unregister function.
 */
const projectDeleteHooks = new Set<(projectId: string) => void>();
export function onProjectDeleted(hook: (projectId: string) => void): () => void {
  projectDeleteHooks.add(hook);
  return () => {
    projectDeleteHooks.delete(hook);
  };
}

/** Monotonic across all docs so a stale entry can never collide with a new one. */
let revisionCounter = 0;

type RevisionState = Pick<
  ProjectState,
  "documents" | "unsavedBodies" | "localRevisions" | "savedRevisions"
>;

type StatusState = Pick<
  ProjectState,
  "unsavedBodies" | "localRevisions" | "savedRevisions" | "savingCounts"
>;

/** Per-document save status (see `saveStatusFor`). */
export function selectSaveStatus(
  state: StatusState,
  id: string | null | undefined,
): SaveStatus {
  if (!id) return "saved";
  if (state.unsavedBodies[id] !== undefined) return "error";
  if ((state.savingCounts[id] ?? 0) > 0) return "saving";
  if ((state.localRevisions[id] ?? 0) > (state.savedRevisions[id] ?? 0)) {
    return "dirty";
  }
  return "saved";
}

/** The header shows the open document's status. */
export function selectActiveSaveStatus(
  state: StatusState & Pick<ProjectState, "activeDocumentId">,
): SaveStatus {
  return selectSaveStatus(state, state.activeDocumentId);
}

/** Documents other than the open one whose last save failed (kept for retry). */
export function selectOtherUnsavedDocuments(
  state: Pick<ProjectState, "unsavedBodies" | "documents" | "activeDocumentId">,
): DocumentNode[] {
  return state.documents.filter(
    (d) => d.id !== state.activeDocumentId && state.unsavedBodies[d.id] !== undefined,
  );
}

function bumpSaving(
  counts: Record<string, number>,
  id: string,
  delta: 1 | -1,
): Record<string, number> {
  const next = { ...counts };
  const n = (next[id] ?? 0) + delta;
  if (n > 0) next[id] = n;
  else delete next[id];
  return next;
}

function isUnconfirmed(state: RevisionState, id: string): boolean {
  return (state.localRevisions[id] ?? 0) > (state.savedRevisions[id] ?? 0);
}

/**
 * Merge a DB re-list with local state (R1): failed-save bodies and local bodies
 * whose revision isn't confirmed saved win over the DB copy. A local body equal
 * to the DB body is confirmed by the relist itself.
 */
function mergeRelisted(
  state: RevisionState,
  dbDocs: DocumentNode[],
): Pick<RevisionState, "documents" | "savedRevisions"> {
  const localById = new Map(state.documents.map((d) => [d.id, d]));
  let savedRevisions = state.savedRevisions;
  const documents = dbDocs.map((d) => {
    const unsaved = state.unsavedBodies[d.id];
    if (unsaved !== undefined) return { ...d, body: unsaved };
    if (!isUnconfirmed(state, d.id)) return d;
    const local = localById.get(d.id);
    if (!local) return d;
    if ((local.body ?? "") === (d.body ?? "")) {
      savedRevisions = {
        ...savedRevisions,
        [d.id]: state.localRevisions[d.id] ?? 0,
      };
      return d;
    }
    return { ...d, body: local.body };
  });
  return { documents, savedRevisions };
}

/**
 * Tell the crash journal which bodies the DB holds after a relist: the base
 * for new edits, and a confirmation (clear) for local bodies the relist
 * showed are already saved.
 */
function syncJournalAfterRelist(
  before: RevisionState,
  dbDocs: DocumentNode[],
  merged: Pick<RevisionState, "savedRevisions">,
): void {
  for (const d of dbDocs) {
    if (before.unsavedBodies[d.id] !== undefined) continue;
    const newlyConfirmed =
      (merged.savedRevisions[d.id] ?? 0) > (before.savedRevisions[d.id] ?? 0);
    if (newlyConfirmed) {
      void editJournal.noteSaved(d.id, merged.savedRevisions[d.id] ?? 0, d.body ?? "");
    } else if (!isUnconfirmed(before, d.id)) {
      editJournal.noteConfirmedBody(d.id, d.body ?? "", d.projectId);
    }
  }
}

/** Automatic restore at open: put journaled text back into the store and the DB. */
async function restoreJournaledBody(entry: JournalEntry): Promise<boolean> {
  const st = useProjectStore.getState();
  if (!st.documents.some((d) => d.id === entry.docId)) return false;
  // Track the on-disk entry so the confirming save below clears it.
  editJournal.adopt(entry);
  st.setDocumentBodyLocal(entry.docId, entry.body);
  await useProjectStore.getState().persistDocumentBody(entry.docId, entry.body);
  return true;
}

/**
 * The user chose Restore for a held entry. If the chapter is open, the text
 * goes in as an editor transaction (undoable, saved by the editor's autosave;
 * never overwritten by an unsaved editor edit — I1). The held copy is only
 * removed once the text is saved or journaled by this session.
 */
async function restoreHeldEntry(entry: JournalEntry, title: string): Promise<boolean> {
  const st = useProjectStore.getState();
  if (
    st.activeProjectId !== entry.projectId ||
    !st.documents.some((d) => d.id === entry.docId)
  ) {
    toast(`Open the project with ${quoteTitles([title])} to restore it.`, "info");
    return false;
  }
  const editor = getEditorForDocument(entry.docId);
  if (editor) {
    applyHtmlAsEditorEdit(editor, bodyToEditorHtml(entry.body));
    await flushPendingManuscriptSave();
  } else {
    st.setDocumentBodyLocal(entry.docId, entry.body);
    await useProjectStore.getState().persistDocumentBody(entry.docId, entry.body);
  }
  // A failed save keeps the text in the store + this session's journal.
  await editJournal.flushWrites();
  await editJournal.discard(entry);
  return true;
}

function quoteTitles(titles: string[]): string {
  return titles.map((t) => `“${t || "Untitled"}”`).join(", ");
}

/** Offer a held entry: Restore or Discard. Ignoring it keeps it for next open. */
function askToRestore(entry: JournalEntry): void {
  const title =
    useProjectStore.getState().documents.find((d) => d.id === entry.docId)?.title ?? "";
  toast(
    `Found unsaved text for ${quoteTitles([title])} from an earlier session that differs from the saved chapter. Restore it? (You can undo it in the editor.)`,
    "info",
    {
      ttlMs: 30_000,
      action: {
        label: "Restore",
        onClick: () => {
          void restoreHeldEntry(entry, title)
            .then((ok) => {
              if (ok) toast(`Restored text in ${quoteTitles([title])}.`, "success");
            })
            .catch((err: unknown) => console.warn("journal restore failed", err));
        },
      },
      secondaryAction: {
        label: "Discard",
        onClick: () => {
          void editJournal.discard(entry);
        },
      },
    },
  );
}

/**
 * Crash recovery at project open: journal entries left by a session that
 * ended before its saves landed (force-quit, kill, crash, OS logout).
 * - Newer than the DB → restored, saved and announced.
 * - Already in the DB → dropped.
 * - Anything else (DB changed after it, the chapter has newer text in this
 *   session, the chapter is in the Recycling Bin) → moved to a held slot that
 *   later edits/saves can't touch, and the user is asked (Restore / Discard).
 *   Ignored → asked again at the next open. Never silently lost (C1).
 * This session's own entries are left to its saves. Story Bible entries are
 * recovered by bibleStore.loadForProject.
 */
async function recoverJournal(
  projectId: string,
  dbDocs: DocumentNode[],
): Promise<void> {
  const entries = (await editJournal.list(projectId)).filter((e) => e.kind !== "bible");
  if (entries.length === 0) return;
  const restored: string[] = [];
  const asks = new Map<string, JournalEntry>();
  const ask = (e: JournalEntry) => asks.set(journalSlot(e), e);
  const titleOf = (id: string) =>
    useProjectStore.getState().documents.find((d) => d.id === id)?.title ?? "";
  // Main-slot entries first (they may be restored), then held ones.
  const ordered = [...entries.filter((e) => !e.held), ...entries.filter((e) => e.held)];
  for (const entry of ordered) {
    if (useProjectStore.getState().activeProjectId !== projectId) return;
    const db = dbDocs.find((d) => d.id === entry.docId) ?? null;
    try {
      if (entry.held) {
        if (!db) await handleMissingJournalDoc(projectId, entry);
        else if ((db.body ?? "") === entry.body) await editJournal.discard(entry);
        else ask(entry);
        continue;
      }
      if (editJournal.wroteThisSession(entry.docId)) continue; // our own entry
      if (useProjectStore.getState().hasUnconfirmedLocalBody(entry.docId)) {
        // Newer text typed in this session: never overwrite it, never drop this.
        ask(await editJournal.hold(entry, { dropMain: true }));
        continue;
      }
      const decision = decideRecovery(entry, db);
      if (decision === "missing") {
        await handleMissingJournalDoc(projectId, entry);
      } else if (decision === "discard") {
        await editJournal.discard(entry);
      } else if (decision === "ask") {
        ask(await editJournal.hold(entry, { dropMain: true }));
      } else if (await restoreJournaledBody(entry)) {
        restored.push(titleOf(entry.docId));
      }
    } catch (err) {
      console.warn("journal recovery failed", err);
    }
  }
  if (restored.length === 1) {
    toast(`Recovered unsaved text in ${quoteTitles(restored)}.`, "success", {
      ttlMs: 8000,
    });
  } else if (restored.length > 1) {
    toast(
      `Recovered unsaved text in ${restored.length} chapters: ${quoteTitles(restored)}.`,
      "success",
      { ttlMs: 8000 },
    );
  }
  for (const e of asks.values()) askToRestore(e);
}

/**
 * Entry for a chapter not in the open list: in the Recycling Bin → held until
 * it comes back (then offered at open); purged → dropped.
 */
async function handleMissingJournalDoc(
  projectId: string,
  entry: JournalEntry,
): Promise<void> {
  try {
    await projectsApi.getDocument(entry.docId);
    if (!entry.held) await editJournal.hold(entry, { dropMain: true });
  } catch (err) {
    if (isDocumentGone(err)) await editJournal.forget(projectId, entry.docId);
  }
}

/**
 * Project navigation sequence: every open / create / close takes a ticket; a
 * response that comes back after a newer request is discarded (last wins), so
 * a slow open can't switch the editor away from the project the user picked.
 */
let projectNavSeq = 0;

/** Run one project navigation, counted in `navInFlight` while it runs. */
async function trackNav<T>(
  set: (fn: (s: ProjectState) => Partial<ProjectState>) => void,
  run: () => Promise<T>,
): Promise<T> {
  set((s) => ({ navInFlight: (s.navInFlight ?? 0) + 1 }));
  try {
    return await run();
  } finally {
    set((s) => ({ navInFlight: Math.max(0, (s.navInFlight ?? 0) - 1) }));
  }
}

/** A project open / create / close is still running (see navInFlight). */
export function isProjectNavigating(): boolean {
  return (useProjectStore.getState().navInFlight ?? 0) > 0;
}

export const useProjectStore = create<ProjectState>((set, get) => ({
  projects: [],
  documents: [],
  activeProjectId: null,
  activeDocumentId: null,
  hydrated: false,
  navInFlight: 0,
  liveWordCount: 0,
  unsavedBodies: {},
  localRevisions: {},
  savedRevisions: {},
  savingCounts: {},
  lastSavedAt: {},
  saveErrors: {},

  saveStatusFor: (id) => selectSaveStatus(get(), id),

  loadProjects: async () => {
    try {
      const projects = await projectsApi.listProjects();
      set({ projects, hydrated: true });
    } catch (err) {
      console.error("listProjects failed", err);
      set({ projects: [], hydrated: true });
    }
  },

  createProject: (name = "Untitled Project") => trackNav(set, async () => {
    const seq = ++projectNavSeq;
    // Write pending edits of the current project before switching away.
    await flushAllPendingSaves();
    const project = await projectsApi.createProject(name);
    const dbDocs = await projectsApi.listDocuments(project.id);
    if (seq !== projectNavSeq) {
      // Superseded by a later open/close: list it, but don't switch to it.
      set((state) => ({
        projects: [project, ...state.projects.filter((p) => p.id !== project.id)],
      }));
      return project;
    }
    set((state) => {
      const merged = mergeRelisted(state, dbDocs);
      syncJournalAfterRelist(state, dbDocs, merged);
      return {
        projects: [project, ...state.projects.filter((p) => p.id !== project.id)],
        activeProjectId: project.id,
        liveWordCount: 0,
        ...merged,
        activeDocumentId:
          dbDocs.find((d) => d.kind === "document")?.id ?? dbDocs[0]?.id ?? null,
      };
    });
    return project;
  }),

  openProject: (id) => trackNav(set, async () => {
    const seq = ++projectNavSeq;
    // Write pending manuscript/Bible edits while the old project is active (M6).
    await flushAllPendingSaves();
    const [project, dbDocs] = await Promise.all([
      projectsApi.getProject(id),
      projectsApi.listDocuments(id),
    ]);
    // A newer open/create/close was requested meanwhile: it wins.
    if (seq !== projectNavSeq) return;
    set((state) => {
      // Relist keeps unsaved (failed-save) bodies, e.g. reopening a project
      // whose last save failed (R1).
      const merged = mergeRelisted(state, dbDocs);
      syncJournalAfterRelist(state, dbDocs, merged);
      return {
        projects: state.projects.some((p) => p.id === id)
          ? state.projects.map((p) => (p.id === id ? project : p))
          : [project, ...state.projects],
        activeProjectId: id,
        ...(state.activeProjectId !== id ? { liveWordCount: 0 } : {}),
        ...merged,
        activeDocumentId:
          merged.documents.find((d) => d.kind === "document")?.id ??
          merged.documents[0]?.id ??
          null,
      };
    });
    editJournal.pruneExcept(id);
    // Crash recovery: restore journaled text a force-quit/crash left unsaved.
    await recoverJournal(id, dbDocs);
  }),

  closeProject: () => trackNav(set, async () => {
    const seq = ++projectNavSeq;
    await flushAllPendingSaves();
    if (seq !== projectNavSeq) return; // a later open/create wins
    editJournal.pruneExcept(null);
    set({
      activeProjectId: null,
      activeDocumentId: null,
      documents: [],
      liveWordCount: 0,
    });
  }),

  renameProject: async (id, name) => {
    const project = await projectsApi.renameProject(id, name);
    set((state) => ({
      projects: state.projects.map((p) => (p.id === id ? project : p)),
    }));
  },

  deleteProject: async (id) => {
    if (get().activeProjectId === id) {
      // Deleting the open book: cancel any in-flight open and save its
      // pending text first so the Recycling Bin copy is complete.
      ++projectNavSeq;
      await flushAllPendingSaves();
    }
    await projectsApi.deleteProject(id);
    set((state) => {
      const wasActive = state.activeProjectId === id;
      return {
        projects: state.projects.filter((p) => p.id !== id),
        activeProjectId: wasActive ? null : state.activeProjectId,
        documents: wasActive ? [] : state.documents,
        activeDocumentId: wasActive ? null : state.activeDocumentId,
        ...(wasActive ? { liveWordCount: 0 } : {}),
      };
    });
    for (const hook of [...projectDeleteHooks]) {
      try {
        hook(id);
      } catch {
        /* cleanup is best-effort; the project is already gone */
      }
    }
  },

  createDocument: async (title = "Untitled", kind = "document") => {
    const projectId = get().activeProjectId;
    if (!projectId) return;
    await flushAllPendingSaves();
    const doc = await projectsApi.createDocument(projectId, title, kind, null);
    get().setDocumentsFromDb(await projectsApi.listDocuments(projectId));
    set({
      activeDocumentId: kind === "document" ? doc.id : get().activeDocumentId,
    });
  },

  selectDocument: async (id) => {
    await flushAllPendingSaves();
    set({ activeDocumentId: id });
  },

  setLiveWordCount: (count) => {
    if (get().liveWordCount === count) return;
    set({ liveWordCount: count });
  },

  bumpLocalRevision: (id) => {
    const rev = ++revisionCounter;
    set((state) => ({
      localRevisions: { ...state.localRevisions, [id]: rev },
    }));
    return rev;
  },

  renameDocument: async (id, title) => {
    const doc = await projectsApi.renameDocument(id, title);
    // Title-only change: keep the local body (it may hold unsaved edits).
    set((state) => ({
      documents: state.documents.map((d) =>
        d.id === id ? { ...doc, body: d.body } : d,
      ),
    }));
  },

  setDocumentExcludeFromAi: async (id, excludeFromAi) => {
    const doc = await projectsApi.setDocumentExcludeFromAi(id, excludeFromAi);
    set((state) => ({
      documents: state.documents.map((d) =>
        d.id === id ? { ...doc, body: d.body } : d,
      ),
    }));
  },

  deleteDocument: async (id) => {
    await flushAllPendingSaves();
    const projectId = get().activeProjectId;
    await projectsApi.deleteDocument(id);
    if (!projectId) return;
    get().setDocumentsFromDb(await projectsApi.listDocuments(projectId));
    const documents = get().documents;
    set((state) => ({
      activeDocumentId:
        state.activeDocumentId === id
          ? (documents.find((d) => d.kind === "document")?.id ?? null)
          : state.activeDocumentId,
    }));
  },

  reorderDocuments: async (orderedIds) => {
    const projectId = get().activeProjectId;
    if (!projectId) return;
    get().setDocumentsFromDb(
      await projectsApi.reorderDocuments(projectId, orderedIds),
    );
  },

  setDocumentBodyLocal: (id, body) => {
    const rev = ++revisionCounter;
    set((state) => ({
      localRevisions: { ...state.localRevisions, [id]: rev },
      documents: state.documents.map((d) =>
        d.id === id ? { ...d, body } : d,
      ),
      // A newer local body supersedes an earlier failed one (retry writes latest).
      unsavedBodies:
        id in state.unsavedBodies
          ? { ...state.unsavedBodies, [id]: body }
          : state.unsavedBodies,
    }));
    // Crash journal (debounced local write; cleared once the DB confirms).
    const projectId =
      get().documents.find((d) => d.id === id)?.projectId ?? get().activeProjectId;
    if (projectId) editJournal.noteLocalBody(projectId, id, rev, body);
  },

  persistDocumentBody: async (id, body) => {
    // Callers set the local body before persisting, so this revision is the
    // one `body` represents.
    const savingRev = get().localRevisions[id] ?? 0;
    set((s) => ({ savingCounts: bumpSaving(s.savingCounts, id, 1) }));
    let doc: DocumentNode;
    try {
      doc = await projectsApi.updateDocumentBody(id, body);
    } catch (err) {
      set((s) => ({ savingCounts: bumpSaving(s.savingCounts, id, -1) }));
      if (isDocumentGone(err)) {
        // Purged elsewhere: retrying can never succeed (R3).
        console.warn("updateDocumentBody: document is gone; dropping its unsaved text", err);
        get().forgetDocuments([id]);
        return true;
      }
      console.error("updateDocumentBody failed", err);
      const state = get();
      const alreadyFailing = id in state.unsavedBodies;
      const reason = errText(err).replace(/\s+/g, " ").trim().slice(0, 180);
      // Never lose the text: keep the newest local body for retry. A newer
      // local edit since this save started wins; otherwise `body` is newest.
      const newer = (state.localRevisions[id] ?? 0) > savingRev;
      const latest = newer
        ? (state.unsavedBodies[id] ??
          state.documents.find((d) => d.id === id)?.body ??
          body)
        : body;
      set((s) => ({
        unsavedBodies: { ...s.unsavedBodies, [id]: latest },
        saveErrors: {
          ...s.saveErrors,
          [id]: reason || "The last save didn't finish.",
        },
      }));
      if (!alreadyFailing) {
        const title = state.documents.find((d) => d.id === id)?.title;
        toast(
          `Couldn't save${title ? ` “${title}”` : ""}. Your text is kept and will be retried on the next save.`,
          "error",
          { ttlMs: 8000 },
        );
      }
      return false;
    }
    let project: Project | null = null;
    try {
      project = await projectsApi.getProject(doc.projectId);
    } catch {
      project = null;
    }
    set((state) => {
      // Keep the store body only if it was edited after this save started
      // (revision counter, not a text comparison: a stale relist must not win).
      const newerLocal = (state.localRevisions[id] ?? 0) > savingRev;
      const unsavedBodies = { ...state.unsavedBodies };
      if (!newerLocal || unsavedBodies[id] === body) delete unsavedBodies[id];
      return {
        savingCounts: bumpSaving(state.savingCounts, id, -1),
        unsavedBodies,
        savedRevisions: {
          ...state.savedRevisions,
          [id]: Math.max(state.savedRevisions[id] ?? 0, savingRev),
        },
        documents: state.documents.map((d) => {
          if (d.id !== id) return d;
          return newerLocal ? { ...doc, body: d.body } : doc;
        }),
        projects: project
          ? state.projects.map((p) => (p.id === project!.id ? project! : p))
          : state.projects,
      };
    });
    // Clears the crash-journal entry unless newer text is journaled.
    await editJournal.noteSaved(id, savingRev, body);
    if (get().saveStatusFor(id) === "saved") {
      set((s) => {
        const saveErrors = { ...s.saveErrors };
        delete saveErrors[id];
        return {
          lastSavedAt: { ...s.lastSavedAt, [id]: Date.now() },
          saveErrors,
        };
      });
    } else {
      set((s) => {
        const saveErrors = { ...s.saveErrors };
        delete saveErrors[id];
        return { saveErrors };
      });
    }
    return true;
  },

  retryUnsavedBodies: async () => {
    let ok = true;
    for (const id of Object.keys(get().unsavedBodies)) {
      const body = get().unsavedBodies[id];
      if (body === undefined) continue;
      if (!(await get().persistDocumentBody(id, body))) ok = false;
    }
    return ok;
  },

  setDocumentsFromDb: (dbDocs) =>
    set((state) => {
      const merged = mergeRelisted(state, dbDocs);
      syncJournalAfterRelist(state, dbDocs, merged);
      return merged;
    }),

  applyExternalDocument: (doc) => {
    set((state) => ({
      documents: state.documents.map((d) => (d.id === doc.id ? doc : d)),
      savedRevisions: {
        ...state.savedRevisions,
        [doc.id]: state.localRevisions[doc.id] ?? 0,
      },
    }));
    void editJournal.noteSaved(doc.id, get().localRevisions[doc.id] ?? 0, doc.body ?? "");
  },

  hasUnconfirmedLocalBody: (id) => {
    const state = get();
    return state.unsavedBodies[id] !== undefined || isUnconfirmed(state, id);
  },

  forgetDocuments: (ids) => {
    if (ids.length === 0) return;
    const before = get();
    for (const id of ids) {
      // Only docs the store knows (their project is certain). Others (purged
      // rows of other projects) are dropped by the caller with the row's
      // project id, or at that project's next open (M8).
      const projectId = before.documents.find((d) => d.id === id)?.projectId;
      if (projectId) void editJournal.forget(projectId, id);
    }
    set((state) => {
      const unsavedBodies = { ...state.unsavedBodies };
      const localRevisions = { ...state.localRevisions };
      const savedRevisions = { ...state.savedRevisions };
      const savingCounts = { ...state.savingCounts };
      const lastSavedAt = { ...state.lastSavedAt };
      const saveErrors = { ...state.saveErrors };
      for (const id of ids) {
        delete unsavedBodies[id];
        delete localRevisions[id];
        delete savedRevisions[id];
        delete savingCounts[id];
        delete lastSavedAt[id];
        delete saveErrors[id];
      }
      return {
        unsavedBodies,
        localRevisions,
        savedRevisions,
        savingCounts,
        lastSavedAt,
        saveErrors,
      };
    });
  },

  activeProject: () => {
    const { projects, activeProjectId } = get();
    return projects.find((p) => p.id === activeProjectId) ?? null;
  },

  activeDocument: () => {
    const { documents, activeDocumentId } = get();
    return documents.find((d) => d.id === activeDocumentId) ?? null;
  },

  projectCardMeta: (project) => ({
    wordCount: project.wordCount,
    updatedLabel: formatUpdatedLabel(project.updatedAt),
  }),
}));

registerRetryFlush(() => useProjectStore.getState().retryUnsavedBodies());
registerPendingProbe(
  "retry",
  () => Object.keys(useProjectStore.getState().unsavedBodies).length > 0,
);
