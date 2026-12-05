import { create } from "zustand";
import { useBibleSyncStore } from "@/stores/bibleSyncStore";
import { bibleApi } from "@/domain/bible/api";
import {
  emptyStoryBibleData,
  looksLikeBibleJson,
  parseBibleData,
  type StoryBibleData,
} from "@/domain/bible/types";
import { legacyFactionWorldCardCount } from "@/domain/bible/factionMigration";
import { migratePortraitDataUrls } from "@/domain/images/migratePortraits";
import {
  buildBibleChiclets,
  formatBibleForPromptWithChiclets,
  type FormatBibleOptions,
  type FormatBibleResult,
} from "@/domain/prompt/formatBibleForPrompt";
import { mergeSeriesCodexIntoBible } from "@/domain/series/mergeSeriesCodex";
import { useImageRepoStore } from "@/stores/imageRepoStore";
import {
  closePeerOverlays,
  registerOverlayCloser,
} from "@/stores/overlayExclusive";
import { useSeriesStore } from "@/stores/seriesStore";
import {
  registerBibleFlush,
  registerPendingProbe,
} from "@/lib/flushPendingSaves";
import {
  bibleJournalId,
  decideRecovery,
  editJournal,
  type JournalEntry,
} from "@/lib/editJournal";
import { toast } from "@/stores/toastStore";

export type BibleTabId =
  | "overview"
  | "characters"
  | "world"
  | "factions"
  | "plot"
  | "images"
  | "series";

type BibleFormatOpts = Pick<
  FormatBibleOptions,
  "mode" | "maxWords" | "contextText"
>;

type BibleState = {
  projectId: string | null;
  enabled: boolean;
  data: StoryBibleData;
  modalOpen: boolean;
  modalTab: BibleTabId;
  hydrated: boolean;
  /** Session undo for a whole Bible change, newest first. Not written to disk. */
  undoStack: { label: string; data: StoryBibleData }[];
  loadForProject: (projectId: string | null) => Promise<void>;
  setEnabled: (enabled: boolean) => Promise<void>;
  setData: (data: StoryBibleData) => void;
  persist: () => Promise<void>;
  openModal: (tab?: BibleTabId) => void;
  closeModal: () => void;
  /**
   * Replace the Bible with an exported one. Rejects (changing nothing) for
   * other files; resolves false when the save failed (kept and retried).
   */
  importJson: (json: string) => Promise<boolean>;
  exportJson: () => string;
  /** Prompt block only (backward compatible). Prefer formatForPromptDetailed for History. */
  formatForPrompt: (excludeIds?: string[], format?: BibleFormatOpts) => string;
  /**
   * Prompt block + chiclets for entities actually injected (mention-gate/slim).
   * Series Codex merge applies when injectCodex is on.
   */
  formatForPromptDetailed: (
    excludeIds?: string[],
    format?: BibleFormatOpts,
  ) => FormatBibleResult;
  /** Full inventory chiclets (not mention-filtered). Prefer formatForPromptDetailed. */
  chiclets: () => ReturnType<typeof buildBibleChiclets>;
  /** Remember the Bible as it is now, so one Undo can put it back. */
  pushBibleUndo: (label: string) => void;
  /** Restore the newest snapshot. Returns its label, or null when there is none. */
  undoBible: () => string | null;
};

let saveTimer: number | null = null;
/** True while `setData` changes have not been written (or the last write failed). */
let bibleDirty = false;
/** Bumped on every `setData`; a save only clears dirty if no newer edit arrived. */
let bibleGen = 0;
let bibleSaveFailing = false;
/** Last-wins ticket for loadForProject (M1). */
let bibleLoadSeq = 0;

function bibleJson(data: StoryBibleData): string {
  return JSON.stringify(data);
}

/** Forget pending-save state of the Bible being replaced (its edit is journaled). */
function resetBibleEditState(): void {
  if (saveTimer) {
    window.clearTimeout(saveTimer);
    saveTimer = null;
  }
  bibleDirty = false;
  bibleSaveFailing = false;
}

/**
 * Save the Story Bible and tell the crash journal (clears its entry unless a
 * newer edit is journaled). The journal revision is the edit generation.
 */
async function saveBible(
  projectId: string,
  enabled: boolean,
  data: StoryBibleData,
): Promise<void> {
  const gen = bibleGen;
  await bibleApi.saveStoryBible(projectId, enabled, data);
  await editJournal.noteSaved(bibleJournalId(projectId), gen, bibleJson(data));
}

