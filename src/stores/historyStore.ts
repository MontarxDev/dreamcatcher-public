import { create } from "zustand";
import { persist, type PersistStorage } from "zustand/middleware";
import type { VisualizeKind } from "@/ai/types";
import type { BibleChiclet } from "@/domain/bible/types";
import {
  cardsAfterSessionHistoryClear,
  isBrainstormKeeper,
  KEEPERS_PERSIST_KEY,
} from "@/domain/history/brainstormKeepers";
import {
  extractHistoryForPersist,
  normalizeHistoryPayload,
} from "@/domain/history/historyPersist";
import { registerCloseHook } from "@/lib/flushOnClose";
import type { BibleSuggestTarget } from "@/domain/bible/suggestBibleField";
import type { HistoryCard, HistoryCardStatus } from "@/domain/history/types";
import { useShellStore } from "@/stores/shellStore";

type HistoryState = {
  cards: HistoryCard[];
  activeAbort: AbortController | null;
  addPending: (input: {
    projectId: string | null;
    tool: string;
    label: string;
    promptSummary: string;
    chiclets?: BibleChiclet[];
    beforeSnippet?: string;
    sourceFrom?: number;
    sourceTo?: number;
    sourceTruncated?: boolean;
    sourceDocumentId?: string | null;
    providerUsed?: string;
    providerFallback?: boolean;
    brainstormCategory?: string;
    presetId?: string;
    bibleSuggestTarget?: BibleSuggestTarget;
    kind?: "text" | "image";
    visualizeKind?: VisualizeKind;
    imagePrompt?: string;
    seriesNextBook?: HistoryCard["seriesNextBook"];
  }) => string;
  updateCard: (
    id: string,
    patch: Partial<
      Pick<
        HistoryCard,
        | "label"
        | "content"
        | "status"
        | "error"
        | "chiclets"
        | "beforeSnippet"
        | "sourceFrom"
        | "sourceTo"
        | "sourceTruncated"
        | "sourceDocumentId"
        | "providerUsed"
        | "providerFallback"
        | "brainstormCategory"
        | "bibleSuggestTarget"
        | "thumbs"
        | "pinned"
        | "kind"
        | "imageUrl"
        | "imageMime"
        | "visualizeKind"
        | "imagePrompt"
        | "seriesNextBook"
        | "snapshotId"
        | "snapshotDocumentId"
      >
    >,
  ) => void;
  completeCard: (id: string, content: string) => void;
  /** Complete + optional label/abort clear in one store notification. */
  finishCard: (
    id: string,
    opts: { content: string; label?: string; clearAbort?: boolean },
  ) => void;
  completeImageCard: (id: string, imageUrl: string, mime?: string) => void;
  failCard: (id: string, error: string, status?: HistoryCardStatus) => void;
  removeCard: (id: string) => void;
  clearHistory: () => void;
  /**
   * The writer used this card: stamp it, and drop the other finished,
   * untouched options from the same run (same tool + source range). Returns
   * what was dropped so the caller can offer Undo.
   */
  markApplied: (id: string) => HistoryCard[];
  /** "Clear all": drop finished cards except applied ones and Keepers. Returns the dropped cards. */
  clearUnapplied: (projectId: string) => HistoryCard[];
  /** Undo a close / clear / auto-drop. */
  restoreCards: (cards: HistoryCard[]) => void;
  setAbort: (controller: AbortController | null) => void;
  cancelActive: () => void;
  removeChiclet: (cardId: string, chicletId: string) => void;
};

type HistorySlice = { cards: HistoryCard[] };
type HistoryStored = { state: HistorySlice; version?: number };

/** Streaming updates fire per token; write at most once per this window. */
const PERSIST_DEBOUNCE_MS = 400;

let pendingWrite: { name: string; value: HistoryStored } | null = null;
let writeTimer: ReturnType<typeof setTimeout> | null = null;

function writeNow(name: string, value: HistoryStored): void {
  if (typeof localStorage === "undefined") return;
  const cards = value.state.cards;
  try {
    const rows = extractHistoryForPersist(cards);
    localStorage.setItem(name, JSON.stringify({ state: { cards: rows }, version: value.version ?? 0 }));
    return;
  } catch {
    // Quota / serialization trouble: fall back to keepers only — never throw
    // into the app and never overwrite saved keepers with nothing.
  }
  try {
    const rows = extractHistoryForPersist(cards.filter((c) => isBrainstormKeeper(c)));
    localStorage.setItem(name, JSON.stringify({ state: { cards: rows }, version: value.version ?? 0 }));
  } catch {
    // storage unavailable — History stays session-only
  }
}

/** Write any debounced History save immediately (close hooks, tests). */
export function flushHistoryPersist(): void {
  if (writeTimer) clearTimeout(writeTimer);
  writeTimer = null;
  const p = pendingWrite;
  pendingWrite = null;
  if (p) writeNow(p.name, p.value);
}

const historyStorage: PersistStorage<HistorySlice> = {
  getItem: (name) => {
    try {
      const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(name);
      if (raw == null) return null;
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === "object" && "state" in (parsed as object)) {
        return parsed as HistoryStored;
      }
      return { state: parsed as HistorySlice, version: 0 };
    } catch {
      return null;
    }
  },
  setItem: (name, value) => {
    pendingWrite = { name, value: value as HistoryStored };
    if (writeTimer) return;
    writeTimer = setTimeout(flushHistoryPersist, PERSIST_DEBOUNCE_MS);
  },
  removeItem: (name) => {
    pendingWrite = null;
    if (writeTimer) clearTimeout(writeTimer);
    writeTimer = null;
    try {
      localStorage.removeItem(name);
    } catch {
      /* ignore */
    }
  },
};

