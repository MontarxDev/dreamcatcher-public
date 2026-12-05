import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  DEFAULT_TOOLBAR_PINS,
  normalizeToolbarPins,
  pinTool,
  unpinTool,
  movePin,
  type ToolbarToolId,
} from "@/domain/shell/toolbarLayout";

type ToolbarLayoutState = {
  pinnedToolIds: ToolbarToolId[];
  setPinnedToolIds: (ids: ToolbarToolId[]) => void;
  pin: (id: ToolbarToolId) => void;
  unpin: (id: ToolbarToolId) => void;
  move: (fromIndex: number, toIndex: number) => void;
  resetToDefaults: () => void;
  isPinned: (id: ToolbarToolId) => boolean;
};

export const useToolbarLayoutStore = create<ToolbarLayoutState>()(
  persist(
    (set, get) => ({
      pinnedToolIds: [...DEFAULT_TOOLBAR_PINS],
      setPinnedToolIds: (ids) =>
        set({ pinnedToolIds: normalizeToolbarPins(ids) }),
      pin: (id) =>
        set({ pinnedToolIds: pinTool(get().pinnedToolIds, id) }),
      unpin: (id) =>
        set({ pinnedToolIds: unpinTool(get().pinnedToolIds, id) }),
      move: (from, to) =>
        set({ pinnedToolIds: movePin(get().pinnedToolIds, from, to) }),
      resetToDefaults: () =>
        set({ pinnedToolIds: [...DEFAULT_TOOLBAR_PINS] }),
      isPinned: (id) => get().pinnedToolIds.includes(id),
    }),
    {
      name: "dreamcatcher.toolbarLayout",
      partialize: (s) => ({ pinnedToolIds: s.pinnedToolIds }),
      merge: (persisted, current) => {
        const p = persisted as { pinnedToolIds?: string[] } | undefined;
        return {
          ...current,
          pinnedToolIds: normalizeToolbarPins(
            p?.pinnedToolIds ?? current.pinnedToolIds,
          ),
        };
      },
    },
  ),
);
