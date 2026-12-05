import { refuseTooBigSelection } from "@/domain/tools/selectionRules";
import { activeChapterWords } from "@/domain/tools/manuscriptContext";
import { countWords, selectionTooLargeMessage } from "@/domain/tools/selectionBudget";
import type { BibleChiclet, StoryBibleData } from "@/domain/bible/types";
import {
  formatStyleLine,
  type FormatBibleResult,
} from "@/domain/prompt/formatBibleForPrompt";
import { isEntityMentioned } from "@/domain/prompt/mentionMatch";
import { runGeneration } from "@/domain/history/runGeneration";
import {
  hasValidSourceRange,
  resolveToolSource,
} from "@/domain/tools/resolveToolSource";
import {
  expandMaxTokens,
  resolveWindowedSourceRange,
  SELECTION_WINDOW_DEFAULT,
  selectionSoftWarnMessage,
  sparkBibleFormat,
  sparkSystemPrompt,
  windowedRangeFromEditorWalk,
  windowSelection,
  type SparkToolKind,
} from "@/domain/tools/selectionBudget";
import { windowDocRange } from "@/lib/editorRegistry";
import {
  selectionToolContextFromActiveEditor,
  withSelectionPromptPrefix,
} from "@/domain/tools/buildSelectionToolContext";
import { useBibleStore } from "@/stores/bibleStore";
import { useHistoryStore } from "@/stores/historyStore";
import {
  BRAINSTORM_CATEGORIES,
  DESCRIBE_PRESETS,
  EXPAND_PRESETS,
  useSparkSettings,
  type BrainstormCategoryId,
  type DescribePresetId,
  type DescribeSense,
} from "@/stores/sparkSettings";
import { spokenDraftHint } from "@/domain/prompts/spokenDraftHint";
import { activeStyleBrief, injectStyleBrief } from "@/domain/style/inject";
import { toast } from "@/stores/toastStore";

/**
 * Which senses to emphasize in the Describe prompt for a preset.
 * - related-words: none (micro thesaurus; strip senses pollution)
 * - visual-only: force sight only (footer toggles must not fight the preset)
 * - otherwise: user sense toggles that are on
 */
export function resolveDescribeActiveSenses(
  presetId: DescribePresetId,
  describeSenses: Record<DescribeSense, boolean>,
): DescribeSense[] {
  if (presetId === "related-words") return [];
  if (presetId === "visual-only") return ["sight"];
  return (
    Object.entries(describeSenses) as Array<[DescribeSense, boolean]>
  )
    .filter(([, on]) => on)
    .map(([k]) => k);
}

function resolveSource(
  override?: {
    text?: string;
    from?: number;
    to?: number;
  },
  opts?: { allowCursorExpand?: boolean },
) {
  const pending = useSparkSettings.getState().pendingSource;
  const resolved = resolveToolSource({
    override,
    pending,
    allowCursorExpand: opts?.allowCursorExpand,
  });
  return resolved ?? { text: "" };
}