if (typeof window !== "undefined") {
  registerCloseHook(flushHistoryPersist);
  window.addEventListener("pagehide", flushHistoryPersist);
  window.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushHistoryPersist();
  });
}

export const useHistoryStore = create<HistoryState>()(
  persist(
    (set, get) => ({
      cards: [],
      activeAbort: null,

      addPending: ({
        projectId,
        tool,
        label,
        promptSummary,
        chiclets,
        beforeSnippet,
        sourceFrom,
        sourceTo,
        sourceTruncated,
        sourceDocumentId,
        providerUsed,
        providerFallback,
        brainstormCategory,
        presetId,
        bibleSuggestTarget,
        kind,
        visualizeKind,
        imagePrompt,
        seriesNextBook,
      }) => {
        const id = crypto.randomUUID();
        const card: HistoryCard = {
          id,
          projectId,
          tool,
          label,
          promptSummary,
          content: "",
          status: "pending",
          chiclets: chiclets ?? [],
          removedChicletIds: [],
          createdAt: new Date().toISOString(),
          beforeSnippet,
          sourceFrom,
          sourceTo,
          sourceTruncated,
          sourceDocumentId,
          providerUsed,
          providerFallback,
          brainstormCategory,
          ...(presetId ? { presetId } : {}),
          bibleSuggestTarget,
          thumbs: null,
          pinned: false,
          kind: kind ?? "text",
          visualizeKind,
          imagePrompt,
          seriesNextBook,
        };
        set((state) => ({ cards: [card, ...state.cards] }));
        // Focus History rail so the user sees the new pending card (expand if collapsed).
        useShellStore.getState().setRightSidebarTab("history");
        useShellStore.getState().setRightSidebarCollapsed(false);
        return id;
      },

      updateCard: (id, patch) =>
        set((state) => ({
          cards: state.cards.map((c) => (c.id === id ? { ...c, ...patch } : c)),
        })),

      completeCard: (id, content) => get().finishCard(id, { content }),

      finishCard: (id, opts) =>
        set((state) => ({
          cards: state.cards.map((c) =>
            c.id === id
              ? {
                  ...c,
                  content: opts.content,
                  status: "complete" as const,
                  error: undefined,
                  kind: "text" as const,
                  ...(opts.label != null ? { label: opts.label } : {}),
                }
              : c,
          ),
          ...(opts.clearAbort ? { activeAbort: null } : {}),
        })),

      completeImageCard: (id, imageUrl, mime) =>
        get().updateCard(id, {
          imageUrl,
          imageMime: mime,
          content: "",
          status: "complete",
          error: undefined,
          kind: "image",
        }),

      failCard: (id, error, status = "error") =>
        get().updateCard(id, { status, error }),

      removeCard: (id) =>
        set((state) => ({ cards: state.cards.filter((c) => c.id !== id) })),

      // Session-only clear: keep durable brainstorm keepers so partialize
      // does not write [] over localStorage keepers.
      clearHistory: () =>
        set((state) => ({
          cards: cardsAfterSessionHistoryClear(state.cards),
        })),

      markApplied: (id) => {
        const card = get().cards.find((c) => c.id === id);
        if (!card) return [];
        const sameRun = (c: HistoryCard) =>
          c.id !== id &&
          card.sourceFrom != null &&
          c.tool === card.tool &&
          c.projectId === card.projectId &&
          c.sourceFrom === card.sourceFrom &&
          c.sourceTo === card.sourceTo &&
          c.status === "complete" &&
          !c.appliedAt &&
          !c.pinned &&
          c.thumbs !== "up";
        const dropped = get().cards.filter(sameRun);
        set((state) => ({
          cards: state.cards
            .filter((c) => !dropped.includes(c))
            .map((c) => (c.id === id ? { ...c, appliedAt: new Date().toISOString() } : c)),
        }));
        return dropped;
      },

      clearUnapplied: (projectId) => {
        const keep = new Set(
          cardsAfterSessionHistoryClear(get().cards).map((c) => c.id),
        );
        const dropped = get().cards.filter(
          (c) =>
            c.projectId === projectId &&
            !keep.has(c.id) &&
            !c.appliedAt &&
            c.status !== "pending",
        );
        set((state) => ({ cards: state.cards.filter((c) => !dropped.includes(c)) }));
        return dropped;
      },

      restoreCards: (cards) =>
        set((state) => {
          const have = new Set(state.cards.map((c) => c.id));
          const back = cards.filter((c) => !have.has(c.id));
          return {
            cards: [...state.cards, ...back].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
          };
        }),

      setAbort: (controller) => {
        if (get().activeAbort === controller) return;
        set({ activeAbort: controller });
      },

      cancelActive: () => {
        get().activeAbort?.abort();
        set({ activeAbort: null });
      },

      removeChiclet: (cardId, chicletId) =>
        set((state) => ({
          cards: state.cards.map((c) =>
            c.id === cardId
              ? {
                  ...c,
                  chiclets: c.chiclets.filter((ch) => ch.id !== chicletId),
                  removedChicletIds: c.removedChicletIds.includes(chicletId)
                    ? c.removedChicletIds
                    : [...c.removedChicletIds, chicletId],
                }
              : c,
          ),
        })),
    }),
    {
      name: KEEPERS_PERSIST_KEY,
      storage: historyStorage,
      // The raw cards go to the (debounced) storage, which extracts what is
      // saved: complete un-kept cards + keepers, bounded (historyPersist.ts).
      partialize: (s) => ({ cards: s.cards }),
      merge: (persisted, current) => {
        const restored = normalizeHistoryPayload(persisted);
        const seen = new Set(current.cards.map((c) => c.id));
        return {
          ...current,
          cards: [...current.cards, ...restored.filter((c) => !seen.has(c.id))],
        };
      },
    },
  ),
);
