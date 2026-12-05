import { refuseTooBigSelection } from "@/domain/tools/selectionRules";
import { activeChapterWords } from "@/domain/tools/manuscriptContext";
import { countWords, selectionTooLargeMessage } from "@/domain/tools/selectionBudget";
import {
  selectionToolContextFromActiveEditor,
  withSelectionPromptPrefix,
} from "@/domain/tools/buildSelectionToolContext";
import {
  getEditorTextBeforeCursor,
  windowDocRange,
} from "@/lib/editorRegistry";
import { runGeneration } from "@/domain/history/runGeneration";
import { withOneRhythmRetry } from "@/domain/style/rhythmRetry";
import { proseModeInstruction } from "@/domain/prompt/proseModeHints";
import {
  assemblePriorBookContinuity,
  PRIOR_BOOK_CONTINUITY_MAX_WORDS,
} from "@/domain/series/assemblePriorBookContinuity";
import {
  assembleChapterContinuity,
  CHAPTER_CONTINUITY_MAX_DOCS,
  CHAPTER_CONTINUITY_MAX_WORDS,
} from "@/domain/tools/assembleChapterContinuity";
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
import {
  buildToneContinuePrompt,
  buildToneRestylePrompt,
  TONE_SHIFT_LABELS,
} from "@/domain/tools/toneShiftPrompt";
import {
  WRITE_LOOKBACK_WORDS,
  countLookbackWords,
  shouldSlimBibleForWrite,
  writeMaxTokens,
  writeTemperature,
} from "@/domain/tools/writeSettingsLogic";
import { useBibleStore } from "@/stores/bibleStore";
import { useHistoryStore } from "@/stores/historyStore";
import { useProjectStore } from "@/stores/projectStore";
import { useSeriesStore } from "@/stores/seriesStore";
import {
  useWriteSettings,
  type WriteMode,
} from "@/stores/writeSettings";
import { activeStyleBrief, injectStyleBrief } from "@/domain/style/inject";
import { toast } from "@/stores/toastStore";

/**
 * System craft + continuity instructions for Write (Auto / Guided / Continue in tone).
 * History-only path — never silent manuscript apply. Complements prose-mode craft
 * lines in the user prompt and Story Bible / chapter continuity when enabled.
 */
export const WRITE_SYSTEM_PROMPT =
  "You are a fiction writing assistant. Write vivid prose only. Do not explain your choices. " +
  "Continue seamlessly from the recent prose; keep names, relationships, and world rules consistent. " +
  "Honor prior Chapter Continuity and series (prior-book) facts when provided. " +
  "Match the requested prose craft profile and established style.";

export type RunWriteOptions = {
  mode: WriteMode;
  /** Guided instruction override */
  instruction?: string;
  /** Tone tags for toneShift (continue-in-tone) */
  tones?: string[];
  /** Exclude chiclet ids (from a prior card when continuing) */
  excludeIds?: string[];
  /**
   * One-shot card count for this run only (e.g. empty-doc "3 Openings" chip).
   * Does not persist write settings.cardCount.
   */
  cardCount?: number;
};

/**
 * When generating multiple Write cards, shrink chapter + prior-book continuity
 * so we do not resend a full ~20k block N times.
 */
export function multiCardContinuityBudget(cardCount: number): {
  maxWords: number;
  maxDocs: number;
  priorBookMaxWords: number;
} {
  if (cardCount <= 1) {
    return {
      maxWords: CHAPTER_CONTINUITY_MAX_WORDS,
      maxDocs: CHAPTER_CONTINUITY_MAX_DOCS,
      priorBookMaxWords: PRIOR_BOOK_CONTINUITY_MAX_WORDS,
    };
  }
  return {
    maxWords: Math.floor(CHAPTER_CONTINUITY_MAX_WORDS / 2),
    maxDocs: Math.max(8, Math.floor(CHAPTER_CONTINUITY_MAX_DOCS / 2)),
    priorBookMaxWords: Math.floor(PRIOR_BOOK_CONTINUITY_MAX_WORDS / 2),
  };
}