export const useBibleStore = create<BibleState>((set, get) => ({
  projectId: null,
  enabled: true,
  data: emptyStoryBibleData(),
  modalOpen: false,
  modalTab: "overview",
  hydrated: false,
  undoStack: [],

  loadForProject: async (projectId) => {
    const seq = ++bibleLoadSeq;
    // About to replace the loaded Bible: write its pending edit first. It is
    // also in the crash journal, so a failed write here loses nothing (it is
    // restored when that project's Bible loads again).
    if (bibleDirty) await flushPendingBiblePersist();
    if (seq !== bibleLoadSeq) return; // a newer load wins (M1)
    if (!projectId) {
      const cur = get();
      resetBibleEditState();
      if (cur.projectId === null && !cur.hydrated) {
        return;
      }
      set({
        projectId: null,
        enabled: true,
        data: emptyStoryBibleData(),
        hydrated: false,
        modalOpen: false,
        undoStack: [],
      });
      void useImageRepoStore.getState().loadForProject(null);
      return;
    }
    const record = await bibleApi.getStoryBible(projectId);
    const before = bibleApi.parse(record);
    const data = await migratePortraitDataUrls(projectId, before);
    if (seq !== bibleLoadSeq) return; // a newer load wins (M1)
    const portraitsMigrated = before.characters.some(
      (c, i) =>
        Boolean(c.portraitDataUrl) &&
        Boolean(data.characters[i]?.portraitImageId) &&
        !data.characters[i]?.portraitDataUrl,
    );
    // parseBibleData already moved World "Faction / organization" cards to
    // Factions; write that back once so the stored Bible matches.
    const factionsMoved = legacyFactionWorldCardCount(record.dataJson);
    const migrated = portraitsMigrated || factionsMoved > 0;
    resetBibleEditState();
    set({
      projectId,
      enabled: record.enabled,
      data,
      hydrated: true,
      undoStack: [],
    });
    const dbJson = bibleJson(data);
    editJournal.noteConfirmedBody(bibleJournalId(projectId), dbJson, projectId);
    if (migrated) {
      // Not saveBible: this must not clear a journaled edit before recovery.
      try {
        await bibleApi.saveStoryBible(projectId, record.enabled, data);
      } catch (err) {
        // In memory it is migrated; the next save (or load) writes it.
        console.warn("Story Bible migration save failed", err);
      }
      if (factionsMoved > 0 && seq === bibleLoadSeq) {
        toast(
          `Moved ${factionsMoved} faction card${factionsMoved === 1 ? "" : "s"} from World to the new Factions tab.`,
          "success",
          { ttlMs: 8000 },
        );
      }
    }
    void useImageRepoStore.getState().loadForProject(projectId);
    // Crash recovery: Bible edits a crash/kill/failed save left unsaved (I7).
    await recoverBibleJournal(projectId, dbJson, record.updatedAt, seq);
  },

  setEnabled: async (value) => {
    // Always a real boolean: `enabled === false` gates and `!enabled` labels
    // must never disagree (an undefined would read as on and off at once).
    const enabled = value === true;
    set({ enabled });
    const { projectId, data } = get();
    if (!projectId) return;
    await saveBible(projectId, enabled, data);
  },

  setData: (data) => {
    set({ data });
    bibleDirty = true;
    bibleGen += 1;
    // Crash journal (debounced; the JSON is only built when it is written).
    const projectId = get().projectId;
    if (projectId) {
      editJournal.noteLocalBody(
        projectId,
        bibleJournalId(projectId),
        bibleGen,
        () => bibleJson(data),
        "bible",
      );
    }
    if (saveTimer) window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => {
      saveTimer = null;
      void flushPendingBiblePersist();
    }, 500);
  },

  persist: async () => {
    const { projectId, enabled, data } = get();
    if (!projectId) return;
    await saveBible(projectId, enabled, data);
  },

  openModal: (tab = "overview") => {
    closePeerOverlays("bible");
    set({ modalOpen: true, modalTab: tab });
  },
  closeModal: () => {
    set({ modalOpen: false });
    // Review section starts collapsed next time the modal opens.
    useBibleSyncStore.getState().setReviewPanelOpen(false);
  },

  importJson: async (json) => {
    if (!looksLikeBibleJson(json)) {
      throw new Error("That file isn't a Story Bible export — nothing was changed.");
    }
    const parsed = bibleApi.parse({
      projectId: get().projectId ?? "",
      enabled: get().enabled,
      dataJson: json,
      updatedAt: new Date().toISOString(),
    });
    // Like an edit: journaled and kept dirty (retried) if the save fails.
    get().setData(parsed);
    return flushPendingBiblePersist();
  },

  exportJson: () => JSON.stringify(get().data, null, 2),

  formatForPrompt: (excludeIds, format) => {
    return get().formatForPromptDetailed(excludeIds, format).block;
  },

  formatForPromptDetailed: (excludeIds, format) => {
    const { enabled, data, projectId } = get();
    // Q10: inject series Codex (characters + world) when enabled for membership.
    let bibleData = data;
    if (projectId) {
      const series = useSeriesStore.getState().getSeriesForProject(projectId);
      if (series?.injectCodex) {
        bibleData = mergeSeriesCodexIntoBible(data, series.codex);
      }
    }
    return formatBibleForPromptWithChiclets(bibleData, {
      enabled,
      excludeIds,
      mode: format?.mode,
      maxWords: format?.maxWords,
      contextText: format?.contextText,
    });
  },

  pushBibleUndo: (label) => {
    const snap = structuredClone(get().data);
    set({ undoStack: [{ label, data: snap }, ...get().undoStack].slice(0, 20) });
  },

  undoBible: () => {
    const [frame, ...rest] = get().undoStack;
    if (!frame) return null;
    set({ undoStack: rest });
    get().setData(frame.data);
    return frame.label;
  },

  chiclets: () => {
    if (!get().enabled) return [];
    const { data, projectId } = get();
    let bibleData = data;
    if (projectId) {
      const series = useSeriesStore.getState().getSeriesForProject(projectId);
      if (series?.injectCodex) {
        bibleData = mergeSeriesCodexIntoBible(data, series.codex);
      }
    }
    return buildBibleChiclets(bibleData);
  },
}));

