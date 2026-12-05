import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  closePeerOverlays,
  registerOverlayCloser,
} from "@/stores/overlayExclusive";

export type PromiseItem = {
  id: string;
  text: string;
  status: "open" | "resolved";
  createdAt: string;
};

/** Stable empty list — never allocate `[]` per selector call (React #185). */
export const EMPTY_PROMISE_ITEMS: PromiseItem[] = [];

type PromiseTrackerState = {
  byProject: Record<string, PromiseItem[]>;
  panelOpen: boolean;
  setPanelOpen: (open: boolean) => void;
  getItems: (projectId: string | null) => PromiseItem[];
  addFromTexts: (projectId: string, texts: string[]) => void;
  toggleResolved: (projectId: string, id: string) => void;
  remove: (projectId: string, id: string) => void;
  clearResolved: (projectId: string) => void;
};

export const usePromiseTrackerStore = create<PromiseTrackerState>()(
  persist(
    (set, get) => ({
      byProject: {},
      panelOpen: false,
      setPanelOpen: (open) => {
        if (open) closePeerOverlays("promise");
        set({ panelOpen: open });
      },
      getItems: (projectId) =>
        projectId
          ? (get().byProject[projectId] ?? EMPTY_PROMISE_ITEMS)
          : EMPTY_PROMISE_ITEMS,
      addFromTexts: (projectId, texts) => {
        const existing = get().byProject[projectId] ?? [];
        const existingNorm = new Set(
          existing.map((i) => i.text.trim().toLowerCase()),
        );
        const added: PromiseItem[] = [];
        for (const t of texts) {
          const text = t.trim();
          if (!text) continue;
          const key = text.toLowerCase();
          if (existingNorm.has(key)) continue;
          existingNorm.add(key);
          added.push({
            id: crypto.randomUUID(),
            text,
            status: "open",
            createdAt: new Date().toISOString(),
          });
        }
        if (added.length === 0) return;
        set((s) => ({
          byProject: {
            ...s.byProject,
            [projectId]: [...existing, ...added],
          },
          panelOpen: true,
        }));
      },
      toggleResolved: (projectId, id) => {
        set((s) => ({
          byProject: {
            ...s.byProject,
            [projectId]: (s.byProject[projectId] ?? []).map((i) =>
              i.id === id
                ? {
                    ...i,
                    status: i.status === "open" ? "resolved" : "open",
                  }
                : i,
            ),
          },
        }));
      },
      remove: (projectId, id) => {
        set((s) => ({
          byProject: {
            ...s.byProject,
            [projectId]: (s.byProject[projectId] ?? []).filter(
              (i) => i.id !== id,
            ),
          },
        }));
      },
      clearResolved: (projectId) => {
        set((s) => ({
          byProject: {
            ...s.byProject,
            [projectId]: (s.byProject[projectId] ?? []).filter(
              (i) => i.status === "open",
            ),
          },
        }));
      },
    }),
    {
      name: "dreamcatcher.promise-tracker",
      partialize: (s) => ({ byProject: s.byProject }),
    },
  ),
);

registerOverlayCloser("promise", () =>
  usePromiseTrackerStore.getState().setPanelOpen(false),
);
