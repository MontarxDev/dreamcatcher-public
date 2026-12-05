import { runGeneration } from "@/domain/history/runGeneration";
import { buildRefineImagePrompt } from "@/domain/images/types";
import { resolveToolSource } from "@/domain/tools/resolveToolSource";
import {
  recentProseForStoryTools,
  requireStoryToolSource,
} from "@/domain/tools/runStoryTools";
import { getRecentEditorText } from "@/lib/editorRegistry";
import { useBibleStore } from "@/stores/bibleStore";
import { useProjectStore } from "@/stores/projectStore";
import { useSparkSettings } from "@/stores/sparkSettings";
import type { VisualizeKind } from "@/ai/types";

const LABELS: Record<VisualizeKind, string> = {
  scene: "Visualize · Scene",
  portrait: "Visualize · Portrait",
  cover: "Visualize · Cover",
};

/** Slim bible budget for image prompts (word-capped, not blind char slice). */
const VISUALIZE_BIBLE_MAX_WORDS = 220;

/**
 * Generate an image from selection (or recent prose) via Grok Imagine.
 * Honors excludeFromAi for recent lookback; mention-gates bible via contextText.
 */
export async function runVisualize(kind: VisualizeKind): Promise<string> {
  const source = resolveToolSource({
    pending: useSparkSettings.getState().pendingSource,
    allowCursorExpand: true,
  });
  const activeDoc = useProjectStore.getState().activeDocument();
  const recent = recentProseForStoryTools(
    getRecentEditorText(200),
    activeDoc?.excludeFromAi,
  );
  const text = requireStoryToolSource(source?.text, recent);
  // Prefer explicit selection text for mention-gate context; fall back to resolved text.
  const contextText = source?.text?.trim() || text;

  const bible = useBibleStore.getState();
  const bibleFormatted = bible.enabled
    ? bible.formatForPromptDetailed(undefined, {
        mode: "slim",
        maxWords: VISUALIZE_BIBLE_MAX_WORDS,
        contextText,
      })
    : { block: "", chiclets: [] };
  // formatForPrompt already wraps with "Context from Story Bible:" — do not nest.
  const bibleHint = bibleFormatted.block;

  const userPrompt = [
    `Create a ${kind === "portrait" ? "character portrait" : kind === "cover" ? "book cover" : "scene"} image.`,
    bibleHint ? `Story context:\n${bibleHint}` : "",
    `Source text:\n"""\n${text}\n"""`,
  ]
    .filter(Boolean)
    .join("\n\n");

  return runGeneration({
    tool: "visualize",
    label: LABELS[kind],
    userPrompt,
    // Bible already embedded as story context; avoid second prepend.
    useBible: false,
    lookedAtChiclets: bibleFormatted.chiclets,
    expectImage: true,
    visualizeKind: kind,
    beforeSnippet: text.slice(0, 280),
    sourceFrom: source?.from,
    sourceTo: source?.to,
  });
}

/** Refine a previous Visualize result with user feedback. */
export async function runVisualizeRefine(input: {
  previousPrompt: string;
  feedback: string;
  visualizeKind?: VisualizeKind;
}): Promise<string> {
  const kind = input.visualizeKind ?? "scene";
  const userPrompt = buildRefineImagePrompt(
    input.previousPrompt,
    input.feedback,
  );
  return runGeneration({
    tool: "visualize",
    label: `${LABELS[kind]} · Refine`,
    userPrompt,
    useBible: false,
    expectImage: true,
    visualizeKind: kind,
  });
}
