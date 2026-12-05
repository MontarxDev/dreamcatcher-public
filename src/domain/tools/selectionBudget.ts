/**
 * Pure token-budget helpers for Rewrite / Spark / Story tools.
 * Window long selections and clamp maxTokens so multi-card batches stay bounded.
 */

/** Default selection window (~800–1500 band; mid of range). */
export const SELECTION_WINDOW_DEFAULT = 1200;

/** Soft-warn when original selection exceeds this many words. */
export const SELECTION_SOFT_WARN_WORDS = 6000;

/** Use slim Bible when selection is at least this long (matches Write lookback rule). */
export const SLIM_BIBLE_WORD_THRESHOLD = 400;

export type WindowedSelection = {
  /** Text to put in the model prompt (may be truncated). */
  text: string;
  originalWords: number;
  windowWords: number;
  truncated: boolean;
  /** True when original selection is very large (≥ soft-warn threshold). */
  softWarn: boolean;
};

/**
 * Cap a long selection for prompts. Keeps the **start** of the selection
 * (rewrite/spark focus on the highlighted opening), not the tail.
 */
export function windowSelection(
  text: string,
  maxWords: number = SELECTION_WINDOW_DEFAULT,
): WindowedSelection {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const originalWords = words.length;
  const softWarn = originalWords >= SELECTION_SOFT_WARN_WORDS;
  if (originalWords <= maxWords) {
    return {
      text: words.join(" "),
      originalWords,
      windowWords: originalWords,
      truncated: false,
      softWarn,
    };
  }
  return {
    text: words.slice(0, maxWords).join(" "),
    originalWords,
    windowWords: maxWords,
    truncated: true,
    softWarn,
  };
}

/**
 * Cap a long selection keeping the **end** (tail). Preferred for Shrink Ray —
 * chapter endings / climaxes matter more for beat summaries than openings.
 */
export function windowSelectionTail(
  text: string,
  maxWords: number = SELECTION_WINDOW_DEFAULT,
): WindowedSelection {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const originalWords = words.length;
  const softWarn = originalWords >= SELECTION_SOFT_WARN_WORDS;
  if (originalWords <= maxWords) {
    return {
      text: words.join(" "),
      originalWords,
      windowWords: originalWords,
      truncated: false,
      softWarn,
    };
  }
  return {
    text: words.slice(originalWords - maxWords).join(" "),
    originalWords,
    windowWords: maxWords,
    truncated: true,
    softWarn,
  };
}

/**
 * Character end index (in the **original**, un-normalized `text`) covering the
 * first `maxWords` whitespace-separated words. Unlike {@link windowSelection},
 * this never collapses whitespace — the caller can `text.slice(0, result)` to
 * get an exact substring that still matches a live TipTap `textBetween` span
 * (for Replace/Preview range integrity). Returns `text.length` when the
 * selection has fewer than `maxWords` words (not truncated).
 */
export function windowPrefixEndInText(
  text: string,
  maxWords: number = SELECTION_WINDOW_DEFAULT,
): number {
  if (maxWords <= 0 || !text) return 0;
  const wordRe = /\S+/g;
  let count = 0;
  let match: RegExpExecArray | null;
  while ((match = wordRe.exec(text)) !== null) {
    count += 1;
    if (count >= maxWords) {
      return match.index + match[0].length;
    }
  }
  return text.length;
}

/** Head/tail split for balanced advisory windows (Feedback). */
export const BALANCED_HEAD_WORDS = 400;
export const BALANCED_TAIL_WORDS = 800;

/**
 * Cap a long selection with a **balanced** window: first ~headWords + last ~tailWords.
 * Preferred for Feedback so opening setup and ending/climax are both visible.
 * When maxWords differs from head+tail, scales proportionally; never exceeds maxWords.
 */
export function windowSelectionBalanced(
  text: string,
  maxWords: number = SELECTION_WINDOW_DEFAULT,
  headWords: number = BALANCED_HEAD_WORDS,
  tailWords: number = BALANCED_TAIL_WORDS,
): WindowedSelection {
  const words = text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
  const originalWords = words.length;
  const softWarn = originalWords >= SELECTION_SOFT_WARN_WORDS;
  if (originalWords <= maxWords) {
    return {
      text: words.join(" "),
      originalWords,
      windowWords: originalWords,
      truncated: false,
      softWarn,
    };
  }

  // Scale head/tail to fit maxWords while preserving requested ratio.
  const ratio = headWords + tailWords > 0 ? headWords / (headWords + tailWords) : 1 / 3;
  let head = Math.max(1, Math.min(headWords, Math.floor(maxWords * ratio)));
  let tail = Math.max(1, maxWords - head);
  if (head + tail > maxWords) {
    head = Math.max(1, Math.floor(maxWords * ratio));
    tail = Math.max(1, maxWords - head);
  }
  // Avoid overlap when original is only slightly over budget.
  if (head + tail >= originalWords) {
    return {
      text: words.join(" "),
      originalWords,
      windowWords: originalWords,
      truncated: false,
      softWarn,
    };
  }

  const headPart = words.slice(0, head).join(" ");
  const tailPart = words.slice(originalWords - tail).join(" ");
  const joined = `${headPart}\n\n[…middle omitted…]\n\n${tailPart}`;
  return {
    text: joined,
    originalWords,
    windowWords: head + tail,
    truncated: true,
    softWarn,
  };
}

