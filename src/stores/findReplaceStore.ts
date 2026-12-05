import { create } from "zustand";
import type { FindMatch } from "@/domain/findReplace/findReplace";
import {
  closePeerOverlays,
  registerOverlayCloser,
} from "@/stores/overlayExclusive";

/** Criteria used for the last successful Find all (fingerprint for freshness). */
export type FindSearchCriteria = {
  query: string;
  caseSensitive: boolean;
  wholeWord: boolean;
  useRegex: boolean;
  includeBible: boolean;
  includeTitles: boolean;
  includeAliases: boolean;
};

export type FindReplaceState = {
  open: boolean;
  query: string;
  replacement: string;
  caseSensitive: boolean;
  wholeWord: boolean;
  /** When true, Find treats query as a RegExp pattern; replacement supports $1 / $&. */
  useRegex: boolean;
  includeBible: boolean;
  includeTitles: boolean;
  /**
   * "Also match aliases": when the query is exactly a Story Bible
   * character/location name or alias, also find that entry's other names.
   */
  includeAliases: boolean;
  /** Alias terms the last Find all actually used (apply must reuse them). */
  resultsAliasTerms: string[];
  matches: FindMatch[];
  searched: boolean;
  /**
   * Snapshot of find criteria at last setSearchResults. Null when results are
   * cleared. Replace is only enabled when this still matches live criteria —
   * prevents stale selected hits after query/option edits (Alice→[A]lice).
   */
  resultsCriteria: FindSearchCriteria | null;
  busy: boolean;
  /** Which field gets focus on open / re-focus (Ctrl+F → find, Ctrl+H → replace). */
  focusField: "find" | "replace";
  /** Bumped to (re)focus `focusField` — also while the dialog is already open. */
  focusTick: number;
  openModal: (seedQuery?: string, focusField?: "find" | "replace") => void;
  requestFocus: (focusField: "find" | "replace") => void;
  closeModal: () => void;
  setQuery: (q: string) => void;
  setReplacement: (r: string) => void;
  setCaseSensitive: (v: boolean) => void;
  setWholeWord: (v: boolean) => void;
  setUseRegex: (v: boolean) => void;
  setIncludeBible: (v: boolean) => void;
  setIncludeTitles: (v: boolean) => void;
  setIncludeAliases: (v: boolean) => void;
  /** Update match list only (selection toggles). Does not re-stamp criteria. */
  setMatches: (m: FindMatch[]) => void;
  /**
   * Commit Find all results and stamp current criteria as the search
   * fingerprint. `aliasTerms`: the alias names that search expanded to.
   */
  setSearchResults: (m: FindMatch[], aliasTerms?: string[]) => void;
  setSearched: (v: boolean) => void;
  setBusy: (v: boolean) => void;
  resetResults: () => void;
};

export function snapshotFindCriteria(s: {
  query: string;
  caseSensitive: boolean;
  wholeWord: boolean;
  useRegex: boolean;
  includeBible: boolean;
  includeTitles: boolean;
  includeAliases: boolean;
}): FindSearchCriteria {
  return {
    query: s.query.trim(),
    caseSensitive: s.caseSensitive,
    wholeWord: s.wholeWord,
    useRegex: s.useRegex,
    includeBible: s.includeBible,
    includeTitles: s.includeTitles,
    includeAliases: s.includeAliases,
  };
}

export function findCriteriaEqual(
  a: FindSearchCriteria | null | undefined,
  b: FindSearchCriteria,
): boolean {
  if (!a) return false;
  return (
    a.query === b.query &&
    a.caseSensitive === b.caseSensitive &&
    a.wholeWord === b.wholeWord &&
    a.useRegex === b.useRegex &&
    a.includeBible === b.includeBible &&
    a.includeTitles === b.includeTitles &&
    a.includeAliases === b.includeAliases
  );
}

/** True when Replace may run: have results whose criteria still match the form. */
export function findReplaceResultsAreFresh(
  s: Pick<
    FindReplaceState,
    | "searched"
    | "matches"
    | "resultsCriteria"
    | "query"
    | "caseSensitive"
    | "wholeWord"
    | "useRegex"
    | "includeBible"
    | "includeTitles"
    | "includeAliases"
  >,
): boolean {
  if (!s.searched || s.matches.length === 0 || !s.resultsCriteria) return false;
  return findCriteriaEqual(s.resultsCriteria, snapshotFindCriteria(s));
}

const clearResults = {
  matches: [] as FindMatch[],
  searched: false,
  resultsCriteria: null as FindSearchCriteria | null,
  resultsAliasTerms: [] as string[],
};

export const useFindReplaceStore = create<FindReplaceState>((set) => ({
  open: false,
  query: "",
  replacement: "",
  caseSensitive: false,
  wholeWord: false,
  useRegex: false,
  includeBible: true,
  includeTitles: true,
  includeAliases: false,
  resultsAliasTerms: [],
  matches: [],
  searched: false,
  resultsCriteria: null,
  busy: false,
  focusField: "find",
  focusTick: 0,
  requestFocus: (focusField) => set((s) => ({ focusField, focusTick: s.focusTick + 1 })),
  openModal: (seedQuery, focusField = "find") => {
    closePeerOverlays("find");
    set((s) => ({
      open: true,
      focusField,
      focusTick: s.focusTick + 1,
      query: seedQuery ?? s.query,
      ...clearResults,
      busy: false,
    }));
  },
  closeModal: () => set({ open: false, busy: false }),
  // Clearing matches with searched is intentional: stale selected hits must not
  // remain replaceable after query/options change (regex $n re-expand bug).
  setQuery: (q) => set({ query: q, ...clearResults }),
  setReplacement: (r) => set({ replacement: r }),
  setCaseSensitive: (v) => set({ caseSensitive: v, ...clearResults }),
  setWholeWord: (v) => set({ wholeWord: v, ...clearResults }),
  setUseRegex: (v) => set({ useRegex: v, ...clearResults }),
  setIncludeBible: (v) => set({ includeBible: v, ...clearResults }),
  setIncludeTitles: (v) => set({ includeTitles: v, ...clearResults }),
  setIncludeAliases: (v) => set({ includeAliases: v, ...clearResults }),
  setMatches: (m) => set({ matches: m }),
  setSearchResults: (m, aliasTerms = []) =>
    set((s) => ({
      matches: m,
      searched: true,
      resultsCriteria: snapshotFindCriteria(s),
      resultsAliasTerms: aliasTerms,
    })),
  setSearched: (v) => set({ searched: v }),
  setBusy: (v) => set({ busy: v }),
  resetResults: () => set({ ...clearResults }),
}));

registerOverlayCloser("find", () => useFindReplaceStore.getState().closeModal());
