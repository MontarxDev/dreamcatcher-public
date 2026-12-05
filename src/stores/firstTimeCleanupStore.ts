import { create } from "zustand";
import { saveSnapshot } from "@/domain/snapshots/chapterSnapshots";
import { canUseAi } from "@/ai/canUseAi";
import { manuscriptAiRoute } from "@/ai/manuscriptAiRoute";
import {
  CLEANUP_CHAPTER_TIMEOUT_MS,
  cleanupChapterWithAi,
} from "@/domain/cleanup/cleanupChapterWithAi";
import { cleanupChapterOffline } from "@/domain/cleanup/offlineCleanup";
import { storyBibleProtectedNames } from "@/domain/cleanup/protectedNames";
import { refreshBibleForChapters } from "@/domain/cleanup/refreshBibleForChapters";
import { projectsApi } from "@/domain/projects/api";
import { flushPendingManuscriptSave } from "@/lib/flushPendingSaves";
import { waitForBibleFill } from "@/stores/bibleFillJobStore";
import { useBibleStore } from "@/stores/bibleStore";
import { useProjectStore } from "@/stores/projectStore";
import { toast } from "@/stores/toastStore";

export type CleanupPhase =
  | "idle"
  | "offer"
  | "running"
  | "review"
  /** Every chapter decided → "Submit" shows the summary + "Are you sure?". */
  | "confirm"
  | "refreshing"
  | "done";

export type CleanupReviewStatus =
  | "pending"
  | "accepted"
  | "skipped"
  | "failed";

export type CleanupReviewEntry = {
  docId: string;
  title: string;
  beforeHtml: string;
  afterHtml: string;
  status: CleanupReviewStatus;
  error?: string;
};

type FirstTimeCleanupState = {
  phase: CleanupPhase;
  projectId: string | null;
  progressIndex: number;
  progressTotal: number;
  entries: CleanupReviewEntry[];
  /** Offer cleanup after a successful manuscript import. Works with no model. */
  offer: (projectId: string) => void;
  decline: () => void;
  /**
   * Offline cleanup (fillers, stutters, clear misspellings). When
   * `aiSecondPass` is set and a model is available, AI cleanup runs after
   * that and the review shows the result.
   */
  start: (opts?: { aiSecondPass?: boolean }) => Promise<void>;
  cancelRunning: () => void;
  accept: (docId: string) => void;
  skip: (docId: string) => void;
  /** Change your mind: an accepted/skipped chapter goes back to undecided. */
  undecide: (docId: string) => void;
  acceptAllRemaining: () => void;
  skipAll: () => void;
  /** All decided → summary step. Nothing is written yet. */
  submit: () => void;
  backToReview: () => void;
  /** Close the review: nothing is written, nothing refreshed. */
  discard: () => void;
  /**
   * Only from the summary's "Yes, apply": write accepted bodies, then update
   * the Story Bible from those chapters only. Never runs on Keep/Skip.
   */
  finishReview: () => Promise<void>;
  reset: () => void;
};

let runAbort: AbortController | null = null;

function pendingCount(entries: CleanupReviewEntry[]): number {
  return entries.filter((e) => e.status === "pending").length;
}

const IDLE = {
  phase: "idle" as const,
  projectId: null,
  progressIndex: 0,
  progressTotal: 0,
  entries: [],
};