/**
 * Result of windowing a selection for the model prompt **and** computing a
 * matching window range for History Replace/Preview. Replace/Preview target
 * this window only — never the full (untruncated) selection tail.
 */
export type WindowedSourceRange = {
  /** Windowed text for the model prompt (normalized, like {@link windowSelection}). */
  windowed: WindowedSelection;
  /** Exact substring of the source text covering the window (for range integrity). */
  beforeSnippet: string;
  /** Set only when the input had a valid range (`to > from`). */
  sourceFrom?: number;
  sourceTo?: number;
};

/**
 * Pure, unit-testable fallback for windowing a resolved tool source
 * (`{ text, from?, to? }` from {@link resolveToolSource}) to `maxWords`.
 *
 * `sourceTo` is computed as `from + prefixEnd` — a **string-length estimate**,
 * not a ProseMirror position. TipTap positions are PM positions, not string
 * offsets, so this drifts on selections spanning multiple blocks/nodes.
 * Runners should prefer walking the live editor doc (`windowDocRange` in
 * `editorRegistry.ts` + {@link windowedRangeFromEditorWalk}) when an editor is
 * available, and only fall back to this when it is not (e.g. plain-string
 * unit tests, or no live editor).
 */
export function resolveWindowedSourceRange(
  source: { text: string; from?: number; to?: number },
  maxWords: number = SELECTION_WINDOW_DEFAULT,
): WindowedSourceRange {
  const windowed = windowSelection(source.text, maxWords);
  const prefixEnd = windowPrefixEndInText(source.text, maxWords);
  const beforeSnippet = source.text.slice(0, prefixEnd);
  const hasRange =
    source.from != null && source.to != null && source.to > source.from;
  if (!hasRange) return { windowed, beforeSnippet };
  return {
    windowed,
    beforeSnippet,
    sourceFrom: source.from,
    sourceTo: source.from! + prefixEnd,
  };
}

/** Accurate PM-position window from walking the live editor doc (see `windowDocRange`). */
export type EditorWindowRange = {
  from: number;
  to: number;
  text: string;
  truncated: boolean;
  originalWords: number;
  windowWords: number;
};

/**
 * Build a {@link WindowedSourceRange}-shaped result from an editor-walked
 * range (`windowDocRange` in `editorRegistry.ts`). Kept pure/testable here so
 * runners share one honest soft-warn threshold with {@link resolveWindowedSourceRange}.
 * `beforeSnippet` is the exact live substring (`doc.textBetween`), so a later
 * `getEditorRangeText(sourceFrom, sourceTo)` integrity check matches exactly
 * when the manuscript has not changed.
 */
export function windowedRangeFromEditorWalk(
  walked: EditorWindowRange,
): WindowedSourceRange & { sourceFrom: number; sourceTo: number } {
  return {
    windowed: {
      text: walked.text.replace(/\s+/g, " ").trim(),
      originalWords: walked.originalWords,
      windowWords: walked.windowWords,
      truncated: walked.truncated,
      softWarn: walked.originalWords >= SELECTION_SOFT_WARN_WORDS,
    },
    beforeSnippet: walked.text,
    sourceFrom: walked.from,
    sourceTo: walked.to,
  };
}

/**
 * Toast when selection was truncated for the model (any truncate, not only ≥6k).
 * Replace/Preview stay enabled — they target the stored window range only
 * (Partial badge), never the untruncated tail.
 */
export function selectionTruncatedMessage(
  originalWords: number,
  windowWords: number,
): string {
  return `Only the first ~${windowWords} of ${originalWords} words were sent. Replace will update that window only (Partial).`;
}

/**
 * Normalize prose for range integrity compare (collapse whitespace).
 */
