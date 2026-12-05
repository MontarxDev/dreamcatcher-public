import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  closePeerOverlays,
  registerOverlayCloser,
} from "@/stores/overlayExclusive";

export type CanvasCardKind =
  | "character"
  | "beat"
  | "image"
  | "theme"
  | "note";

export type CanvasCard = {
  id: string;
  kind: CanvasCardKind;
  title: string;
  body: string;
  x: number;
  y: number;
};

/** Shared empty array for selectors — never allocate `[]` in a zustand selector. */
export const EMPTY_CANVAS_CARDS: CanvasCard[] = [];

type ProjectCanvas = {
  cards: CanvasCard[];
};

type CanvasState = {
  byProject: Record<string, ProjectCanvas>;
  boardOpen: boolean;
  setBoardOpen: (open: boolean) => void;
  ensureProject: (projectId: string) => void;
  getCards: (projectId: string | null) => CanvasCard[];
  addCard: (
    projectId: string,
    kind: CanvasCardKind,
    partial?: Partial<CanvasCard>,
  ) => string;
  updateCard: (
    projectId: string,
    id: string,
    patch: Partial<CanvasCard>,
  ) => void;
  removeCard: (projectId: string, id: string) => void;
  moveCard: (projectId: string, id: string, x: number, y: number) => void;
  setCards: (projectId: string, cards: CanvasCard[]) => void;
};

export const useCanvasStore = create<CanvasState>()(
  persist(
    (set, get) => ({
      byProject: {},
      boardOpen: false,
      setBoardOpen: (open) => {
        if (open) closePeerOverlays("canvas");
        set({ boardOpen: open });
      },
      ensureProject: (projectId) => {
        if (get().byProject[projectId]) return;
        set((s) => ({
          byProject: { ...s.byProject, [projectId]: { cards: [] } },
        }));
      },
  getCards: (projectId) => {
    if (!projectId) return EMPTY_CANVAS_CARDS;
    return get().byProject[projectId]?.cards ?? EMPTY_CANVAS_CARDS;
  },
      addCard: (projectId, kind, partial) => {
        get().ensureProject(projectId);
        const id = crypto.randomUUID();
        const labels: Record<CanvasCardKind, string> = {
          character: "Character",
          beat: "Beat",
          image: "Image",
          theme: "Theme",
          note: "Note",
        };
        set((s) => {
          const cards = s.byProject[projectId]?.cards ?? [];
          return {
            byProject: {
              ...s.byProject,
              [projectId]: {
                cards: [
                  ...cards,
                  {
                    id,
                    kind,
                    title: partial?.title ?? labels[kind],
                    body: partial?.body ?? "",
                    x: partial?.x ?? 80 + (cards.length % 4) * 220,
                    y: partial?.y ?? 80 + Math.floor(cards.length / 4) * 160,
                  },
                ],
              },
            },
          };
        });
        return id;
      },
      updateCard: (projectId, id, patch) =>
        set((s) => {
          const cards = s.byProject[projectId]?.cards ?? [];
          return {
            byProject: {
              ...s.byProject,
              [projectId]: {
                cards: cards.map((c) => (c.id === id ? { ...c, ...patch } : c)),
              },
            },
          };
        }),
      removeCard: (projectId, id) =>
        set((s) => ({
          byProject: {
            ...s.byProject,
            [projectId]: {
              cards: (s.byProject[projectId]?.cards ?? []).filter(
                (c) => c.id !== id,
              ),
            },
          },
        })),
      moveCard: (projectId, id, x, y) =>
        get().updateCard(projectId, id, { x, y }),
      setCards: (projectId, cards) => {
        get().ensureProject(projectId);
        set((s) => ({
          byProject: { ...s.byProject, [projectId]: { cards } },
        }));
      },
    }),
    {
      name: "dreamcatcher.canvas",
      partialize: (s) => ({ byProject: s.byProject }),
    },
  ),
);

registerOverlayCloser("canvas", () =>
  useCanvasStore.getState().setBoardOpen(false),
);