export const useFirstTimeCleanupStore = create<FirstTimeCleanupState>(
  (set, get) => ({
    phase: "idle",
    projectId: null,
    progressIndex: 0,
    progressTotal: 0,
    entries: [],

    offer: (projectId) => {
      if (!projectId) return;
      runAbort?.abort();
      runAbort = null;
      set({
        phase: "offer",
        projectId,
        progressIndex: 0,
        progressTotal: 0,
        entries: [],
      });
    },

    decline: () => {
      runAbort?.abort();
      runAbort = null;
      set({
        phase: "idle",
        projectId: null,
        progressIndex: 0,
        progressTotal: 0,
        entries: [],
      });
    },

    reset: () => get().decline(),

    cancelRunning: () => {
      runAbort?.abort();
      runAbort = null;
      const { entries, phase } = get();
      if (phase !== "running") return;
      // Keep chapters that already have proposals for review; mark the rest skipped.
      const next = entries.map((e) =>
        e.status === "pending" && e.afterHtml === e.beforeHtml
          ? { ...e, status: "skipped" as const }
          : e,
      );
      // If none changed, just close — no writes / no bible refresh.
      const hasProposal = next.some(
        (e) => e.afterHtml !== e.beforeHtml && e.status === "pending",
      );
      if (!hasProposal) {
        set({
          phase: "idle",
          projectId: null,
          progressIndex: 0,
          progressTotal: 0,
          entries: [],
        });
        return;
      }
      set({ phase: "review", entries: next });
    },

    start: async (opts) => {
      const { projectId, phase } = get();
      if (!projectId || phase !== "offer") return;

      const ac = new AbortController();
      runAbort = ac;
      set({ phase: "running", progressIndex: 0, progressTotal: 0, entries: [] });

      try {
        const docs = (await projectsApi.listDocuments(projectId)).filter(
          (d) => d.kind === "document" && !d.deletedAt,
        );
        // Style hint only when Story Bible is on for this project.
        const bibleNow = useBibleStore.getState();
        const styleHint = bibleNow.enabled
          ? bibleNow.data.overview.styleSample?.trim() || undefined
          : undefined;
        const protectedNames = storyBibleProtectedNames(bibleNow.data);
        const route = manuscriptAiRoute();
        const aiSecondPass = Boolean(opts?.aiSecondPass) && route.kind !== "unavailable";

        set({ progressTotal: docs.length });

        const entries: CleanupReviewEntry[] = [];
        for (let i = 0; i < docs.length; i++) {
          if (ac.signal.aborted) break;
          const doc = docs[i]!;
          set({ progressIndex: i + 1 });
          const beforeHtml = doc.body ?? "";
          try {
            const chapterSignal =
              typeof AbortSignal !== "undefined" && "timeout" in AbortSignal
                ? AbortSignal.any([
                    ac.signal,
                    AbortSignal.timeout(CLEANUP_CHAPTER_TIMEOUT_MS),
                  ])
                : ac.signal;
            const offline = await cleanupChapterOffline(beforeHtml, protectedNames);
            let cleaned = offline;
            if (aiSecondPass) {
              const ai = await cleanupChapterWithAi({
                html: offline.changed ? offline.html : beforeHtml,
                title: doc.title,
                styleHint,
                signal: chapterSignal,
              });
              if (ai.changed || !offline.changed) cleaned = ai;
            }
            if (cleaned.error && !cleaned.changed) {
              entries.push({
                docId: doc.id,
                title: doc.title,
                beforeHtml,
                afterHtml: beforeHtml,
                status: "failed",
                error: cleaned.error,
              });
            } else if (!cleaned.changed) {
              // Nothing to review — auto-skip identical chapters.
              entries.push({
                docId: doc.id,
                title: doc.title,
                beforeHtml,
                afterHtml: beforeHtml,
                status: "skipped",
              });
            } else {
              entries.push({
                docId: doc.id,
                title: doc.title,
                beforeHtml,
                afterHtml: cleaned.html,
                status: "pending",
              });
            }
          } catch (err) {
            if (err instanceof DOMException && err.name === "AbortError") break;
            const msg = err instanceof Error ? err.message : String(err);
            entries.push({
              docId: doc.id,
              title: doc.title,
              beforeHtml,
              afterHtml: beforeHtml,
              status: "failed",
              error: msg,
            });
          }
          set({ entries: [...entries] });
        }

        if (ac.signal.aborted) {
          // cancelRunning may have already moved to review/idle
          if (get().phase !== "running") return;
        }

        const reviewable = entries.filter(
          (e) => e.status === "pending" || e.status === "failed",
        );
        if (reviewable.length === 0) {
          toast("No chapter cleanup changes proposed", "info");
          set({
            phase: "idle",
            projectId: null,
            progressIndex: 0,
            progressTotal: 0,
            entries: [],
          });
          return;
        }

        set({ phase: "review", entries });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        toast(`Cleanup failed: ${msg}`, "error");
        set({
          phase: "idle",
          projectId: null,
          progressIndex: 0,
          progressTotal: 0,
          entries: [],
        });
      } finally {
        if (runAbort === ac) runAbort = null;
      }
    },

    accept: (docId) => {
      set((s) => ({
        entries: s.entries.map((e) =>
          e.docId === docId && e.status === "pending"
            ? { ...e, status: "accepted" }
            : e,
        ),
      }));
    },

    skip: (docId) => {
      set((s) => ({
        entries: s.entries.map((e) =>
          e.docId === docId && e.status === "pending"
            ? { ...e, status: "skipped" }
            : e,
        ),
      }));
    },

    undecide: (docId) => {
      if (get().phase !== "review") return;
      set((s) => ({
        entries: s.entries.map((e) =>
          e.docId === docId && (e.status === "accepted" || e.status === "skipped") && e.afterHtml !== e.beforeHtml
            ? { ...e, status: "pending" }
            : e,
        ),
      }));
    },

    acceptAllRemaining: () => {
      set((s) => ({
        entries: s.entries.map((e) =>
          e.status === "pending" ? { ...e, status: "accepted" } : e,
        ),
      }));
    },

    skipAll: () => {
      set((s) => ({
        entries: s.entries.map((e) =>
          e.status === "pending" ? { ...e, status: "skipped" } : e,
        ),
      }));
    },

    submit: () => {
      const { phase, entries } = get();
      if (phase !== "review" || pendingCount(entries) > 0) return;
      set({ phase: "confirm" });
    },

    backToReview: () => {
      if (get().phase === "confirm") set({ phase: "review" });
    },

    discard: () => {
      const { phase } = get();
      if (phase !== "review" && phase !== "confirm") return;
      toast("Cleanup closed — your manuscript was not changed", "info");
      set({ ...IDLE });
    },

    finishReview: async () => {
      const { projectId, entries, phase } = get();
      if (!projectId || (phase !== "review" && phase !== "confirm")) return;

      const accepted = entries.filter((e) => e.status === "accepted");
      const totalProposed = entries.filter(
        (e) =>
          e.status === "accepted" ||
          e.status === "skipped" ||
          (e.status === "failed" && e.afterHtml !== e.beforeHtml),
      ).length;

      if (accepted.length === 0) {
        toast("Skipped cleanup — manuscript unchanged", "info");
        set({
          phase: "idle",
          projectId: null,
          progressIndex: 0,
          progressTotal: 0,
          entries: [],
        });
        return;
      }

      set({ phase: "refreshing", progressIndex: 0, progressTotal: 0 });

      // Write any unsaved editor text first, then never overwrite a chapter
      // whose body changed since the scan (the user's newer text wins).
      await flushPendingManuscriptSave();
      const { backupBeforeRisky } = await import("@/domain/backup/client");
      await backupBeforeRisky("cleanup");
      let editedSkipped = 0;
      const written: { docId: string; title: string; html: string }[] = [];

      try {
        for (const entry of accepted) {
          let current: string | null = null;
          try {
            current = (await projectsApi.getDocument(entry.docId)).body ?? "";
          } catch {
            current = null;
          }
          // A failed/unconfirmed local save counts as an edit too (R1).
          const unsavedLocal = useProjectStore
            .getState()
            .hasUnconfirmedLocalBody(entry.docId);
          if (unsavedLocal || (current !== null && current !== entry.beforeHtml)) {
            console.warn(
              `cleanup: skipped "${entry.title}" — edited since the cleanup scan`,
            );
            editedSkipped += 1;
            continue;
          }
          await saveSnapshot({
            projectId: useProjectStore.getState().activeProjectId ?? "",
            documentId: entry.docId,
            title: entry.title,
            body: entry.beforeHtml,
            reason: "cleanup",
            label: "Before cleanup",
          }).catch(() => undefined);
          const doc = await projectsApi.updateDocumentBody(
            entry.docId,
            entry.afterHtml,
          );
          // External reload: the open editor picks it up (non-undoable, R2).
          useProjectStore.getState().applyExternalDocument(doc);
          written.push({ docId: entry.docId, title: entry.title, html: entry.afterHtml });
        }

        // Reload documents into the store so Analyze sees cleaned bodies.
        // Relist keeps unsaved / unconfirmed local bodies (R1).
        useProjectStore
          .getState()
          .setDocumentsFromDb(await projectsApi.listDocuments(projectId));

        // Only the chapters that changed (no second whole-book analyze).
        let bibleBit = "";
        if (canUseAi() && written.length > 0) {
          // Never run beside the import's whole-book fill: let it finish first.
          await waitForBibleFill(projectId);
          const r = await refreshBibleForChapters(written, {
            onProgress: (done, total) => set({ progressIndex: done, progressTotal: total }),
          });
          const bits: string[] = [];
          if (r.added > 0) bits.push(`${r.added} new entr${r.added === 1 ? "y" : "ies"}`);
          if (r.queued > 0) bits.push(`${r.queued} to review`);
          bibleBit = r.failed
            ? `. Story Bible update failed for ${r.failed} chapter${r.failed === 1 ? "" : "s"}`
            : `. Story Bible updated from ${r.updated} chapter${r.updated === 1 ? "" : "s"}${bits.length ? ` (${bits.join(", ")})` : ""}`;
        }

        const keptBit = editedSkipped
          ? ` (kept your edits in ${editedSkipped})`
          : "";
        toast(
          `Cleaned ${written.length}/${Math.max(totalProposed, accepted.length)} chapter${written.length === 1 ? "" : "s"}${keptBit}${bibleBit}`,
          "success",
          { ttlMs: 10000 },
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        toast(`Cleanup apply failed: ${msg}`, "error");
      }

      set({
        phase: "idle",
        projectId: null,
        progressIndex: 0,
        progressTotal: 0,
        entries: [],
      });
    },
  }),
);
