import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  closePeerOverlays,
  registerOverlayCloser,
} from "@/stores/overlayExclusive";
import type { ProseModeId } from "@/stores/writeSettings";

export type DraftScene = {
  id: string;
  title: string;
  pov: string;
  tense: string;
  location: string;
  beat: string;
};

type ProjectDraft = {
  scenes: DraftScene[];
  extraInstructions: string;
  proseMode: ProseModeId;
  /**
   * Soft bind (P2-09): which outline chapter Generate Scenes / Full Chapter
   * are working on. Scenes remain one project-global list in phase 1.
   */
  /** Sticky outline chapter for Generate Scenes / Full Chapter (soft bind). */
  activeOutlineChapterId?: string | null;
};

type DraftState = {
  byProject: Record<string, ProjectDraft>;
  panelOpen: boolean;
  tab: "scenes" | "generate" | "settings";
  setPanelOpen: (open: boolean) => void;
  setTab: (tab: DraftState["tab"]) => void;
  ensureProject: (projectId: string) => void;
  getDraft: (projectId: string | null) => ProjectDraft;
  addScene: (projectId: string, scene?: Partial<DraftScene>) => void;
  updateScene: (projectId: string, id: string, patch: Partial<DraftScene>) => void;
  removeScene: (projectId: string, id: string) => void;
  reorderScenes: (projectId: string, orderedIds: string[]) => void;
  setExtraInstructions: (projectId: string, text: string) => void;
  setProseMode: (projectId: string, mode: ProseModeId) => void;
  /** Persist sticky outline chapter for Generate Scenes / Full Chapter. */
  setActiveOutlineChapterId: (
    projectId: string,
    chapterId: string | null,
  ) => void;
  quickStartFromBible: (
    projectId: string,
    scenes: Array<Partial<DraftScene>>,
  ) => void;
  /** Append scenes without removing existing ones (Generate Scenes → Append). */
  appendScenes: (
    projectId: string,
    scenes: Array<Partial<DraftScene>>,
  ) => void;
  /** Replace scenes while preserving IDs from the provided list (Analyze apply). */
  replaceDraftScenes: (projectId: string, scenes: DraftScene[]) => void;
};

const emptyDraft = (): ProjectDraft => ({
  scenes: [],
  extraInstructions: "",
  proseMode: "muse-1.5",
  activeOutlineChapterId: null,
});

/** Normalize legacy persisted drafts missing soft-bind fields. */
function normalizeDraft(raw: Partial<ProjectDraft> | undefined): ProjectDraft {
  const base = emptyDraft();
  if (!raw) return base;
  return {
    scenes: Array.isArray(raw.scenes) ? raw.scenes : base.scenes,
    extraInstructions:
      typeof raw.extraInstructions === "string"
        ? raw.extraInstructions
        : base.extraInstructions,
    proseMode: (raw.proseMode as ProjectDraft["proseMode"]) ?? base.proseMode,
    activeOutlineChapterId:
      typeof raw.activeOutlineChapterId === "string"
        ? raw.activeOutlineChapterId
        : raw.activeOutlineChapterId === null
          ? null
          : base.activeOutlineChapterId,
  };
}

