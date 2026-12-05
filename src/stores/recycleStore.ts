import { create } from "zustand";
import { persist } from "zustand/middleware";
import { bibleApi } from "@/domain/bible/api";
import {
  purgeAllBibleTrash,
  restoreBibleTrashItem,
} from "@/domain/bible/bibleTrash";
import { parseBibleData } from "@/domain/bible/types";
import {
  emptyRecycleBinRows,
} from "@/domain/delete/emptyRecycleBin";
import {
  isBibleTrashKind,
  type LocalTrashItem,
  type RecycleBinRow,
} from "@/domain/delete/trashTypes";
import { titleFromCanvasCard, titleFromDocumentFields } from "@/domain/delete/recycleTitles";
import {
  closePeerOverlays,
  registerOverlayCloser,
} from "@/stores/overlayExclusive";
import { imageRepoApi } from "@/domain/images/imageRepo";
import { projectsApi } from "@/domain/projects/api";
import { useBibleStore } from "@/stores/bibleStore";
import {
  useCanvasStore,
  type CanvasCard,
} from "@/stores/canvasStore";
import {
  useDraftStore,
  type DraftScene,
} from "@/stores/draftStore";
import { useImageRepoStore } from "@/stores/imageRepoStore";
import { editJournal } from "@/lib/editJournal";
import { useProjectStore } from "@/stores/projectStore";

/**
 * Drop unsaved-body / retry state for documents being permanently deleted
 * (document rows, and documents of purged projects the store knows), so a
 * purged doc can't keep an "error" save status and block close for the session.
 */
async function forgetPurgedDocuments(rows: RecycleBinRow[]): Promise<void> {
  const project = useProjectStore.getState();
  const ids = new Set<string>();
  const purgedProjects = new Set<string>();
  const journalDrops: Promise<void>[] = [];
  for (const row of rows) {
    if (row.kind === "document") {
      ids.add(row.refId);
      // Crash journal of a chapter in a project that isn't open.
      if (row.projectId) journalDrops.push(editJournal.forget(row.projectId, row.refId));
    }
    if (row.kind === "project") {
      purgedProjects.add(row.refId);
      journalDrops.push(editJournal.forgetProject(row.refId));
    }
  }
  if (purgedProjects.size > 0) {
    for (const d of project.documents) {
      if (purgedProjects.has(d.projectId)) ids.add(d.id);
    }
  }
  project.forgetDocuments([...ids]);
  await Promise.all(journalDrops.map((p) => p.catch(() => undefined)));
}

export type RecycleFilter =
  | "all"
  | "project"
  | "document"
  | "character"
  | "location"
  | "faction"
  | "beat"
  | "scene"
  | "image"
  | "other";

type RecycleState = {
  panelOpen: boolean;
  setPanelOpen: (open: boolean) => void;
  filter: RecycleFilter;
  setFilter: (f: RecycleFilter) => void;
  rows: RecycleBinRow[];
  loading: boolean;
  localTrash: LocalTrashItem[];
  refresh: () => Promise<void>;
  softDeleteCanvasCard: (projectId: string, card: CanvasCard) => void;
  softDeleteDraftScene: (projectId: string, scene: DraftScene) => void;
  restoreRow: (row: RecycleBinRow) => Promise<void>;
  /**
   * Permanently remove every item currently listed in the bin, in one pass.
   * Continues past individual failures; throws only if items remain afterward.
   */
  emptyBin: () => Promise<{ attempted: number; remaining: number }>;
};

async function mutateBible(
  projectId: string,
  mut: (data: ReturnType<typeof parseBibleData>) => ReturnType<typeof parseBibleData>,
) {
  const store = useBibleStore.getState();
  if (store.projectId === projectId) {
    store.setData(mut(store.data));
    return;
  }
  const rec = await bibleApi.getStoryBible(projectId);
  const data = mut(parseBibleData(rec.dataJson));
  await bibleApi.saveStoryBible(projectId, rec.enabled, data);
}