export function normalizeForRangeMatch(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/**
 * True when live editor span still matches the generation-time beforeSnippet.
 */
export function rangeMatchesBeforeSnippet(
  liveText: string,
  beforeSnippet: string,
): boolean {
  if (!beforeSnippet.trim()) return false;
  return (
    normalizeForRangeMatch(liveText) === normalizeForRangeMatch(beforeSnippet)
  );
}

/**
 * Rewrite maxTokens from (windowed) source words + length mode.
 * Unbounded `words * 4` was a token runaway risk on chapter selections.
 */
export function rewriteMaxTokens(
  sourceWords: number,
  lengthMode: "same" | "shorter" | "longer" = "same",
): number {
  const mult =
    lengthMode === "longer" ? 5 : lengthMode === "shorter" ? 2.5 : 4;
  const raw = Math.max(200, Math.round(Math.max(0, sourceWords) * mult));
  const hardCap =
    lengthMode === "longer" ? 2400 : lengthMode === "shorter" ? 1200 : 1800;
  return Math.min(raw, hardCap);
}

/** Expand maxTokens from windowed source + length slider (0–1). */
export function expandMaxTokens(
  sourceWords: number,
  expandLength: number,
): number {
  const mult = 2 + Math.min(1, Math.max(0, expandLength)) * 4;
  const raw = Math.max(250, Math.round(Math.max(0, sourceWords) * mult));
  return Math.min(raw, 2400);
}

/**
 * Hard cap for rewrite-class tools (Sensory Rewrite, Quick Edit).
 * Matches rewrite lengthMode "same" so chapter selections cannot runaway.
 */
export const REWRITE_CLASS_MAX_TOKENS_CAP = 1800;

/**
 * Sensory / Quick Edit maxTokens: scales with source words (×3) with a rewrite-class hard cap.
 * Unbounded `words * 3` was a token runaway risk on long selections.
 */
export function rewriteClassMaxTokens(
  sourceWords: number,
  floor: number = 200,
): number {
  const raw = Math.max(
    Math.max(0, floor),
    Math.round(Math.max(0, sourceWords) * 3),
  );
  return Math.min(raw, REWRITE_CLASS_MAX_TOKENS_CAP);
}

export function shouldSlimBible(selectionWords: number): boolean {
  return selectionWords >= SLIM_BIBLE_WORD_THRESHOLD;
}

export type SparkToolKind =
  | "describe"
  | "expand"
  | "brainstorm"
  | "related-words"
  | "sensory";

/**
 * Tool-scoped Bible budget for Spark + Sensory batch.
 * Related Words needs almost no cast dump; Describe/Sensory/Brainstorm stay slim;
 * Expand may use full Bible on short selections (voice/style help).
 */
export function sparkBibleFormat(
  tool: SparkToolKind,
  selectionWords: number,
): { mode: "full" | "slim"; maxWords: number } {
  if (tool === "related-words") {
    return { mode: "slim", maxWords: 300 };
  }
  if (tool === "brainstorm") {
    return { mode: "slim", maxWords: 600 };
  }
  if (tool === "describe") {
    return { mode: "slim", maxWords: 700 };
  }
  // Sensory Rewrite: cast/world facts help grounded senses; keep slim.
  if (tool === "sensory") {
    return { mode: "slim", maxWords: 700 };
  }
  // expand: full bible only for short selections (voice/style help)
  if (shouldSlimBible(selectionWords)) {
    return { mode: "slim", maxWords: 800 };
  }
  return { mode: "full", maxWords: 1200 };
}

/**
 * Tool-specific craft system prompts for Describe / Expand / Related Words /
 * Brainstorm / Sensory. Complements selection windowing + tool-scoped Bible.
 * History-only paths — never silent manuscript apply.
 */
export function sparkSystemPrompt(tool: SparkToolKind): string {
  switch (tool) {
    case "describe":
      return (
        "You are a fiction writing assistant specializing in vivid description. " +
        "Output only the requested description — no preamble or meta commentary. " +
        "Ground sensory and emotional detail in the selected text and Story Bible facts when provided; " +
        "do not invent contradicting character names, places, or world rules."
      );
    case "related-words":
      return (
        "You are a fiction writing assistant for word craft. " +
        "Output only the requested related words, synonyms, or short phrase alternatives — no preamble. " +
        "Prefer vivid, usable options that fit the selected word's tone and context."
      );
    case "expand":
      return (
        "You are a fiction writing assistant specializing in scene expansion. " +
        "Output only the expanded passage — no preamble. " +
        "Lengthen and enrich pacing without changing plot facts unless the task asks; " +
        "preserve character voice, continuity, and Story Bible facts when provided."
      );
    case "brainstorm":
      return (
        "You are a fiction brainstormer. One idea per response. Honor the Story Bible when provided. " +
        "When inventing new cast or places, prefix with [NEW]. " +
        "If context looks spoken or dictated, treat it as intent — do not polish grammar or lecture about dictation. " +
        "Output only the idea — no preamble."
      );
    case "sensory":
      return (
        "You are a fiction rewriting assistant specializing in sensory enrichment. " +
        "Output only the rewritten passage — no preamble. " +
        "Strengthen sight, sound, smell, touch, and taste while preserving meaning, voice, and continuity; " +
        "honor Story Bible characters, places, and world rules when provided."
      );
    default: {
      const _exhaustive: never = tool;
      return _exhaustive;
    }
  }
}

/**
 * Pure Sensory Rewrite user prompt (windowed selection).
 * Truncation note only when the selection was capped for length.
 */
export function buildSensoryUserPrompt(
  windowedText: string,
  truncated: boolean,
): string {
  const parts = [
    "Rewrite with stronger sensory detail (sight, sound, smell, touch, taste) while preserving meaning.",
    truncated
      ? "(Selection truncated for length — rewrite the provided excerpt only.)"
      : "",
    "Output only the rewritten passage.",
    `Original:\n"""\n${windowedText}\n"""`,
  ];
  return parts.filter(Boolean).join("\n\n");
}

/** Soft-warn copy when selection is huge (UI toast). */
export function selectionSoftWarnMessage(
  originalWords: number,
  windowWords: number,
  mode: "start" | "tail" | "balanced" = "start",
): string {
  const how =
    mode === "tail"
      ? "last"
      : mode === "balanced"
        ? "start+end"
        : "first";
  return `Selection is ~${originalWords.toLocaleString()} words — using ${how} ~${windowWords.toLocaleString()} for this run.`;
}

/**
 * Craft system prompts for Feedback / Shrink Ray (advisory History-only tools).
 * Complements selection windowing; never silent manuscript apply.
 */
export type StoryAdvisoryToolKind = "feedback" | "shrink";

export function storyAdvisorySystemPrompt(tool: StoryAdvisoryToolKind): string {
  switch (tool) {
    case "feedback":
      return (
        "You are a fiction critique assistant. " +
        "Give a numbered 5-point critique covering exactly these axes in order: " +
        "(1) clarity, (2) character, (3) pacing, (4) prose, (5) emotional impact. " +
        "For each point, cite a short specific quote from the passage when possible. " +
        "Be concrete and actionable. Do not rewrite the whole passage — critique only."
      );
    case "shrink":
      return (
        "You are a fiction beat-summary assistant. " +
        "Output only a numbered list of story beats drawn from the passage in order. " +
        "Preserve chronological/event order. No fluff, preamble, or meta commentary — " +
        "beats only, each one short and concrete."
      );
    default: {
      const _exhaustive: never = tool;
      return _exhaustive;
    }
  }
}

/**
 * Hard cap for rewrite-class tools (Rewrite, Expand, Tone Restyle). Above
 * this the tool refuses with a friendly message instead of silently working
 * on a truncated head of the whole story (live test: a writer selected all
 * of "Harvest" and pressed Expand).
 */
export { SELECTION_MAX_WORDS, SELECTION_RULES_TEXT } from "@/content/selectionRules";
import {
  SELECTION_MAX_WORDS,
  WHOLE_CHAPTER_MIN_WORDS,
  WHOLE_CHAPTER_SHARE,
} from "@/content/selectionRules";

export function countWords(text: string): number {
  return text.trim() ? text.trim().split(/\s+/).length : 0;
}

/**
 * Friendly refusal text when a selection is too big to rewrite/expand, else null.
 * `chapterWords` (optional) lets a near-whole-chapter selection be caught too.
 */
export function selectionTooLargeMessage(
  selectionWords: number,
  chapterWords?: number,
  verb = "rewrite",
): string | null {
  if (selectionWords > SELECTION_MAX_WORDS) {
    return (
      `That selection is ${selectionWords.toLocaleString()} words — too much to ${verb} in one go. ` +
      `Select a scene or a few paragraphs (up to ${SELECTION_MAX_WORDS.toLocaleString()} words) and try again.`
    );
  }
  if (
    chapterWords != null &&
    chapterWords >= WHOLE_CHAPTER_MIN_WORDS &&
    selectionWords >= chapterWords * WHOLE_CHAPTER_SHARE
  ) {
    return (
      `That's nearly the whole chapter. ${verb[0]!.toUpperCase()}${verb.slice(1)} works best on a scene or a few paragraphs — ` +
      `select a smaller part and try again, so the rest of your story stays as you wrote it.`
    );
  }
  return null;
}

