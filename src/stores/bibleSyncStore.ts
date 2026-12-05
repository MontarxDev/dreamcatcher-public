import { create } from "zustand";
import type { BibleSyncReviewItem } from "@/domain/bibleSync/types";

/**
 * Dismissed review keys are remembered per project in localStorage (the
 * review queue itself is ephemeral), so a dismissed weak-evidence / fragment
 * item does not come back on every re-sync (N2-M4).
 */
export const DISMISSED_STORAGE_PREFIX = "dreamcatcher.bibleSync.dismissed.";
/** Most recent dismissed keys kept per project. */
export const DISMISSED_MAX = 500;
const NO_PROJECT = "_";

type State = {
  reviewQueue: BibleSyncReviewItem[];
  /** projectId → dismissed content keys (lazy-loaded from localStorage). */
  dismissedKeys: Record<string, string[]>;
  /**
   * Adds items, skipping any whose key (or id) is already queued, repeated
   * in the batch, or dismissed for the item's project. Returns how many
   * items were actually added.
   */
  enqueue: (items: BibleSyncReviewItem[]) => number;
  /** Removes the item and remembers its key as dismissed for its project. */
  dismiss: (itemId: string) => void;
  isDismissed: (projectId: string | null | undefined, key: string | undefined) => boolean;
  /** All dismissed keys for a project (lazy-loaded). */
  dismissedKeysFor: (projectId: string | null | undefined) => string[];
  clearDismissed: (projectId: string | null | undefined) => void;
  /** A deleted project: drop its queued items and its stored dismissed keys. */
  forgetProject: (projectId: string) => void;
  /** Undo of a resolve: forget the dismissal and put the item back (front). */
  restore: (item: BibleSyncReviewItem) => void;
  clear: () => void;
  /** Story Bible modal: review list expanded (UI only, not persisted). */
  reviewPanelOpen: boolean;
  setReviewPanelOpen: (open: boolean) => void;
};

function dedupeKey(item: BibleSyncReviewItem): string {
  return item.key ? `k:${item.key}` : `id:${item.id}`;
}

function projectSlot(projectId: string | null | undefined): string {
  return projectId || NO_PROJECT;
}

function storage(): Storage | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

function loadDismissed(slot: string): string[] {
  const ls = storage();
  if (!ls) return [];
  try {
    const raw = ls.getItem(DISMISSED_STORAGE_PREFIX + slot);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter((k): k is string => typeof k === "string")
      : [];
  } catch {
    return [];
  }
}

function saveDismissed(slot: string, keys: string[]): void {
  const ls = storage();
  if (!ls) return;
  try {
    if (keys.length === 0) ls.removeItem(DISMISSED_STORAGE_PREFIX + slot);
    else ls.setItem(DISMISSED_STORAGE_PREFIX + slot, JSON.stringify(keys));
  } catch {
    /* quota / private mode: memory-only */
  }
}

export const useBibleSyncStore = create<State>((set, get) => {
  /** Dismissed keys for a slot, loading from storage on first use. */
  const keysFor = (slot: string): string[] => {
    const cached = get().dismissedKeys[slot];
    if (cached) return cached;
    const loaded = loadDismissed(slot);
    set((s) => ({ dismissedKeys: { ...s.dismissedKeys, [slot]: loaded } }));
    return loaded;
  };

  return {
    reviewQueue: [],
    dismissedKeys: {},
    enqueue: (items) => {
      // Warm the dismissed cache outside the queue update.
      const slots = new Set(items.map((i) => projectSlot(i.projectId)));
      const dismissed = new Map(
        [...slots].map((slot) => [slot, new Set(keysFor(slot))] as const),
      );
      const queue = get().reviewQueue;
      const seen = new Set(queue.map(dedupeKey));
      const seenIds = new Set(queue.map((i) => i.id));
      const added: BibleSyncReviewItem[] = [];
      for (const item of items) {
        if (item.key && dismissed.get(projectSlot(item.projectId))?.has(item.key)) {
          continue;
        }
        const k = dedupeKey(item);
        if (seen.has(k) || seenIds.has(item.id)) continue;
        seen.add(k);
        seenIds.add(item.id);
        added.push(item);
      }
      if (added.length > 0) {
        set((s) => ({ reviewQueue: [...s.reviewQueue, ...added] }));
      }
      return added.length;
    },
    dismiss: (itemId) => {
      const item = get().reviewQueue.find((i) => i.id === itemId);
      if (item?.key) {
        const slot = projectSlot(item.projectId);
        const prev = keysFor(slot).filter((k) => k !== item.key);
        const next = [...prev, item.key].slice(-DISMISSED_MAX);
        saveDismissed(slot, next);
        set((s) => ({ dismissedKeys: { ...s.dismissedKeys, [slot]: next } }));
      }
      set((s) => ({ reviewQueue: s.reviewQueue.filter((i) => i.id !== itemId) }));
    },
    dismissedKeysFor: (projectId) => keysFor(projectSlot(projectId)),
    isDismissed: (projectId, key) =>
      Boolean(key) && keysFor(projectSlot(projectId)).includes(key!),
    clearDismissed: (projectId) => {
      const slot = projectSlot(projectId);
      saveDismissed(slot, []);
      set((s) => ({ dismissedKeys: { ...s.dismissedKeys, [slot]: [] } }));
    },
    forgetProject: (projectId) => {
      const slot = projectSlot(projectId);
      saveDismissed(slot, []);
      set((s) => {
        const { [slot]: _gone, ...rest } = s.dismissedKeys;
        void _gone;
        return {
          dismissedKeys: rest,
          reviewQueue: s.reviewQueue.filter((i) => projectSlot(i.projectId) !== slot),
        };
      });
    },
    restore: (item) => {
      if (item.key) {
        const slot = projectSlot(item.projectId);
        const prev = keysFor(slot);
        if (prev.includes(item.key)) {
          const next = prev.filter((k) => k !== item.key);
          saveDismissed(slot, next);
          set((s) => ({ dismissedKeys: { ...s.dismissedKeys, [slot]: next } }));
        }
      }
      set((s) =>
        s.reviewQueue.some((i) => i.id === item.id || (item.key && i.key === item.key))
          ? s
          : { reviewQueue: [item, ...s.reviewQueue] },
      );
    },
    clear: () => set({ reviewQueue: [] }),
    reviewPanelOpen: false,
    setReviewPanelOpen: (open) => set({ reviewPanelOpen: open }),
  };
});