export const useRecycleStore = create<RecycleState>()(
  persist(
    (set, get) => ({
      panelOpen: false,
      setPanelOpen: (open) => {
        if (open) closePeerOverlays("recycle");
        set({ panelOpen: open });
      },
      filter: "all",
      setFilter: (f) => set({ filter: f }),
      rows: [],
      loading: false,
      localTrash: [],

      softDeleteCanvasCard: (projectId, card) => {
        const item: LocalTrashItem = {
          id: `local-${crypto.randomUUID()}`,
          kind: "canvas_card",
          projectId,
          title: titleFromCanvasCard(card),
          deletedAt: new Date().toISOString(),
          payload: card,
        };
        set({ localTrash: [item, ...get().localTrash] });
        useCanvasStore.getState().removeCard(projectId, card.id);
      },

      softDeleteDraftScene: (projectId, scene) => {
        const item: LocalTrashItem = {
          id: `local-${crypto.randomUUID()}`,
          kind: "draft_beat",
          projectId,
          title: scene.title.trim() || "Draft scene",
          deletedAt: new Date().toISOString(),
          payload: scene,
        };
        set({ localTrash: [item, ...get().localTrash] });
        useDraftStore.getState().removeScene(projectId, scene.id);
      },

      refresh: async () => {
        set({ loading: true });
        const rows: RecycleBinRow[] = [];
        const projects = await projectsApi.listProjects().catch(() => []);
        const nameById = new Map(projects.map((p) => [p.id, p.name]));

        const deletedProjects = await projectsApi
          .listDeletedProjects()
          .catch(() => []);
        for (const p of deletedProjects) {
          nameById.set(p.id, p.name);
          rows.push({
            id: `project:${p.id}`,
            kind: "project",
            title: p.name,
            deletedAt: p.deletedAt ?? p.updatedAt,
            projectId: p.id,
            projectName: p.name,
            refId: p.id,
          });
        }

        const deletedDocs = await projectsApi
          .listDeletedDocuments(null)
          .catch(() => []);
        for (const d of deletedDocs) {
          rows.push({
            id: `document:${d.id}`,
            kind: "document",
            title: titleFromDocumentFields(d.title, d.body),
            deletedAt: d.deletedAt ?? d.updatedAt,
            projectId: d.projectId,
            projectName: nameById.get(d.projectId),
            refId: d.id,
          });
        }

        const activeId = useProjectStore.getState().activeProjectId;
        const projectIds = new Set<string>([
          ...projects.map((p) => p.id),
          ...deletedProjects.map((p) => p.id),
          ...(activeId ? [activeId] : []),
        ]);

        for (const projectId of projectIds) {
          let data = useBibleStore.getState().data;
          const bibleProject = useBibleStore.getState().projectId;
          if (bibleProject !== projectId) {
            try {
              const rec = await bibleApi.getStoryBible(projectId);
              data = parseBibleData(rec.dataJson);
            } catch {
              continue;
            }
          }
          for (const t of data.trash ?? []) {
            rows.push({
              id: `bible:${projectId}:${t.id}`,
              kind: t.kind,
              title: t.title,
              deletedAt: t.deletedAt,
              projectId,
              projectName: nameById.get(projectId),
              refId: t.id,
            });
          }

          try {
            const index = await imageRepoApi.list(projectId);
            for (const img of index.images) {
              if (!img.deletedAt) continue;
              rows.push({
                id: `image:${projectId}:${img.id}`,
                kind: "image",
                title: img.title || "Image",
                deletedAt: img.deletedAt,
                projectId,
                projectName: nameById.get(projectId),
                refId: img.id,
              });
            }
          } catch {
            /* ignore */
          }
        }

        for (const t of get().localTrash) {
          rows.push({
            id: t.id,
            kind: t.kind,
            title: t.title,
            deletedAt: t.deletedAt,
            projectId: t.projectId,
            projectName: nameById.get(t.projectId),
            refId: t.id,
          });
        }

        rows.sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
        set({ rows, loading: false });
      },

      restoreRow: async (row) => {
        if (row.kind === "project") {
          await projectsApi.restoreProject(row.refId);
          await useProjectStore.getState().loadProjects();
        } else if (row.kind === "document") {
          await projectsApi.restoreDocument(row.refId);
          const pid = useProjectStore.getState().activeProjectId;
          if (pid) {
            // Relist keeps unsaved / unconfirmed local bodies (R1).
            useProjectStore
              .getState()
              .setDocumentsFromDb(await projectsApi.listDocuments(pid));
          }
        } else if (isBibleTrashKind(row.kind)) {
          if (!row.projectId) return;
          await mutateBible(row.projectId, (data) =>
            restoreBibleTrashItem(data, row.refId),
          );
        } else if (row.kind === "image") {
          if (!row.projectId) return;
          await imageRepoApi.restore(row.projectId, row.refId);
          await useImageRepoStore.getState().refresh();
        } else if (row.kind === "canvas_card" || row.kind === "draft_beat") {
          const item = get().localTrash.find((t) => t.id === row.refId);
          if (!item) return;
          if (item.kind === "canvas_card") {
            const card = item.payload as CanvasCard;
            useCanvasStore.getState().ensureProject(item.projectId);
            const cards = useCanvasStore.getState().getCards(item.projectId);
            if (!cards.some((c) => c.id === card.id)) {
              useCanvasStore
                .getState()
                .setCards(item.projectId, [...cards, card]);
            }
          } else {
            const scene = item.payload as DraftScene;
            useDraftStore.getState().ensureProject(item.projectId);
            const draft = useDraftStore.getState().getDraft(item.projectId);
            if (!draft.scenes.some((s) => s.id === scene.id)) {
              useDraftStore.setState((s) => {
                const prev = s.byProject[item.projectId] ?? {
                  scenes: [],
                  extraInstructions: "",
                  proseMode: "muse-1.5" as const,
                  activeOutlineChapterId: null as string | null,
                };
                return {
                  byProject: {
                    ...s.byProject,
                    [item.projectId]: {
                      ...prev,
                      scenes: [...prev.scenes, scene],
                    },
                  },
                };
              });
            }
          }
          set({
            localTrash: get().localTrash.filter((t) => t.id !== row.refId),
          });
        }
        await get().refresh();
      },

      emptyBin: async () => {
        const { backupBeforeRisky } = await import("@/domain/backup/client");
        await backupBeforeRisky("empty-bin");
        // Ensure we have a fresh snapshot of everything currently in the bin.
        await get().refresh();
        const snapshot = [...get().rows];
        const attempted = snapshot.length;

        // Local canvas/draft trash — clear entirely in one shot.
        set({ localTrash: [] });

        // Bulk purge for DB / bible / images (no per-row refresh).
        const { failures } = await emptyRecycleBinRows(snapshot, {
          mutateBible,
        });

        // Active bible in memory may still show trash until refresh; force-clear too.
        const store = useBibleStore.getState();
        if (store.data?.trash?.length) {
          store.setData(purgeAllBibleTrash(store.data));
        }

        try {
          await useProjectStore.getState().loadProjects();
        } catch {
          /* non-fatal */
        }
        await useImageRepoStore.getState().refresh().catch(() => undefined);

        await get().refresh();

        // Second pass for anything still listed (e.g. race / partial list on first pass).
        if (get().rows.length > 0) {
          set({ localTrash: [] });
          await emptyRecycleBinRows([...get().rows], { mutateBible });
          if (useBibleStore.getState().data?.trash?.length) {
            useBibleStore
              .getState()
              .setData(purgeAllBibleTrash(useBibleStore.getState().data));
          }
          await get().refresh();
        }

        // Drop retry state of documents that are now really gone (R3).
        const stillListed = new Set(get().rows.map((r) => r.id));
        await forgetPurgedDocuments(snapshot.filter((r) => !stillListed.has(r.id)));

        const remaining = get().rows.length;
        if (remaining > 0) {
          const detail =
            failures[0] ??
            "Some items could not be permanently deleted. Try again.";
          throw new Error(
            `Empty bin left ${remaining} item${remaining === 1 ? "" : "s"}. ${detail}`,
          );
        }

        return { attempted, remaining: 0 };
      },
    }),
    {
      name: "dreamcatcher.recycle",
      partialize: (s) => ({ localTrash: s.localTrash }),
    },
  ),
);

registerOverlayCloser("recycle", () =>
  useRecycleStore.getState().setPanelOpen(false),
);
