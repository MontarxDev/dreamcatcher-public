/**
 * Pure Write settings helpers (HOW-IT-SHOULD-WORK §3.1 + premium write coherence).
 * Card count 1–5, length presets, creativity.
 * Lookback: typical ~1500–2000 recent words (target 1800) for voice/continuity.
 * (HOW §4.4 originally said 400–600; product intentionally uses the longer band.)
 */

export const WRITE_CARD_COUNT_MIN = 1;
export const WRITE_CARD_COUNT_MAX = 5;
export const WRITE_CARD_COUNT_DEFAULT = 3;

/**
 * Write manuscript lookback window (premium coherence stack).
 * Target 1800 within the 1500–2000 band. Runtime always uses WRITE_LOOKBACK_WORDS.
 */
export const WRITE_LOOKBACK_WORDS = 1800;
export const WRITE_LOOKBACK_MIN = 1500;
export const WRITE_LOOKBACK_MAX = 2000;

export const WRITE_LENGTH_PRESETS = [50, 150, 300] as const;
export type WriteLengthPresetValue = (typeof WRITE_LENGTH_PRESETS)[number] | "custom";

/** HOW §3.1: Custom length slider 40–600. */
export const WRITE_CUSTOM_LENGTH_MIN = 40;
export const WRITE_CUSTOM_LENGTH_MAX = 600;
export const WRITE_CUSTOM_LENGTH_DEFAULT = 200;

export const WRITE_CREATIVITY_MIN = 0;
export const WRITE_CREATIVITY_MAX = 1;
export const WRITE_CREATIVITY_DEFAULT = 0.7;

/** Slim Bible when lookback already carries voice (avoids style/synopsis duplication). */
export const WRITE_SLIM_BIBLE_LOOKBACK_THRESHOLD = 400;

/** maxTokens ≈ targetWords × 2.2, with a floor so short cards still generate. */
export const WRITE_TOKENS_PER_WORD = 2.2;
export const WRITE_MAX_TOKENS_FLOOR = 120;

export function clampCardCount(n: number): number {
  if (!Number.isFinite(n)) return WRITE_CARD_COUNT_DEFAULT;
  return Math.min(WRITE_CARD_COUNT_MAX, Math.max(WRITE_CARD_COUNT_MIN, Math.round(n)));
}

export function clampCreativity(n: number): number {
  if (!Number.isFinite(n)) return WRITE_CREATIVITY_DEFAULT;
  return Math.min(WRITE_CREATIVITY_MAX, Math.max(WRITE_CREATIVITY_MIN, n));
}

export function clampCustomLength(n: number): number {
  if (!Number.isFinite(n)) return WRITE_CUSTOM_LENGTH_DEFAULT;
  return Math.min(
    WRITE_CUSTOM_LENGTH_MAX,
    Math.max(WRITE_CUSTOM_LENGTH_MIN, Math.round(n)),
  );
}

/**
 * Resolve target word count from length preset + custom slider.
 * Presets are exact; custom is clamped to 40–600.
 */
export function resolveTargetWordCount(
  lengthPreset: WriteLengthPresetValue | number | string,
  customLength: number,
): number {
  if (lengthPreset === "custom") {
    return clampCustomLength(customLength);
  }
  const n = typeof lengthPreset === "number" ? lengthPreset : Number(lengthPreset);
  if (n === 50 || n === 150 || n === 300) return n;
  // Unknown preset → treat as custom value if numeric, else default 150
  if (Number.isFinite(n) && n > 0) return clampCustomLength(n);
  return 150;
}

/** Temperature-adjacent: map creativity 0–1 → generation temperature band. */
export function writeTemperature(creativity: number): number {
  const c = clampCreativity(creativity);
  return 0.3 + c * 0.7;
}

export function writeMaxTokens(targetWords: number): number {
  const words = Math.max(1, Math.round(targetWords));
  return Math.max(WRITE_MAX_TOKENS_FLOOR, Math.round(words * WRITE_TOKENS_PER_WORD));
}

export function shouldSlimBibleForWrite(lookbackWords: number): boolean {
  return lookbackWords >= WRITE_SLIM_BIBLE_LOOKBACK_THRESHOLD;
}

/** Count words in a lookback string (matches editorRegistry / windowWriteLookback split). */
export function countLookbackWords(text: string): number {
  const t = text.trim();
  if (!t) return 0;
  return t.split(/\s+/).filter(Boolean).length;
}

/**
 * Pure lookback windowing: last `maxWords` of the given text.
 * Matches editorRegistry whitespace tokenization so unit tests can verify
 * the Write coherence stack without a TipTap editor.
 *
 * Write runtime: pass **text before cursor** (doc start → selection.from);
 * end-of-doc tools: pass full document text.
 * @see getEditorTextBeforeCursor / getRecentEditorText
 */
export function windowWriteLookback(
  text: string,
  maxWords: number = WRITE_LOOKBACK_WORDS,
): string {
  if (!Number.isFinite(maxWords) || maxWords <= 0) return "";
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  if (words.length <= maxWords) return words.join(" ");
  return words.slice(-maxWords).join(" ");
}

/**
 * Pure Write lookback from a full document + caret word index.
 * Takes words [0, cursorWordIndex) then trailing-window of maxWords.
 * Post-cursor words are never included (no future spoilers for mid-doc insert).
 */
export function windowWriteLookbackBeforeCursor(
  fullText: string,
  cursorWordIndex: number,
  maxWords: number = WRITE_LOOKBACK_WORDS,
): string {
  const words = fullText.split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  const end = Math.max(
    0,
    Math.min(words.length, Math.floor(cursorWordIndex)),
  );
  return windowWriteLookback(words.slice(0, end).join(" "), maxWords);
}

/**
 * Assert lookback budget is within the premium 1500–2000 band (for tests / docs).
 * Runtime uses WRITE_LOOKBACK_WORDS (1800) as the single window size.
 */
export function isValidWriteLookback(words: number): boolean {
  return (
    Number.isFinite(words) &&
    words >= WRITE_LOOKBACK_MIN &&
    words <= WRITE_LOOKBACK_MAX
  );
}
