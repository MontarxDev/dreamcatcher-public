import { refuseTooBigSelection } from "@/domain/tools/selectionRules";
import { activeChapterWords } from "@/domain/tools/manuscriptContext";
import { countWords, selectionTooLargeMessage } from "@/domain/tools/selectionBudget";
import { runGeneration } from "@/domain/history/runGeneration";
import {
  hasValidSourceRange,
  resolveToolSource,
} from "@/domain/tools/resolveToolSource";
import {
  resolveWindowedSourceRange,
  rewriteMaxTokens,
  SELECTION_WINDOW_DEFAULT,
  selectionSoftWarnMessage,
  selectionTruncatedMessage,
  shouldSlimBible,
  windowedRangeFromEditorWalk,
} from "@/domain/tools/selectionBudget";
import { windowDocRange } from "@/lib/editorRegistry";
import {
  selectionToolContextFromActiveEditor,
  withSelectionPromptPrefix,
} from "@/domain/tools/buildSelectionToolContext";
import { useBibleStore } from "@/stores/bibleStore";
import { useHistoryStore } from "@/stores/historyStore";
import {
  useRewriteSettings,
  type RewritePreset,
} from "@/stores/rewriteSettings";
import { activeStyleBrief, injectStyleBrief } from "@/domain/style/inject";
import { toast } from "@/stores/toastStore";

export type RunRewriteOptions = {
  preset: RewritePreset;
  /** Override captured source; otherwise uses pendingSource or live selection */
  sourceText?: string;
  sourceFrom?: number;
  sourceTo?: number;
};

function lengthInstruction(mode: "same" | "shorter" | "longer"): string {
  if (mode === "shorter") return "Prefer a shorter result than the original.";
  if (mode === "longer") return "Prefer a longer, more developed result.";
  return "Keep roughly the same length as the original.";
}

function buildRewritePrompt(opts: {
  preset: RewritePreset;
  original: string;
  truncated: boolean;
  lengthMode: "same" | "shorter" | "longer";
  keepOriginalStyle: boolean;
  /** True only when a Style sample is actually being sent in the Bible block. */
  styleSampleSent: boolean;
  toneTags: string[];
  variantIndex: number;
  variantCount: number;
}): string {
  const parts: string[] = [];
  parts.push(`Task: ${opts.preset.label}`);
  parts.push(opts.preset.instruction);
  parts.push(lengthInstruction(opts.lengthMode));
  if (opts.keepOriginalStyle) {
    parts.push(
      opts.styleSampleSent
        ? "Keep the original style and voice (match the Story Bible style sample)."
        : "Keep the original style and voice.",
    );
  }
  if (opts.toneTags.length > 0) {
    parts.push(`Tone adjustments: ${opts.toneTags.join(", ")}`);
  }
  if (opts.variantCount > 1) {
    parts.push(
      `This is variant ${opts.variantIndex + 1} of ${opts.variantCount}. Make it meaningfully different from other variants.`,
    );
  }
  parts.push("Output only the rewritten passage. No preamble or explanation.");
  if (opts.truncated) {
    parts.push(
      "(Selection was truncated for length — rewrite the provided excerpt only.)",
    );
  }
  parts.push(`Original:\n"""\n${opts.original}\n"""`);
  return parts.join("\n\n");
}

/**
 * Run Rewrite: N variant cards with before-snippet + selection range.
 * Bible context is formatted once per batch.
 * Long selections are windowed (~1200w); maxTokens clamped; slim Bible on long.
 */
