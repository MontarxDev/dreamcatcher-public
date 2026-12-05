import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  BUILTIN_STORY_TOOLS,
  filterKnownStoryToolIds,
  type StoryToolDef,
} from "@/domain/storyTools/builtin";
import {
  closePeerOverlays,
  registerOverlayCloser,
} from "@/stores/overlayExclusive";

type StoryToolsState = {
  favorites: string[];
  pinnedIds: string[];
  panelOpen: boolean;
  setPanelOpen: (open: boolean) => void;
  allStoryTools: () => StoryToolDef[];
  toggleFavorite: (id: string) => void;
  togglePin: (id: string) => void;
  pinnedStoryTools: () => StoryToolDef[];
};

const LEGACY_STORAGE_KEY = "dreamcatcher.plugins";
const STORAGE_KEY = "dreamcatcher.storyTools";

/**
 * One-time migration from the old code+custom "plugins" store.
 * Story Tools are code-only now — favorites/pinnedIds carry over (filtered to
 * known builtin ids); any persisted `custom` prompt templates are dropped.
 * Runs before the persist middleware hydrates so the new key is seeded first.
 */
function migrateLegacyPluginsStorage(): void {
  if (typeof localStorage === "undefined") return;
  try {
    if (localStorage.getItem(STORAGE_KEY)) return;
    const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
    if (!legacyRaw) return;
    const legacy = JSON.parse(legacyRaw) as {
      state?: { favorites?: unknown; pinnedIds?: unknown };
    };
    const legacyFavorites = Array.isArray(legacy.state?.favorites)
      ? (legacy.state!.favorites as unknown[]).filter(
          (id): id is string => typeof id === "string",
        )
      : [];
    const legacyPinnedIds = Array.isArray(legacy.state?.pinnedIds)
      ? (legacy.state!.pinnedIds as unknown[]).filter(
          (id): id is string => typeof id === "string",
        )
      : [];
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        state: {
          favorites: filterKnownStoryToolIds(legacyFavorites),
          pinnedIds: filterKnownStoryToolIds(legacyPinnedIds),
        },
        version: 0,
      }),
    );
  } catch {
    // Malformed legacy storage — start clean rather than throw.
  }
}

migrateLegacyPluginsStorage();

export const useStoryToolsStore = create<StoryToolsState>()(
  persist(
    (set, get) => ({
      favorites: [],
      pinnedIds: [],
      panelOpen: false,
      setPanelOpen: (open) => {
        if (open) closePeerOverlays("storyTools");
        set({ panelOpen: open });
      },
      allStoryTools: () => {
        const { favorites, pinnedIds } = get();
        return BUILTIN_STORY_TOOLS.map((t) => ({
          ...t,
          favorite: favorites.includes(t.id),
          pinned: pinnedIds.includes(t.id),
        }));
      },
      toggleFavorite: (id) =>
        set((s) => ({
          favorites: s.favorites.includes(id)
            ? s.favorites.filter((x) => x !== id)
            : [...s.favorites, id],
        })),
      togglePin: (id) =>
        set((s) => ({
          pinnedIds: s.pinnedIds.includes(id)
            ? s.pinnedIds.filter((x) => x !== id)
            : [...s.pinnedIds, id],
        })),
      pinnedStoryTools: () =>
        get()
          .allStoryTools()
          .filter((t) => get().pinnedIds.includes(t.id)),
    }),
    {
      name: STORAGE_KEY,
      partialize: (s) => ({
        favorites: s.favorites,
        pinnedIds: s.pinnedIds,
      }),
    },
  ),
);

registerOverlayCloser("storyTools", () =>
  useStoryToolsStore.getState().setPanelOpen(false),
);
