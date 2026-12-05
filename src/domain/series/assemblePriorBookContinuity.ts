/**
 * Cross-book continuity (Q10): budgeted prior-book synopsis + series timeline
 * injection for Write. Pure — no store I/O.
 */

import type { BibleChiclet } from "@/domain/bible/types";
import {
  formatSeriesTimelineForPrompt,
} from "@/domain/series/mergeSeriesCodex";
import type { SeriesTimelineEntry } from "@/domain/series/types";

/** Soft budget for prior-book block (~token-efficient vs full chapter continuity). */
export const PRIOR_BOOK_CONTINUITY_MAX_WORDS = 1_200;
export const PRIOR_BOOK_CHICLET_PREFIX = "pb:";

export type AssemblePriorBookContinuityInput = {
  /** Ordered member project ids (series reading order). */
  memberProjectIds: string[];
  currentProjectId: string;
  bookSynopses: Record<string, string>;
  timeline?: SeriesTimelineEntry[];
  projectNames?: Record<string, string>;
  maxWords?: number;
  /** When false, returns empty (series injectPriorBooks off). */
  enabled?: boolean;
  /** Chiclet exclude ids (Keep & continue). */
  excludeIds?: string[];
};

export type PriorBookSource = {
  id: string;
  projectId: string;
  title: string;
  wordCount: number;
  text: string;
  kind: "synopsis" | "timeline";
};

export type AssemblePriorBookContinuityResult = {
  block: string;
  sources: PriorBookSource[];
  totalWords: number;
  truncated: boolean;
  chiclets: BibleChiclet[];
};

function clipWords(s: string, maxWords: number): {
  text: string;
  wordCount: number;
  truncated: boolean;
} {
  const t = s.replace(/\s+/g, " ").trim();
  if (!t) return { text: "", wordCount: 0, truncated: false };
  const words = t.split(" ").filter(Boolean);
  if (words.length <= maxWords) {
    return { text: words.join(" "), wordCount: words.length, truncated: false };
  }
  return {
    text: words.slice(0, maxWords).join(" ") + "…",
    wordCount: maxWords,
    truncated: true,
  };
}

function countWords(s: string): number {
  return s.trim() ? s.trim().split(/\s+/).filter(Boolean).length : 0;
}

function bookLabel(
  projectId: string,
  names?: Record<string, string>,
): string {
  return names?.[projectId]?.trim() || "Prior book";
}

/**
 * Assemble prior-book continuity for the current member project.
 * Uses only members **before** current in reading order.
 */
export function assemblePriorBookContinuity(
  input: AssemblePriorBookContinuityInput,
): AssemblePriorBookContinuityResult {
  const empty: AssemblePriorBookContinuityResult = {
    block: "",
    sources: [],
    totalWords: 0,
    truncated: false,
    chiclets: [],
  };

  if (input.enabled === false) return empty;
  if (!input.currentProjectId) return empty;

  const maxWords = input.maxWords ?? PRIOR_BOOK_CONTINUITY_MAX_WORDS;
  if (maxWords <= 0) return empty;

  const exclude = new Set(input.excludeIds ?? []);
  const idx = input.memberProjectIds.indexOf(input.currentProjectId);
  // Not in series → no prior. First book → no prior.
  if (idx <= 0) return empty;

  const priorIds = input.memberProjectIds.slice(0, idx);
  const priorSet = new Set(priorIds);

  let remaining = maxWords;
  let truncated = false;
  const sources: PriorBookSource[] = [];
  const chiclets: BibleChiclet[] = [];
  const bodyParts: string[] = [];

  // Prefer most recent prior books when budget is tight (newest first fill).
  for (let i = priorIds.length - 1; i >= 0 && remaining > 0; i--) {
    const projectId = priorIds[i]!;
    const chicletId = `${PRIOR_BOOK_CHICLET_PREFIX}book:${projectId}`;
    if (exclude.has(chicletId)) continue;

    const synopsis = (input.bookSynopses[projectId] ?? "").trim();
    if (!synopsis) continue;

    const clipped = clipWords(synopsis, remaining);
    if (clipped.wordCount === 0) continue;
    if (clipped.truncated) truncated = true;

    const title = bookLabel(projectId, input.projectNames);
    sources.unshift({
      id: chicletId,
      projectId,
      title,
      wordCount: clipped.wordCount,
      text: clipped.text,
      kind: "synopsis",
    });
    chiclets.unshift({
      id: chicletId,
      label: `Book: ${title}`,
      kind: "series",
    });
    bodyParts.unshift(`### ${title}\n${clipped.text}`);
    remaining -= clipped.wordCount;
  }

  // Series timeline (entries for prior books or untagged).
  const timelineId = `${PRIOR_BOOK_CHICLET_PREFIX}timeline`;
  if (remaining > 0 && !exclude.has(timelineId) && (input.timeline?.length ?? 0) > 0) {
    const sorted = [...(input.timeline ?? [])].sort(
      (a, b) => a.sortOrder - b.sortOrder,
    );
    const timelineText = formatSeriesTimelineForPrompt(sorted, {
      maxEntries: 25,
      projectNames: input.projectNames,
      priorProjectIds: priorSet,
    });
    if (timelineText.trim()) {
      const clipped = clipWords(timelineText, Math.min(remaining, 300));
      if (clipped.wordCount > 0) {
        if (clipped.truncated) truncated = true;
        sources.push({
          id: timelineId,
          projectId: "",
          title: "Series timeline",
          wordCount: clipped.wordCount,
          text: clipped.text,
          kind: "timeline",
        });
        chiclets.push({
          id: timelineId,
          label: "Series timeline",
          kind: "series",
        });
        bodyParts.push(`### Series timeline\n${clipped.text}`);
        remaining -= clipped.wordCount;
      }
    }
  }

  if (bodyParts.length === 0) return empty;

  const totalWords = sources.reduce((n, s) => n + s.wordCount, 0);
  // Sanity: recompute if sources empty edge
  void countWords;

  const block = [
    "Prior books in this series (established facts — do not contradict):",
    bodyParts.join("\n\n"),
  ].join("\n\n");

  return {
    block,
    sources,
    totalWords,
    truncated,
    chiclets,
  };
}
