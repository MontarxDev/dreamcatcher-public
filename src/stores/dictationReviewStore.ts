import { create } from "zustand";
import { splitKept, type RambleSegment, type RamblePlan, type RecheckStats } from "@/domain/stt/rambleFilter";
import type { RemovedRepeat } from "@/domain/stt/repeatCollapse";
import { toast } from "@/stores/toastStore";
import { useDictationSetAsideStore } from "@/stores/dictationSetAsideStore";

export type PendingReview = {
  segments: RambleSegment[];
  plan: RamblePlan;
  /** The whole transcript (repeats collapsed) — for "Insert everything". */
  fullText: string;
  removedRepeats: RemovedRepeat[];
  /** How many unclear parts were re-asked one at a time (shown in the dialog). */
  recheck?: RecheckStats;
  /** Inserts the final text where the dictation was started. */
  commit: (text: string) => Promise<void>;
};

export type RepeatNote = {
  removed: RemovedRepeat[];
  /**
   * Puts the original wording back; false if the text was edited meanwhile.
   * Absent when the text went through the off-topic review (the removed
   * repeats are still in Set aside).
   */
  undo?: () => boolean;
};

type State = {
  pending: PendingReview | null;
  note: RepeatNote | null;
  open: (p: PendingReview) => void;
  toggleKeep: (id: number) => void;
  setKeep: (id: number, keep: boolean) => void;
  confirm: () => Promise<void>;
  insertAll: () => Promise<void>;
  cancel: () => void;
  setNote: (n: RepeatNote | null) => void;
  clearNote: () => void;
  runUndo: () => boolean;
};

/** Insert; if that fails (editor closed, field gone) keep the text instead of losing it. */
async function commitSafely(p: PendingReview, text: string): Promise<void> {
  try {
    await p.commit(text);
  } catch {
    useDictationSetAsideStore.getState().add([{ text, reason: "insert-failed" }]);
    toast("Couldn't insert the dictation here. It's saved in Settings → Voice → Set aside.", "error");
  }
}

export const useDictationReviewStore = create<State>((set, get) => ({
  pending: null,
  note: null,
  open: (p) => set({ pending: p }),
  toggleKeep: (id) => {
    const p = get().pending;
    if (!p) return;
    set({
      pending: {
        ...p,
        segments: p.segments.map((s) => (s.id === id ? { ...s, keep: !s.keep } : s)),
      },
    });
  },
  setKeep: (id, keep) => {
    const p = get().pending;
    if (!p) return;
    set({
      pending: {
        ...p,
        segments: p.segments.map((s) => (s.id === id ? { ...s, keep } : s)),
      },
    });
  },
  confirm: async () => {
    const p = get().pending;
    if (!p) return;
    const { kept, setAside } = splitKept(p.segments);
    useDictationSetAsideStore.getState().add(
      setAside.map((s) => ({
        text: s.text,
        reason: s.label === "unsure" ? ("unsure" as const) : ("off-topic" as const),
      })),
    );
    set({ pending: null });
    if (kept.trim()) await commitSafely(p, kept);
  },
  insertAll: async () => {
    const p = get().pending;
    if (!p) return;
    set({ pending: null });
    await commitSafely(p, p.fullText);
  },
  cancel: () => {
    const p = get().pending;
    if (!p) return;
    useDictationSetAsideStore.getState().add([{ text: p.fullText, reason: "cancelled" }]);
    set({ pending: null });
  },
  setNote: (n) => {
    if (!n || n.removed.length === 0) {
      set({ note: null });
      return;
    }
    useDictationSetAsideStore.getState().add(
      n.removed.map((r) => ({ text: r.text, reason: "repeat" as const })),
    );
    set({ note: n });
  },
  clearNote: () => set({ note: null }),
  runUndo: () => {
    const n = get().note;
    if (!n?.undo) return false;
    const ok = n.undo();
    if (ok) set({ note: null });
    return ok;
  },
}));