registerOverlayCloser("bible", () => useBibleStore.getState().closeModal());

/**
 * Write the Story Bible only if it is dirty (spec §2). Never rejects: on failure
 * the data stays in memory, stays dirty (retried on the next flush) and an
 * error toast is shown once per failure streak. Resolves false on failure.
 */
export async function flushPendingBiblePersist(): Promise<boolean> {
  if (saveTimer) {
    window.clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (!bibleDirty) return true;
  const gen = bibleGen;
  try {
    await useBibleStore.getState().persist();
    if (gen === bibleGen) bibleDirty = false;
    bibleSaveFailing = false;
    return true;
  } catch (err) {
    console.error("saveStoryBible failed", err);
    if (!bibleSaveFailing) {
      bibleSaveFailing = true;
      toast(
        "Couldn't save the Story Bible. Your changes are kept and will be retried.",
        "error",
        { ttlMs: 8000 },
      );
    }
    return false;
  }
}

/**
 * Story Bible crash recovery when a project's Bible loads (same rules as
 * chapters, see projectStore.recoverJournal): newer than the DB → restored,
 * saved and announced; already in the DB → dropped; otherwise (the saved
 * Bible changed after it, or the writer already started editing) → held and
 * the user is asked (Restore / Discard), again at every load until answered.
 */
async function recoverBibleJournal(
  projectId: string,
  dbJson: string,
  dbUpdatedAt: string,
  seq: number,
): Promise<void> {
  // Pending writes first, so this session's own unsaved edit (e.g. a save that
  // failed before switching projects) is on disk to be found.
  await editJournal.flushWrites();
  const key = bibleJournalId(projectId);
  const entries = (await editJournal.list(projectId)).filter(
    (e) => e.kind === "bible" && e.docId === key,
  );
  if (entries.length === 0) return;
  const genAtStart = bibleGen;
  const current = () =>
    seq === bibleLoadSeq && useBibleStore.getState().projectId === projectId;
  const asks: JournalEntry[] = [];
  let restored = false;
  const ordered = [...entries.filter((e) => !e.held), ...entries.filter((e) => e.held)];
  for (const entry of ordered) {
    if (!current()) return;
    try {
      if (entry.held) {
        if (entry.body === dbJson) await editJournal.discard(entry);
        else asks.push(entry);
        continue;
      }
      if (restored || bibleGen !== genAtStart) {
        // The Bible was already changed since loading: never overwrite that.
        asks.push(await editJournal.hold(entry, { dropMain: true }));
        continue;
      }
      const decision = decideRecovery(entry, { body: dbJson, updatedAt: dbUpdatedAt });
      if (decision === "discard") {
        await editJournal.discard(entry);
      } else if (decision === "restore") {
        const data = parseBibleData(entry.body);
        editJournal.adopt(entry); // the confirming save clears the file
        useBibleStore.getState().setData(data);
        await flushPendingBiblePersist();
        restored = true;
      } else {
        asks.push(await editJournal.hold(entry, { dropMain: true }));
      }
    } catch (err) {
      console.warn("Story Bible journal recovery failed", err);
    }
  }
  if (restored) {
    toast("Recovered unsaved Story Bible changes.", "success", { ttlMs: 8000 });
  }
  for (const entry of asks) askBibleRestore(entry);
}

function askBibleRestore(entry: JournalEntry): void {
  toast(
    "Found unsaved Story Bible changes from an earlier session that differ from the saved Story Bible. Restore them? (This replaces the current Story Bible.)",
    "info",
    {
      ttlMs: 30_000,
      action: {
        label: "Restore",
        onClick: () => {
          void restoreHeldBible(entry).catch((err: unknown) =>
            console.warn("Story Bible restore failed", err),
          );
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

async function restoreHeldBible(entry: JournalEntry): Promise<void> {
  const st = useBibleStore.getState();
  if (st.projectId !== entry.projectId) {
    toast("Open that project to restore its Story Bible changes.", "info");
    return;
  }
  st.setData(parseBibleData(entry.body));
  const ok = await flushPendingBiblePersist();
  // A failed save keeps the edit in memory + this session's journal.
  await editJournal.flushWrites();
  await editJournal.discard(entry);
  if (ok) toast("Restored Story Bible changes.", "success");
}

registerBibleFlush(() => flushPendingBiblePersist());
registerPendingProbe("bible", () => bibleDirty);
