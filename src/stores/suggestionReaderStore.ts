import { create } from "zustand";

/**
 * Large reader for Rewrite/Expand/Describe suggestion cards. The modal never
 * replaces text itself: it asks the card (which owns the safe Replace logic)
 * through `replaceRequest`.
 */
type SuggestionReaderState = {
  openId: string | null;
  replaceRequest: string | null;
  /** Partial accept: the text to use instead of the whole suggestion. */
  replaceText: string | null;
  open: (cardId: string) => void;
  close: () => void;
  requestReplace: (cardId: string, text?: string) => void;
  clearReplaceRequest: () => void;
};

export const useSuggestionReaderStore = create<SuggestionReaderState>((set) => ({
  openId: null,
  replaceRequest: null,
  replaceText: null,
  open: (cardId) => set({ openId: cardId }),
  close: () => set({ openId: null }),
  requestReplace: (cardId, text) => set({ replaceRequest: cardId, replaceText: text ?? null, openId: null }),
  clearReplaceRequest: () => set({ replaceRequest: null, replaceText: null }),
}));

/** ~140-character preview, cut at a word. */
export function suggestionPreview(text: string, max = 140): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max);
  const sp = cut.lastIndexOf(" ");
  return `${(sp > 60 ? cut.slice(0, sp) : cut).trimEnd()}…`;
}