export const useDraftStore = create<DraftState>()(
  persist(
    (set, get) => ({
      byProject: {},
      panelOpen: false,
      tab: "scenes",
      setPanelOpen: (open) => {
        if (open) closePeerOverlays("draft");
        set({ panelOpen: open });
      },
      setTab: (tab) => set({ tab }),
      ensureProject: (projectId) => {
        if (get().byProject[projectId]) return;
        set((s) => ({
          byProject: { ...s.byProject, [projectId]: emptyDraft() },
        }));
      },
      getDraft: (projectId) => {
        if (!projectId) return emptyDraft();
        return normalizeDraft(get().byProject[projectId]);
      },
      addScene: (projectId, scene) => {
        get().ensureProject(projectId);
        const id = crypto.randomUUID();
        set((s) => {
          const draft = normalizeDraft(s.byProject[projectId]);
          return {
            byProject: {
              ...s.byProject,
              [projectId]: {
                ...draft,
                scenes: [
                  ...draft.scenes,
                  {
                    id,
                    title: scene?.title ?? `Scene ${draft.scenes.length + 1}`,
                    pov: scene?.pov ?? "",
                    tense: scene?.tense ?? "Past",
                    location: scene?.location ?? "",
                    beat: scene?.beat ?? "",
                  },
                ],
              },
            },
          };
        });
      },
      updateScene: (projectId, id, patch) =>
        set((s) => {
          const draft = s.byProject[projectId];
          if (!draft) return s;
          const norm = normalizeDraft(draft);
          return {
            byProject: {
              ...s.byProject,
              [projectId]: {
                ...norm,
                scenes: norm.scenes.map((sc) =>
                  sc.id === id ? { ...sc, ...patch } : sc,
                ),
              },
            },
          };
        }),
      removeScene: (projectId, id) =>
        set((s) => {
          const draft = s.byProject[projectId];
          if (!draft) return s;
          const norm = normalizeDraft(draft);
          return {
            byProject: {
              ...s.byProject,
              [projectId]: {
                ...norm,
                scenes: norm.scenes.filter((sc) => sc.id !== id),
              },
            },
          };
        }),
      reorderScenes: (projectId, orderedIds) =>
        set((s) => {
          const draft = s.byProject[projectId];
          if (!draft) return s;
          const norm = normalizeDraft(draft);
          const map = new Map(norm.scenes.map((sc) => [sc.id, sc]));
          const scenes = orderedIds
            .map((id) => map.get(id))
            .filter(Boolean) as DraftScene[];
          return {
            byProject: {
              ...s.byProject,
              [projectId]: { ...norm, scenes },
            },
          };
        }),
      setExtraInstructions: (projectId, text) => {
        get().ensureProject(projectId);
        set((s) => ({
          byProject: {
            ...s.byProject,
            [projectId]: {
              ...normalizeDraft(s.byProject[projectId]),
              extraInstructions: text,
            },
          },
        }));
      },
      setProseMode: (projectId, mode) => {
        get().ensureProject(projectId);
        set((s) => ({
          byProject: {
            ...s.byProject,
            [projectId]: {
              ...normalizeDraft(s.byProject[projectId]),
              proseMode: mode,
            },
          },
        }));
      },
      setActiveOutlineChapterId: (projectId, chapterId) => {
        get().ensureProject(projectId);
        set((s) => ({
          byProject: {
            ...s.byProject,
            [projectId]: {
              ...normalizeDraft(s.byProject[projectId]),
              activeOutlineChapterId: chapterId,
            },
          },
        }));
      },
      quickStartFromBible: (projectId, scenes) => {
        get().ensureProject(projectId);
        set((s) => ({
          byProject: {
            ...s.byProject,
            [projectId]: {
              ...normalizeDraft(s.byProject[projectId]),
              scenes: scenes.map((sc, i) => ({
                id: crypto.randomUUID(),
                title: sc.title ?? `Scene ${i + 1}`,
                pov: sc.pov ?? "",
                tense: sc.tense ?? "Past",
                location: sc.location ?? "",
                beat: sc.beat ?? "",
              })),
            },
          },
        }));
      },
      appendScenes: (projectId, scenes) => {
        get().ensureProject(projectId);
        set((s) => {
          const draft = normalizeDraft(s.byProject[projectId]);
          const base = draft.scenes.length;
          return {
            byProject: {
              ...s.byProject,
              [projectId]: {
                ...draft,
                scenes: [
                  ...draft.scenes,
                  ...scenes.map((sc, i) => ({
                    id: crypto.randomUUID(),
                    title: sc.title ?? `Scene ${base + i + 1}`,
                    pov: sc.pov ?? "",
                    tense: sc.tense ?? "Past",
                    location: sc.location ?? "",
                    beat: sc.beat ?? "",
                  })),
                ],
              },
            },
          };
        });
      },
      replaceDraftScenes: (projectId, scenes) => {
        get().ensureProject(projectId);
        set((s) => ({
          byProject: {
            ...s.byProject,
            [projectId]: {
              ...normalizeDraft(s.byProject[projectId]),
              scenes: scenes.map((sc, i) => ({
                id: sc.id || crypto.randomUUID(),
                title: sc.title ?? `Scene ${i + 1}`,
                pov: sc.pov ?? "",
                tense: sc.tense ?? "Past",
                location: sc.location ?? "",
                beat: sc.beat ?? "",
              })),
            },
          },
        }));
      },
    }),
    {
      name: "dreamcatcher.draft",
      partialize: (s) => ({ byProject: s.byProject }),
    },
  ),
);

registerOverlayCloser("draft", () =>
  useDraftStore.getState().setPanelOpen(false),
);
