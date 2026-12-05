/**
 * Approach A: summarize a linked manuscript chapter into one Plot outline row’s
 * summary via History (never silent overwrite of non-empty summary).
 */
import { callAI } from "@/ai/router";
import { htmlToPlain } from "@/domain/analyze/htmlToPlain";
import { isExcludedFromAi } from "@/domain/projects/excludeFromAi";
import { useBibleStore } from "@/stores/bibleStore";
import { useHistoryStore } from "@/stores/historyStore";
import { useProjectStore } from "@/stores/projectStore";

/** Extra confirm when Accept would replace a non-empty outline summary. */
export function outlineSummaryOverwriteNeedsConfirm(
  existingSummary: string,
): boolean {
  return existingSummary.trim().length > 0;
}

/**
 * Write only `summary` on the matching outline chapter. Returns false if
 * blank text or chapter missing.
 */
export function applyOutlineChapterSummary(
  outlineChapterId: string,
  text: string,
): boolean {
  const summary = text.trim();
  if (!summary) return false;
  const store = useBibleStore.getState();
  const data = structuredClone(store.data);
  const chapters = data.plot.outlineChapters ?? [];
  const idx = chapters.findIndex((c) => c.id === outlineChapterId);
  if (idx < 0) return false;
  const row = chapters[idx]!;
  chapters[idx] = { ...row, summary };
  data.plot = { ...data.plot, outlineChapters: chapters };
  store.setData(data);
  return true;
}

export type LinkedChapterPlain = {
  plain: string;
  chapterTitle: string;
  documentTitle: string;
  documentId: string;
};

/** Max chapter body chars sent to the cheap summarizer. */
export const OUTLINE_SUMMARY_BODY_CHARS = 4000;

/**
 * Resolve linked document plain text for summarization.
 * Throws on missing link/doc, empty body, or excludeFromAi.
 */
export function resolveLinkedChapterPlain(
  outlineChapterId: string,
): LinkedChapterPlain {
  const bible = useBibleStore.getState().data;
  const chapter = (bible.plot.outlineChapters ?? []).find(
    (c) => c.id === outlineChapterId,
  );
  if (!chapter) throw new Error("Outline chapter not found");
  const documentId = chapter.documentId?.trim();
  if (!documentId) {
    throw new Error("Link a manuscript document before updating the summary.");
  }

  const doc = useProjectStore
    .getState()
    .documents.find((d) => d.id === documentId);
  if (!doc || doc.deletedAt) {
    throw new Error("Linked document not found");
  }
  if (isExcludedFromAi(doc)) {
    throw new Error(
      "Linked document is marked Exclude from AI — clear that flag or pick another chapter.",
    );
  }

  const plain = htmlToPlain(doc.body || "").trim();
  if (!plain) {
    throw new Error("Linked chapter body is empty — write some prose first.");
  }

  return {
    plain: plain.slice(0, OUTLINE_SUMMARY_BODY_CHARS),
    chapterTitle: chapter.title || "Untitled chapter",
    documentTitle: doc.title || "Untitled",
    documentId,
  };
}

/**
 * Cheap summarize linked chapter → History bible-suggest card.
 * Does not mutate Story Bible until Accept (and overwrite confirm when needed).
 */
export async function updateOutlineSummaryFromChapter(
  outlineChapterId: string,
  signal?: AbortSignal,
): Promise<string> {
  const resolved = resolveLinkedChapterPlain(outlineChapterId);
  const projectId = useProjectStore.getState().activeProjectId;
  const history = useHistoryStore.getState();
  const controller = signal ? null : new AbortController();
  const sig = signal ?? controller?.signal;
  if (controller) history.setAbort(controller);

  const cardId = history.addPending({
    projectId,
    tool: "bible-suggest",
    label: `Outline summary · ${resolved.chapterTitle.slice(0, 36)}`,
    promptSummary: `Summarize linked chapter → outline · ${resolved.chapterTitle}`,
    bibleSuggestTarget: {
      kind: "outlineChapterSummary",
      outlineChapterId,
    },
  });

  try {
    const result = await callAI({
      tool: "bible-suggest",
      system:
        "You write tight fiction chapter synopses for a Story Bible outline. " +
        "Output 3–6 plain sentences covering what happens (beats, stakes, turn). " +
        "No titles, no markdown, no bullet lists, no spoilers beyond the given text.",
      prompt: [
        `Outline chapter title: ${resolved.chapterTitle}`,
        `Document title: ${resolved.documentTitle}`,
        "Chapter text:",
        resolved.plain,
        "",
        "Write the outline summary now (3–6 sentences).",
      ].join("\n"),
      options: { temperature: 0.3, maxTokens: 320, signal: sig },
    });
    if (result.kind !== "text" || !result.text.trim()) {
      throw new Error("No summary returned");
    }
    const text = result.text.trim();
    history.finishCard(cardId, {
      content: text,
      label: `Outline summary · ready`,
      clearAbort: true,
    });
    return text;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Outline summary failed";
    history.failCard(
      cardId,
      msg,
      err instanceof Error && err.name === "AbortError" ? "cancelled" : "error",
    );
    if (controller) history.setAbort(null);
    throw err;
  }
}
