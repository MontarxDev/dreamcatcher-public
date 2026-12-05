import { create } from "zustand";

export const SET_ASIDE_MAX = 100;
const KEY = "dreamcatcher.stt.setAside";

export type SetAsideReason = "off-topic" | "unsure" | "repeat" | "cancelled" | "insert-failed";

export type SetAsideItem = {
  id: string;
  text: string;
  reason: SetAsideReason;
  ts: number;
};

type State = {
  items: SetAsideItem[];
  add: (entries: Array<{ text: string; reason: SetAsideReason }>) => void;
  remove: (id: string) => void;
  clear: () => void;
  hydrate: () => void;
};

function save(items: SetAsideItem[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    /* storage full / unavailable: in-memory list still works */
  }
}

let counter = 0;

/**
 * Text the voice tools held back (off-topic, unsure, collapsed repeats, a
 * cancelled review). Nothing in dictation deletes text for good: it lands
 * here, on this computer only (localStorage), until the user clears it.
 */
export const useDictationSetAsideStore = create<State>((set, get) => ({
  items: [],
  add: (entries) => {
    const now = Date.now();
    const fresh: SetAsideItem[] = [];
    for (const e of entries) {
      const text = e.text.trim();
      if (!text) continue;
      fresh.push({ id: `sa-${now}-${counter++}`, text, reason: e.reason, ts: now });
    }
    if (fresh.length === 0) return;
    const items = [...fresh.reverse(), ...get().items].slice(0, SET_ASIDE_MAX);
    set({ items });
    save(items);
  },
  remove: (id) => {
    const items = get().items.filter((i) => i.id !== id);
    set({ items });
    save(items);
  },
  clear: () => {
    set({ items: [] });
    save([]);
  },
  hydrate: () => {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return;
      const data: unknown = JSON.parse(raw);
      if (!Array.isArray(data)) return;
      const items = data
        .filter(
          (i): i is SetAsideItem =>
            !!i && typeof i.id === "string" && typeof i.text === "string",
        )
        .slice(0, SET_ASIDE_MAX);
      set({ items });
    } catch {
      /* corrupt: ignore */
    }
  },
}));

useDictationSetAsideStore.getState().hydrate();
