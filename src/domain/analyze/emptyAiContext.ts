/**
 * Detect Analyze / corpus preview with no AI-eligible chapters due to exclusions.
 */

import type { AnalyzeScope } from "@/domain/analyze/types";
import { isExcludedFromAi } from "@/domain/projects/excludeFromAi";

export type DocumentLikeForAiContext = {
  id: string;
  title: string;
  kind: string;
  deletedAt?: string | null;
  excludeFromAi?: boolean | null;
};

export type EmptyAiContextBanner = {
  title: string;
  help: string;
};

/**
 * When preview has 0 words/chapters because chapters are excluded from AI,
 * return banner copy. Returns null when empty for other reasons (no docs,
 * empty bodies, empty selection, etc.).
 */
export function emptyAiContextBanner(input: {
  previewWords: number;
  previewChapters: number;
  scope: AnalyzeScope;
  documents: DocumentLikeForAiContext[];
  activeDocumentId?: string | null;
  /** Selected chapter ids when scope === "documents". */
  selectedDocumentIds?: string[];
}): EmptyAiContextBanner | null {
  if (input.previewWords > 0 || input.previewChapters > 0) return null;

  const chapters = input.documents.filter(
    (d) => d.kind === "document" && !d.deletedAt,
  );
  if (chapters.length === 0) return null;

  if (input.scope === "document") {
    const active = input.activeDocumentId
      ? chapters.find((d) => d.id === input.activeDocumentId)
      : chapters[0];
    if (active && isExcludedFromAi(active)) {
      return {
        title: "No chapters in AI context",
        help: "This chapter is excluded from AI. Use the eye toggle on the chapter in the left sidebar to include it.",
      };
    }
    return null;
  }

  if (input.scope === "selection") return null;

  if (input.scope === "documents") {
    const selectedIds = input.selectedDocumentIds ?? [];
    if (selectedIds.length === 0) return null;
    const selectedSet = new Set(selectedIds);
    const selectedChapters = chapters.filter((d) => selectedSet.has(d.id));
    if (selectedChapters.length === 0) return null;
    const allExcluded = selectedChapters.every((d) => isExcludedFromAi(d));
    if (allExcluded) {
      return {
        title: "No chapters in AI context",
        help: "Selected chapters are excluded from AI. Use the eye toggles in the left sidebar to include them, or pick included chapters.",
      };
    }
    return null;
  }

  const excluded = chapters.filter((d) => isExcludedFromAi(d));
  const eligible = chapters.filter((d) => !isExcludedFromAi(d));
  if (excluded.length > 0 && eligible.length === 0) {
    return {
      title: "No chapters in AI context",
      help: "All chapters are excluded from AI. Use the eye toggles in the left sidebar to include chapters for Analyze.",
    };
  }

  return null;
}

/**
 * When Analyze has 0 preview words for a non-exclude reason, return recovery
 * copy (SSJ-001). Prefer emptyAiContextBanner when chapters are excluded.
 */
export function emptyProseBanner(input: {
  previewWords: number;
  /** Pass the result of emptyAiContextBanner — exclude case wins. */
  emptyAiBanner: EmptyAiContextBanner | null;
}): EmptyAiContextBanner | null {
  if (input.emptyAiBanner) return null;
  if (input.previewWords > 0) return null;
  return {
    title: "Nothing to analyze",
    help: "Write in the chapter, pick chapters that have prose, or change the Analyze scope.",
  };
}