export type RunToneRestyleOptions = {
  /** Tone tags; falls back to write settings */
  tones?: string[];
  /** Override captured source; otherwise uses pendingToneSource or live selection */
  sourceText?: string;
  sourceFrom?: number;
  sourceTo?: number;
};

export type BuildWriteUserPromptOpts = {
  mode: WriteMode;
  recentText: string;
  instruction?: string;
  tones: string[];
  targetWords: number;
  creativity: number;
  proseMode: string;
  keyDetails?: string;
  continuityBlock?: string;
  priorBookBlock?: string;
  variantIndex: number;
  variantCount: number;
};

/**
 * Pure prompt builder for Write Auto / Guided / Tone Shift · Continue.
 * History-only output path — never mutates the manuscript.
 */
export function buildWriteUserPrompt(opts: BuildWriteUserPromptOpts): string {
  if (opts.mode === "toneShift") {
    return buildToneContinuePrompt({
      recentText: opts.recentText,
      tones: opts.tones,
      targetWords: opts.targetWords,
      creativity: opts.creativity,
      proseModeInstruction: proseModeInstruction(opts.proseMode),
      keyDetails: opts.keyDetails,
      continuityBlock: [opts.priorBookBlock, opts.continuityBlock]
        .filter((b) => b?.trim())
        .join("\n\n") || undefined,
      variantIndex: opts.variantIndex,
      variantCount: opts.variantCount,
    });
  }

  const parts: string[] = [];
  parts.push(proseModeInstruction(opts.proseMode));
  parts.push(`Creativity: ${opts.creativity.toFixed(2)} (0=least, 1=most)`);
  parts.push(`Target length: about ${opts.targetWords} words`);
  // Continuity is in the system string; avoid repeating long instructions here.
  if (opts.keyDetails) {
    parts.push(`Key details: ${opts.keyDetails}`);
  }
  if (opts.variantCount > 1) {
    parts.push(
      `This is variant ${opts.variantIndex + 1} of ${opts.variantCount}. Make it meaningfully different from other variants.`,
    );
  }

  if (opts.mode === "auto") {
    parts.push(
      "Mode: Auto — continue the story naturally from the recent prose in the established voice. Output only the continuation, no preamble.",
    );
  } else {
    parts.push(
      `Mode: Guided — follow these instructions exactly for what happens next:\n${opts.instruction || "Continue interestingly."}`,
    );
    parts.push("Output only the new prose, no preamble.");
  }

  if (opts.priorBookBlock?.trim()) {
    parts.push(opts.priorBookBlock.trim());
  }
  if (opts.continuityBlock?.trim()) {
    parts.push(opts.continuityBlock.trim());
  }

  if (opts.recentText.trim()) {
    parts.push(`Recent prose (continue from the end):\n"""\n${opts.recentText}\n"""`);
  } else {
    parts.push(
      "The document is empty — write a strong opening passage for a novel scene.",
    );
  }

  return parts.join("\n\n");
}

const MODE_LABEL: Record<WriteMode, string> = {
  auto: "Write • Auto",
  guided: "Write • Guided",
  toneShift: TONE_SHIFT_LABELS.continue,
};

function resolveTones(override?: string[]): string[] {
  const settings = useWriteSettings.getState();
  return [
    ...(override ?? settings.selectedTones),
    ...(settings.customTone.trim() ? [settings.customTone.trim()] : []),
  ];
}

/**
 * Run Write tool: 1–N History cards using the coherence stack:
 * - Prose Mode craft instructions (user prompt)
 * - Story Bible when Use Story Bible is on (slim when lookback ≥400 words)
 * - Recent manuscript lookback ~1500–2000 words before cursor (target 1800)
 * - Chapter Continuity (~20k / 25 linked outline docs, Q6)
 * - Prior-book series continuity when enabled
 * Bible block is built once per batch (not N times).
 *
 * Output is History-only — never silent manuscript apply.
 * Tone Shift (mode toneShift) is **Continue in tone** only — new prose from cursor.
 * Selection restyle uses {@link runToneRestyle}.
 */
