import { create } from "zustand";

/**
 * "Why did the AI write this?" (extras round): exactly what each AI
 * suggestion was given, kept in memory for this session only (never saved to
 * disk or exported). Holds manuscript text and Bible facts, never keys.
 */
export type PromptLogEntry = {
  system: string;
  /** The full prompt text that was sent. */
  prompt: string;
  /** The Story Bible block inside it ("" when the Bible was off). */
  bibleBlock: string;
  /** The writer's request without the Bible block. */
  request: string;
  at: number;
};

export const PROMPT_LOG_MAX = 40;

type State = {
  entries: Record<string, PromptLogEntry>;
  record: (cardId: string, entry: Omit<PromptLogEntry, "at">) => void;
};

export const usePromptLogStore = create<State>()((set) => ({
  entries: {},
  record: (cardId, entry) =>
    set((s) => {
      const next = { ...s.entries, [cardId]: { ...entry, at: Date.now() } };
      const ids = Object.keys(next);
      if (ids.length > PROMPT_LOG_MAX) {
        ids
          .sort((a, b) => next[a]!.at - next[b]!.at)
          .slice(0, ids.length - PROMPT_LOG_MAX)
          .forEach((id) => delete next[id]);
      }
      return { entries: next };
    }),
}));

export function promptFor(cardId: string): PromptLogEntry | null {
  return usePromptLogStore.getState().entries[cardId] ?? null;
}
