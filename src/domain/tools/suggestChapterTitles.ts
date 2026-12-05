import { callAI } from "@/ai/router";
import { htmlToPlain } from "@/domain/analyze/htmlToPlain";
import { formatStyleLine } from "@/domain/prompt/formatBibleForPrompt";
import { useBibleStore } from "@/stores/bibleStore";
import { useHistoryStore } from "@/stores/historyStore";
import { useProjectStore } from "@/stores/projectStore";

/** Word cap for the style clip sent with title suggestions. */
export const TITLE_STYLE_WORDS = 60;

/**
 * AC-3: three chapter title options from document body. Never renames until pick.
 */
export async function suggestChapterTitles(
  documentId: string,
  signal?: AbortSignal,
): Promise<string[]> {
  const project = useProjectStore.getState();
  const doc = project.documents.find((d) => d.id === documentId);
  if (!doc) throw new Error("Chapter not found");

  const plain = htmlToPlain(doc.body || "").slice(0, 2500);
  // Titles should sound like the book: tiny style clip, only when the Story
  // Bible is on for this project and a style is written.
  const bible = useBibleStore.getState();
  const styleLine = bible.enabled
    ? formatStyleLine(bible.data, TITLE_STYLE_WORDS)
    : "";
  const history = useHistoryStore.getState();
  const controller = signal ? null : new AbortController();
  const sig = signal ?? controller?.signal;
  if (controller) history.setAbort(controller);

  const cardId = history.addPending({
    projectId: project.activeProjectId,
    tool: "chapter-titles",
    label: "Chapter titles · suggesting…",
    promptSummary: doc.title || "Untitled",
  });

  try {
    const result = await callAI({
      tool: "write",
      system:
        "You suggest chapter titles for fiction. Output exactly 3 titles, one per line, no numbering, no quotes, no commentary." +
        (styleLine ? `\n${styleLine}\nMake the titles match that voice.` : ""),
      prompt: `Current title: ${doc.title || "(untitled)"}\n\nChapter text:\n${plain || "(empty)"}\n\nSuggest 3 strong alternative titles:`,
      options: { temperature: 0.7, maxTokens: 120, signal: sig },
    });
    if (result.kind !== "text") throw new Error("No titles returned");
    const titles = result.text
      .split(/\r?\n/)
      .map((l) => l.replace(/^\d+[\).\]]\s*/, "").replace(/^["']|["']$/g, "").trim())
      .filter((l) => l.length > 0 && l.length < 80)
      .slice(0, 3);
    if (titles.length === 0) throw new Error("Could not parse titles");
    history.finishCard(cardId, {
      content: titles.map((t, i) => `${i + 1}. ${t}`).join("\n"),
      label: "Chapter titles · pick one",
      clearAbort: true,
    });
    return titles;
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Title suggest failed";
    history.failCard(
      cardId,
      msg,
      err instanceof Error && err.name === "AbortError" ? "cancelled" : "error",
    );
    if (controller) history.setAbort(null);
    throw err;
  }
}