async function runVariantBatch(opts: {
  count: number;
  tool: string;
  label: string;
  buildPrompt: (index: number, count: number) => string;
  source?: { text: string; from?: number; to?: number };
  temperature?: number;
  maxTokens?: number;
  brainstormCategory?: BrainstormCategoryId;
  /** Preset id stored on each card (History routing, not label matching). */
  presetId?: string;
  /** Model only saw a windowed head of a longer selection (Expand). */
  sourceTruncated?: boolean;
  /** Prebuilt once per batch (tool-scoped slim/full). */
  bibleContext: string;
  /** Chiclets matching bibleContext inject set. */
  lookedAtChiclets?: BibleChiclet[];
  /** Tool-specific craft system (describe/expand/related/brainstorm). */
  craftTool: SparkToolKind;
}): Promise<string[]> {
  const controller = new AbortController();
  useHistoryStore.getState().setAbort(controller);
  const rangeOk = opts.source
    ? hasValidSourceRange(opts.source)
    : false;
  const system = sparkSystemPrompt(opts.craftTool);

  const ids: string[] = [];
  let failCount = 0;
  try {
    for (let i = 0; i < opts.count; i++) {
      if (controller.signal.aborted) break;
      try {
        const id = await runGeneration({
          tool: opts.tool,
          label: opts.label,
          userPrompt: opts.buildPrompt(i, opts.count),
          useBible: true,
          bibleContext: opts.bibleContext,
          lookedAtChiclets: opts.lookedAtChiclets,
          temperature: opts.temperature ?? 0.8,
          maxTokens: opts.maxTokens ?? 400,
          signal: controller.signal,
          manageAbort: false,
          beforeSnippet: opts.source?.text || undefined,
          sourceFrom: rangeOk ? opts.source?.from : undefined,
          sourceTo: rangeOk ? opts.source?.to : undefined,
          sourceTruncated: opts.sourceTruncated,
          brainstormCategory: opts.brainstormCategory,
          presetId: opts.presetId,
          system,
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
      `${failCount} of ${opts.count} cards failed — check History`,
      "error",
    );
  }
  return ids;
}

function formatSparkBible(
  tool: SparkToolKind,
  selectionWords: number,
  contextText?: string,
): { block: string; chiclets: BibleChiclet[] } {
  const bibleStore = useBibleStore.getState();
  if (!bibleStore.enabled) return { block: "", chiclets: [] };
  const fmt = sparkBibleFormat(tool, selectionWords);
  return bibleStore.formatForPromptDetailed(undefined, {
    ...fmt,
    contextText,
  });
}


/** Related Words lookback cap (micro-task thrift, review M4). */
const RELATED_WORDS_LOOKBACK_WORDS = 60;

/** Tiny style clip for Related Words so suggested words fit the voice. */
export const RELATED_WORDS_STYLE_WORDS = 30;

/**
 * Related Words "Bible": genre plus the story names that appear in the
 * lookback/selection (so the model keeps their spelling and doesn't offer
 * them as synonyms), plus a tiny (30-word) style clip so suggested words fit
 * the user's register. No world rules or cast descriptions — a thesaurus call
 * doesn't need them (M4 follow-up).
 */

export function relatedWordsBible(
  contextText: string,
  data: StoryBibleData,
): FormatBibleResult {
  const chiclets: BibleChiclet[] = [];
  const names: string[] = [];
  for (const c of data.characters) {
    const name = c.name.trim();
    if (!name || !isEntityMentioned(contextText, name, c.aliases)) continue;
    names.push(name);
    chiclets.push({ id: `character:${c.id}`, label: name, kind: "character" });
  }
  for (const loc of data.world.locations) {
    const name = loc.name.trim();
    if (!name || !isEntityMentioned(contextText, name, loc.aliases)) continue;
    names.push(name);
    chiclets.push({ id: `location:${loc.id}`, label: name, kind: "location" });
  }
  for (const f of data.factions ?? []) {
    const name = f.name.trim();
    if (!name || !isEntityMentioned(contextText, name, f.aliases)) continue;
    names.push(name);
    chiclets.push({ id: `faction:${f.id}`, label: name, kind: "faction" });
  }
  const genre = [data.overview.genre?.trim(), data.overview.subgenre?.trim()]
    .filter(Boolean)
    .join(" / ")
    .slice(0, 80);
  const lines: string[] = [];
  if (genre) lines.push(`Genre: ${genre}`);
  const styleLine = formatStyleLine(data, RELATED_WORDS_STYLE_WORDS);
  if (styleLine) {
    lines.push(styleLine);
    chiclets.push({ id: "style", label: "Style sample", kind: "style" });
  }
  if (names.length) {
    lines.push(
      `Story names nearby (keep spelling; not synonyms): ${names.slice(0, 12).join(", ")}`,
    );
  }
  return { block: lines.join("\n"), chiclets };
}

function maybeSoftWarn(
  originalWords: number,
  windowWords: number,
  softWarn: boolean,
): void {
  if (!softWarn) return;
  toast(selectionSoftWarnMessage(originalWords, windowWords), "info", {
    ttlMs: 5000,
  });
}

export async function runDescribe(options?: {
  presetId?: DescribePresetId;
  sourceText?: string;
  sourceFrom?: number;
  sourceTo?: number;
}): Promise<string[]> {
  const settings = useSparkSettings.getState();
  const presetId = options?.presetId ?? settings.describePreset;
  const preset =
    DESCRIBE_PRESETS.find((p) => p.id === presetId) ?? DESCRIBE_PRESETS[0];
  const source = resolveSource(
    {
      text: options?.sourceText,
      from: options?.sourceFrom,
      to: options?.sourceTo,
    },
    { allowCursorExpand: false },
  );
  if (!source.text) {
    throw new Error("Select text to describe.");
  }
  settings.setDescribePreset(presetId);
  settings.setPendingSource(source);

  const sparkTool: SparkToolKind =
    presetId === "related-words" ? "related-words" : "describe";
  const windowed = windowSelection(source.text);
  maybeSoftWarn(
    windowed.originalWords,
    windowed.windowWords,
    windowed.softWarn,
  );
  // Related Words is a micro-task (M4): a 60-word lookback plus genre and the
  // names in view — no guard, chapter chip, unlisted-names line or Bible dump.
  const isRelatedWords = presetId === "related-words";
  const toolCtx = selectionToolContextFromActiveEditor({
    selectionText: windowed.text,
    from: source.from,
    to: source.to,
    formatBible: isRelatedWords
      ? relatedWordsBible
      : (contextText) =>
          formatSparkBible(sparkTool, windowed.originalWords, contextText),
    lookbackMaxWords: isRelatedWords ? RELATED_WORDS_LOOKBACK_WORDS : undefined,
    compact: isRelatedWords,
  });
  const bibleFormatted = toolCtx.bibleFormatted;
  const lookedAtChiclets = toolCtx.lookedAtChiclets;

  // Related Words: always one card; strip senses/tags thrift.
  // Visual Only forces sight-only so stale sense toggles cannot fight the preset.
  const cardCount = isRelatedWords ? 1 : settings.describeCardCount;
  const activeSenses = resolveDescribeActiveSenses(
    presetId,
    settings.describeSenses,
  );
  const styleTags = isRelatedWords ? [] : settings.describeTags;

  return runVariantBatch({
    count: cardCount,
    tool: "describe",
    label: `Describe • ${preset.label}`,
    presetId: preset.id,
    source,
    bibleContext: bibleFormatted.block,
    lookedAtChiclets,
    craftTool: sparkTool,
    temperature: 0.4 + settings.describeIntensity * 0.55,
    maxTokens: Math.max(180, Math.round(220 + settings.describeIntensity * 200)),
    buildPrompt: (i, count) => {
      if (isRelatedWords) {
        return injectStyleBrief(
          withSelectionPromptPrefix(
            toolCtx.promptPrefix,
            [
              preset.instruction,
              "Output only the word list.",
              `Selected text:\n"""\n${windowed.text}\n"""`,
            ].join("\n\n"),
          ),
          activeStyleBrief("describe"),
        );
      }
      const parts = [
        `Task: Describe`,
        preset.instruction,
        `Intensity: ${settings.describeIntensity < 0.35 ? "subtle" : settings.describeIntensity > 0.7 ? "vivid" : "balanced"}`,
        activeSenses.length
          ? `Emphasize senses/modes: ${activeSenses.join(", ")}`
          : "",
        styleTags.length ? `Style tags: ${styleTags.join(", ")}` : "",
        count > 1
          ? `Variant ${i + 1} of ${count} — make it distinct.`
          : "",
        windowed.truncated
          ? "(Selection truncated for length — describe the provided excerpt.)"
          : "",
        "Output only the description.",
        `Selected text:\n"""\n${windowed.text}\n"""`,
      ];
      return injectStyleBrief(
        withSelectionPromptPrefix(
          toolCtx.promptPrefix,
          parts.filter(Boolean).join("\n\n"),
        ),
        activeStyleBrief("describe"),
      );
    },
  });
}

export async function runExpand(options?: {
  presetId?: string;
  sourceText?: string;
  sourceFrom?: number;
  sourceTo?: number;
}): Promise<string[]> {
  const settings = useSparkSettings.getState();
  const presetId = options?.presetId ?? settings.expandPresetId;
  const preset =
    EXPAND_PRESETS.find((p) => p.id === presetId) ?? EXPAND_PRESETS[0];
  const source = resolveSource(
    {
      text: options?.sourceText,
      from: options?.sourceFrom,
      to: options?.sourceTo,
    },
    { allowCursorExpand: false },
  );
  if (!source.text) {
    throw new Error("Select text to expand.");
  }
  {
    const tooBig = selectionTooLargeMessage(
      countWords(source.text),
      activeChapterWords() || undefined,
      "expand",
    );
    if (tooBig) refuseTooBigSelection(tooBig);
  }
  settings.setExpandPresetId(presetId);
  settings.setPendingSource(source);

  // Replace/Insert-after target the window only (Partial) — never the full
  // selection tail. Prefer walking the live PM doc for an exact window range;
  // fall back to the string-prefix estimate when there is no active editor.
  const editorWalk = hasValidSourceRange(source)
    ? windowDocRange(source.from!, source.to!, SELECTION_WINDOW_DEFAULT)
    : null;
  const { windowed, beforeSnippet, sourceFrom, sourceTo } = editorWalk
    ? windowedRangeFromEditorWalk(editorWalk)
    : resolveWindowedSourceRange(source);
  maybeSoftWarn(
    windowed.originalWords,
    windowed.windowWords,
    windowed.softWarn,
  );
  const toolCtx = selectionToolContextFromActiveEditor({
    selectionText: windowed.text,
    from: source.from,
    to: source.to,
    formatBible: (contextText) =>
      formatSparkBible("expand", windowed.originalWords, contextText),
  });
  const bibleFormatted = toolCtx.bibleFormatted;
  const lookedAtChiclets = toolCtx.lookedAtChiclets;

  const lengthHint =
    settings.expandLength < 0.35
      ? "modest expansion"
      : settings.expandLength > 0.7
        ? "substantial expansion"
        : "moderate expansion";

  return runVariantBatch({
    count: settings.expandCardCount,
    tool: "expand",
    label: `Expand • ${preset.label}`,
    presetId: preset.id,
    source: { text: beforeSnippet, from: sourceFrom, to: sourceTo },
    sourceTruncated: windowed.truncated,
    bibleContext: bibleFormatted.block,
    lookedAtChiclets,
    craftTool: "expand",
    temperature: 0.75,
    maxTokens: expandMaxTokens(windowed.windowWords, settings.expandLength),
    buildPrompt: (i, count) => {
      const parts = [
        `Task: Expand`,
        preset.instruction,
        `Length target: ${lengthHint}`,
        settings.expandKeepTone
          ? "Keep the original tone and voice."
          : "Tone may shift if it serves the expansion.",
        count > 1
          ? `Variant ${i + 1} of ${count} — make it distinct.`
          : "",
        windowed.truncated
          ? "(Selection truncated for length — expand the provided excerpt.)"
          : "",
        "Output only the expanded passage.",
        `Original:\n"""\n${windowed.text}\n"""`,
      ];
      return injectStyleBrief(
        withSelectionPromptPrefix(
          toolCtx.promptPrefix,
          parts.filter(Boolean).join("\n\n"),
        ),
        activeStyleBrief("expand"),
      );
    },
  });
}

/** Pure Brainstorm user prompt (one card). Exported for unit tests. */
export function buildBrainstormUserPrompt(opts: {
  categoryLabel: string;
  categoryPrompt: string;
  context: string;
  index: number;
  count: number;
  surprise?: boolean;
}): string {
  const parts = [
    `Task: Brainstorm — ${opts.categoryLabel}`,
    opts.categoryPrompt,
    spokenDraftHint(opts.context),
    opts.surprise ? "Surprise me — be unexpected and playful." : "",
    `Idea ${opts.index + 1} of ${opts.count}. One idea only — follow the category output contract.`,
    `Story context:\n"""\n${opts.context}\n"""`,
  ];
  return parts.filter(Boolean).join("\n\n");
}

export async function runBrainstorm(options: {
  categoryId: BrainstormCategoryId;
  sourceText?: string;
  surprise?: boolean;
}): Promise<string[]> {
  const settings = useSparkSettings.getState();
  const category =
    BRAINSTORM_CATEGORIES.find((c) => c.id === options.categoryId) ??
    BRAINSTORM_CATEGORIES[0];
  const source = resolveSource({ text: options?.sourceText });
  settings.setBrainstormCategory(category.id);

  const windowed = source.text.trim()
    ? windowSelection(source.text, 800)
    : {
        text: "",
        originalWords: 0,
        windowWords: 0,
        truncated: false,
        softWarn: false,
      };
  maybeSoftWarn(
    windowed.originalWords,
    windowed.windowWords,
    windowed.softWarn,
  );
  const bibleFormatted = formatSparkBible(
    "brainstorm",
    windowed.originalWords,
    windowed.text,
  );

  const context =
    windowed.text.trim() ||
    "No selection — invent ideas that fit a novel-in-progress.";

  return runVariantBatch({
    count: settings.brainstormCardCount,
    tool: "brainstorm",
    label: `Brainstorm • ${category.label}`,
    brainstormCategory: category.id,
    bibleContext: bibleFormatted.block,
    lookedAtChiclets: bibleFormatted.chiclets,
    craftTool: "brainstorm",
    temperature: options.surprise ? 1.05 : 0.9,
    maxTokens: 280,
    buildPrompt: (i, count) =>
      injectStyleBrief(
        buildBrainstormUserPrompt({
          categoryLabel: category.label,
          categoryPrompt: category.prompt,
          context,
          index: i,
          count,
          surprise: options.surprise,
        }),
        activeStyleBrief("brainstorm"),
      ),
  });
}

/**
 * Related Words via Describe preset. Prefer full ToolSource so History Replace
 * keeps the original word range (word-menu path must not drop from/to).
 */
export async function runRelatedWords(
  source?: string | { text?: string; from?: number; to?: number },
): Promise<string[]> {
  if (typeof source === "string") {
    return runDescribe({
      presetId: "related-words",
      sourceText: source,
    });
  }
  return runDescribe({
    presetId: "related-words",
    sourceText: source?.text,
    sourceFrom: source?.from,
    sourceTo: source?.to,
  });
}