export async function runWrite(options: RunWriteOptions): Promise<string[]> {
  const settings = useWriteSettings.getState();
  // One-shot override (empty chips) wins over persisted settings for this run only.
  const cardCount = Math.min(
    5,
    Math.max(1, options.cardCount ?? settings.cardCount),
  );
  const targetWords = settings.targetWordCount();
  // Coherence lookback: last ~1500–2000 words *before cursor* (target 1800).
  // Mid-chapter caret continues from local context; end-of-doc caret ≡ doc-tail path.
  // Exclude-from-AI docs never look back.
  const activeDoc = useProjectStore.getState().activeDocument();
  const recentText = activeDoc?.excludeFromAi
    ? ""
    : getEditorTextBeforeCursor(WRITE_LOOKBACK_WORDS);
  const tones = resolveTones(options.tones);
  const instruction =
    options.instruction ?? settings.guidedInstruction;

  const keyDetails =
    settings.keyDetailsEnabled && settings.keyDetails.trim()
      ? settings.keyDetails.trim()
      : undefined;

  const lookbackWords = countLookbackWords(recentText);
  // When lookback already carries voice, skip style/synopsis/braindump tokens.
  const slimBible = shouldSlimBibleForWrite(lookbackWords);

  const bibleStore = useBibleStore.getState();
  const useBible = settings.useStoryBible && bibleStore.enabled;
  const bibleFormatted = useBible
    ? bibleStore.formatForPromptDetailed(options.excludeIds, {
        mode: slimBible ? "slim" : "full",
        contextText: recentText,
      })
    : { block: "", chiclets: [] };
  const bibleContext = bibleFormatted.block;
  const lookedAtChiclets = bibleFormatted.chiclets;

  // Multi-card batches tighten continuity so we don't resend ~20k × N.
  const continuityBudget = multiCardContinuityBudget(cardCount);

  // Chapter Continuity: prior linked outline docs (and summary fallbacks).
  const project = useProjectStore.getState();
  const continuity = assembleChapterContinuity({
    activeDocId: project.activeDocumentId,
    outlineChapters: bibleStore.data.plot.outlineChapters ?? [],
    documents: project.documents,
    excludeIds: options.excludeIds,
    maxWords: continuityBudget.maxWords,
    maxDocs: continuityBudget.maxDocs,
  });

  // Q10 cross-book: prior member synopses + series timeline (budgeted).
  const series = project.activeProjectId
    ? useSeriesStore.getState().getSeriesForProject(project.activeProjectId)
    : null;
  const projectNames: Record<string, string> = {};
  for (const p of project.projects) {
    projectNames[p.id] = p.name;
  }
  const priorBooks = series
    ? assemblePriorBookContinuity({
        memberProjectIds: series.memberProjectIds,
        currentProjectId: project.activeProjectId!,
        bookSynopses: series.bookSynopses,
        timeline: series.timeline,
        projectNames,
        enabled: series.injectPriorBooks,
        excludeIds: options.excludeIds,
        maxWords: continuityBudget.priorBookMaxWords,
      })
    : {
        block: "",
        chiclets: [] as ReturnType<
          typeof assemblePriorBookContinuity
        >["chiclets"],
      };

  const controller = new AbortController();
  useHistoryStore.getState().setAbort(controller);

  const ids: string[] = [];
  let failCount = 0;
  try {
    for (let i = 0; i < cardCount; i++) {
      if (controller.signal.aborted) break;
      const styleBrief = activeStyleBrief("write");
      const userPrompt = injectStyleBrief(
        buildWriteUserPrompt({
          mode: options.mode,
          recentText,
          instruction,
          tones,
          targetWords,
          creativity: settings.creativity,
          proseMode: settings.proseMode,
          keyDetails,
          priorBookBlock: priorBooks.block,
          continuityBlock: continuity.block,
          variantIndex: i,
          variantCount: cardCount,
        }),
        styleBrief,
      );
      const sampleText = (bibleStore.data.styleProfile?.samples ?? [])
        .map((sample) => sample.text.trim())
        .filter(Boolean)
        .join("\n\n");

      try {
        const id = await withOneRhythmRetry({
          enabled: styleBrief.trim().length > 0 && sampleText.length > 0,
          sampleText,
          userPrompt,
          write: (prompt, intoCardId) =>
            runGeneration({
              tool: "write",
              label: MODE_LABEL[options.mode],
              userPrompt: prompt,
              useBible,
              bibleContext,
              lookedAtChiclets,
              excludeIds: options.excludeIds,
              extraChiclets: [...priorBooks.chiclets, ...continuity.chiclets],
              temperature: writeTemperature(settings.creativity),
              maxTokens: writeMaxTokens(targetWords),
              signal: controller.signal,
              manageAbort: false,
              system: WRITE_SYSTEM_PROMPT,
              intoCardId,
            }),
        });
        ids.push(id);
      } catch (err) {
        const aborted =
          (err instanceof DOMException && err.name === "AbortError") ||
          (err instanceof Error && err.name === "AbortError");
        if (aborted) break;
        // continue remaining cards on non-abort errors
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

/**
 * Tone Shift · Restyle selection (Q4 mode 2).
 * Requires a real selection (or frozen pendingToneSource). History cards use
 * tool `toneRestyle` with source range → Replace (never auto-mutates manuscript).
 */
export async function runToneRestyle(
  options: RunToneRestyleOptions = {},
): Promise<string[]> {
  const settings = useWriteSettings.getState();
  const resolved = resolveToolSource({
    override: {
      text: options.sourceText,
      from: options.sourceFrom,
      to: options.sourceTo,
    },
    pending: settings.pendingToneSource,
    allowCursorExpand: false,
  });
  if (!resolved?.text?.trim()) {
    throw new Error(
      "Select text to restyle in a new tone. (Restyle needs a highlight — use Continue in tone for write-from-cursor.)",
    );
  }

  const { text: fullText, from, to } = resolved;
  const rangeOk = hasValidSourceRange({ from, to });
  {
    const tooBig = selectionTooLargeMessage(
      countWords(fullText),
      activeChapterWords() || undefined,
      "restyle",
    );
    if (tooBig) refuseTooBigSelection(tooBig);
  }

  // Freeze so Replace still works after selection dismisses.
  settings.setPendingToneSource(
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

  const tones = resolveTones(options.tones);
  const cardCount = settings.cardCount;
  const bibleStore = useBibleStore.getState();
  const useBible = settings.useStoryBible && bibleStore.enabled;
  const slim = shouldSlimBible(windowed.originalWords);
  // Same selection context as Rewrite (lookback + chapter + guard), M5.
  const toolCtx = selectionToolContextFromActiveEditor({
    selectionText: windowed.text,
    from,
    to,
    bibleOn: settings.useStoryBible,
    formatBible: (contextText) =>
      bibleStore.formatForPromptDetailed(undefined, {
        mode: slim ? "slim" : "full",
        maxWords: slim ? 900 : 1500,
        contextText,
      }),
  });
  const bibleContext = toolCtx.bibleFormatted.block;
  const lookedAtChiclets = toolCtx.lookedAtChiclets;

  const maxTokens = rewriteMaxTokens(windowed.windowWords, "same");

  const controller = new AbortController();
  useHistoryStore.getState().setAbort(controller);

  const ids: string[] = [];
  let failCount = 0;
  try {
    for (let i = 0; i < cardCount; i++) {
      if (controller.signal.aborted) break;
      const userPrompt = withSelectionPromptPrefix(
        toolCtx.promptPrefix,
        buildToneRestylePrompt({
          original: windowed.text,
          truncated: windowed.truncated,
          tones,
          variantIndex: i,
          variantCount: cardCount,
        }),
      );

      try {
        const id = await runGeneration({
          tool: "toneRestyle",
          label: TONE_SHIFT_LABELS.restyle,
          userPrompt,
          useBible,
          bibleContext,
          lookedAtChiclets,
          temperature: writeTemperature(settings.creativity),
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
            "You are a fiction rewriting assistant. Return only the restyled prose. Preserve plot facts and continuity while applying the requested tone.",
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
