/**
 * Orchestrate next-book brainstorm: assemble → AI → ~5 History cards.
 */

import { aiOfflineHint, canUseAi } from "@/ai/canUseAi";
import { bibleApi } from "@/domain/bible/api";
import type { StoryBibleData } from "@/domain/bible/types";
import { assembleNextBookContext } from "@/domain/series/assembleNextBookContext";
import {
  formatSeriesNextBookIdeaContent,
  runSeriesNextBookBrainstorm,
  type SeriesNextBookIdea,
} from "@/domain/series/runSeriesNextBookBrainstorm";
import { useHistoryStore } from "@/stores/historyStore";
import { useProjectStore } from "@/stores/projectStore";
import { useSeriesStore } from "@/stores/seriesStore";
import { toast } from "@/stores/toastStore";

export const SERIES_NEXT_BOOK_TOOL = "series-next-book";

export type StartSeriesNextBookBrainstormResult = {
  ok: boolean;
  ideaCount: number;
  error?: string;
};

export function isSeriesNextBookCard(card: {
  tool: string;
  status: string;
  seriesNextBook?: { seriesId: string; idea: SeriesNextBookIdea };
}): boolean {
  return (
    card.tool === SERIES_NEXT_BOOK_TOOL &&
    card.status === "complete" &&
    Boolean(card.seriesNextBook?.seriesId && card.seriesNextBook?.idea)
  );
}

/** Load Story Bibles for series members (empty data OK; failures → empty). */
export async function loadMemberBibles(
  memberProjectIds: string[],
): Promise<Record<string, StoryBibleData>> {
  const bibleByProjectId: Record<string, StoryBibleData> = {};
  await Promise.all(
    memberProjectIds.map(async (projectId) => {
      try {
        const record = await bibleApi.getStoryBible(projectId);
        bibleByProjectId[projectId] = bibleApi.parse(record);
      } catch {
        // Soft-skip missing/unloadable bible — assembler treats absence as empty.
      }
    }),
  );
  return bibleByProjectId;
}

export async function startSeriesNextBookBrainstorm(
  seriesId: string,
): Promise<StartSeriesNextBookBrainstormResult> {
  if (!canUseAi()) {
    const error = aiOfflineHint();
    toast(error, "error");
    return { ok: false, ideaCount: 0, error };
  }

  const series = useSeriesStore.getState().seriesById[seriesId];
  if (!series) {
    const error = "Series not found.";
    toast(error, "error");
    return { ok: false, ideaCount: 0, error };
  }

  if (series.memberProjectIds.length === 0) {
    const error = "Add a book to this series first.";
    toast(error, "error");
    return { ok: false, ideaCount: 0, error };
  }

  const projects = useProjectStore.getState().projects;
  const projectNameById: Record<string, string> = {};
  for (const p of projects) projectNameById[p.id] = p.name;

  const bibleByProjectId = await loadMemberBibles(series.memberProjectIds);
  const ctx = assembleNextBookContext({
    series,
    projectNameById,
    bibleByProjectId,
  });
  const history = useHistoryStore.getState();
  const controller = new AbortController();
  history.setAbort(controller);

  const activeProjectId = useProjectStore.getState().activeProjectId;
  const batchId = history.addPending({
    projectId: activeProjectId,
    tool: SERIES_NEXT_BOOK_TOOL,
    label: "Brainstorming next books…",
    promptSummary: series.name,
  });

  try {
    const { ideas, error } = await runSeriesNextBookBrainstorm(ctx, {
      signal: controller.signal,
      skipCanUseAi: true,
    });

    if (error || ideas.length === 0) {
      const msg = error ?? "No ideas returned.";
      history.failCard(
        batchId,
        msg,
        controller.signal.aborted ? "cancelled" : "error",
      );
      history.setAbort(null);
      toast(msg, "error");
      return { ok: false, ideaCount: 0, error: msg };
    }

    history.removeCard(batchId);

    // Newest first: add in reverse so idea[0] ends on top after prepends.
    for (let i = ideas.length - 1; i >= 0; i--) {
      const idea = ideas[i]!;
      const id = history.addPending({
        projectId: activeProjectId,
        tool: SERIES_NEXT_BOOK_TOOL,
        label: `Next book · ${idea.title}`,
        promptSummary: series.name,
        seriesNextBook: { seriesId: series.id, idea },
      });
      history.finishCard(id, {
        content: formatSeriesNextBookIdeaContent(idea),
        label: `Next book · ${idea.title}`,
      });
    }
    history.setAbort(null);
    toast(`Proposed ${ideas.length} next-book ideas — see History`, "success");
    return { ok: true, ideaCount: ideas.length };
  } catch (err) {
    const aborted =
      (err instanceof DOMException && err.name === "AbortError") ||
      (err instanceof Error && err.name === "AbortError");
    const msg = aborted
      ? "Cancelled."
      : err instanceof Error
        ? err.message
        : "Next-book brainstorm failed";
    history.failCard(batchId, msg, aborted ? "cancelled" : "error");
    history.setAbort(null);
    toast(msg, "error");
    return { ok: false, ideaCount: 0, error: msg };
  }
}