export async function runRewrite(options: RunRewriteOptions): Promise<string[]> {
  const settings = useRewriteSettings.getState();
  const resolved = resolveToolSource({
    override: {
      text: options.sourceText,
      from: options.sourceFrom,
      to: options.sourceTo,
    },
    pending: settings.pendingSource,
    allowCursorExpand: true,
  });
  if (!resolved?.text) {
    throw new Error("Select text to rewrite, or place the cursor in a sentence.");
  }

  const { text: fullText, from, to } = resolved;
  {
    const tooBig = selectionTooLargeMessage(
      countWords(fullText),
      activeChapterWords() || undefined,
      "rewrite",
    );
    if (tooBig) refuseTooBigSelection(tooBig);
  }
  const rangeOk = hasValidSourceRange({ from, to });

  settings.setLastPresetId(options.preset.id);
  settings.setPendingSource(
    rangeOk && from != null && to != null
      ? { text: fullText, from, to }
      : { text: fullText },
  );

  // Replace/Preview target the window only (Partial) — never the full
  // selection tail. Prefer walking the live PM doc for an exact window range;
  // fall back to the string-prefix estimate when there is no active editor.
  const editorWalk =
    rangeOk && from != null && to != null
      ? windowDocRange(from, to, SELECTION_WINDOW_DEFAULT)
      : null;
  const { windowed, beforeSnippet, sourceFrom, sourceTo } = editorWalk
    ? windowedRangeFromEditorWalk(editorWalk)
    : resolveWindowedSourceRange({ text: fullText, from, to });
  if (windowed.truncated) {
    toast(
      selectionTruncatedMessage(windowed.originalWords, windowed.windowWords),
      "info",
      { ttlMs: 7000 },
    );
  } else if (windowed.softWarn) {
    toast(
      selectionSoftWarnMessage(windowed.originalWords, windowed.windowWords),
      "info",
      { ttlMs: 5000 },
    );
  }

  const cardCount = settings.cardCount;
  const bibleStore = useBibleStore.getState();
  const slim = shouldSlimBible(windowed.originalWords);
  const toolCtx = selectionToolContextFromActiveEditor({
    selectionText: windowed.text,
    from,
    to,
    formatBible: (contextText) =>
      bibleStore.formatForPromptDetailed(undefined, {
        mode: slim ? "slim" : "full",
        maxWords: slim ? 900 : 1500,
        contextText,
      }),
  });
  const bibleFormatted = toolCtx.bibleFormatted;
  const bibleContext = bibleFormatted.block;
  const lookedAtChiclets = toolCtx.lookedAtChiclets;

  const maxTokens = rewriteMaxTokens(windowed.windowWords, settings.lengthMode);

  const controller = new AbortController();
  useHistoryStore.getState().setAbort(controller);

  const ids: string[] = [];
  let failCount = 0;
  try {
    for (let i = 0; i < cardCount; i++) {
      if (controller.signal.aborted) break;
      const userPrompt = injectStyleBrief(
        withSelectionPromptPrefix(
          toolCtx.promptPrefix,
          buildRewritePrompt({
            preset: options.preset,
            original: windowed.text,
            truncated: windowed.truncated,
            lengthMode: settings.lengthMode,
            keepOriginalStyle: settings.keepOriginalStyle,
            styleSampleSent: bibleFormatted.chiclets.some((c) => c.id === "style"),
            toneTags: settings.toneTags,
            variantIndex: i,
            variantCount: cardCount,
          }),
        ),
        activeStyleBrief("rewrite"),
      );

      try {
        const id = await runGeneration({
          tool: "rewrite",
          label: `Rewrite • ${options.preset.label}`,
          userPrompt,
          useBible: true,
          bibleContext,
          lookedAtChiclets,
          temperature: 0.75,
          maxTokens,
          signal: controller.signal,
          manageAbort: false,
          // Window range (not the full selection) so Replace/Preview never
          // touch un-rewritten tail text on a truncated (Partial) card.
          beforeSnippet,
          sourceFrom,
          sourceTo,
          sourceTruncated: windowed.truncated,
          system:
            "You are a fiction rewriting assistant. Return only the rewritten prose. Preserve character voice, continuity, and Story Bible facts while applying the rewrite task.",
        });
        ids.push(id);
      } catch (err) {
        const aborted =
          (err instanceof DOMException && err.name === "AbortError") ||
          (err instanceof Error && err.name === "AbortError");
        if (aborted) break;
        failCount += 1;
      }
    }
  } finally {
    useHistoryStore.getState().setAbort(null);
  }
  if (failCount > 0) {
    toast(
      `${failCount} of ${cardCount} cards failed — check History`,
      "error",
    );
  }
  return ids;
}
