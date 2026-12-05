/**
 * Sentence-length spread for Match My Style.
 *
 * These knobs are the whole tuning surface. They do not call a model.
 * Real-model checks belong on a local Ollama (for example gemma4:12b).
 *
 * - shortSentenceWords: a sentence at or under this count is short.
 * - longSentenceMultiple: a sentence is long at or above
 *   max(shortSentenceWords + 1, average × this).
 * - burstySpread: spread (standard deviation ÷ average) at or above this
 *   means the sample jumps between short and long sentences.
 * - sketchLimit: how many lengths, in order, the brief quotes.
 * - longSentenceWords: a sentence this long stays long when the sample has one.
 * - cvRetryGap: absolute gap in sentence-length spread (standard deviation
 *   divided by the average) that triggers one automatic rewrite.
 */
export const RHYTHM_KNOBS = {
  shortSentenceWords: 8,
  longSentenceMultiple: 1.75,
  burstySpread: 0.4,
  sketchLimit: 24,
  longSentenceWords: 25,
  cvRetryGap: 0.2,
} as const;

export type SentenceRhythm = {
  /** Word counts, in sentence order. */
  lengths: number[];
  average: number;
  /** Population standard deviation of the lengths. */
  spread: number;
  /** spread / average. 0 when there is no average. */
  variation: number;
  /**
   * (spread − average) / (spread + average).
   * Near −1 is even. Near 0 is mixed. Above 0 is strongly bursty.
   */
  burstiness: number;
  shortShare: number;
  longShare: number;
  bursty: boolean;
};

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

/**
 * Word counts per sentence. Same split as `measure.ts` (tests lock the two
 * together). Kept here so the style brief does not import the full measurement
 * module onto the manuscript prompt path.
 */
function sentenceWordCounts(text: string): number[] {
  const flat = text.replace(/\s+/g, " ").trim();
  if (!flat) return [];
  return (flat.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [])
    .map((sentence) => sentence.trim())
    .map((sentence) => (sentence.match(/[A-Za-z0-9’']+/g) ?? []).length)
    .filter((n) => n > 0);
}

/** Lengths from sample text, using the knobs above. */
export function rhythmFromText(text: string): SentenceRhythm {
  return measureSentenceRhythm(sentenceWordCounts(text));
}

/** Measure spread from sentence word-counts. The same input always returns the same numbers. */
export function measureSentenceRhythm(lengths: readonly number[]): SentenceRhythm {
  const clean = lengths.filter((n) => Number.isFinite(n) && n > 0);
  const count = clean.length;
  const average = count > 0 ? clean.reduce((sum, n) => sum + n, 0) / count : 0;
  const spread =
    count > 0
      ? Math.sqrt(clean.reduce((sum, n) => sum + (n - average) ** 2, 0) / count)
      : 0;
  const variation = average > 0 ? spread / average : 0;
  const burstiness = spread + average > 0 ? (spread - average) / (spread + average) : 0;
  const longCut = Math.max(
    RHYTHM_KNOBS.shortSentenceWords + 1,
    average * RHYTHM_KNOBS.longSentenceMultiple,
  );
  const shortShare =
    count > 0 ? clean.filter((n) => n <= RHYTHM_KNOBS.shortSentenceWords).length / count : 0;
  const longShare = count > 0 ? clean.filter((n) => n >= longCut).length / count : 0;
  return {
    lengths: clean,
    average,
    spread,
    variation,
    burstiness,
    shortShare,
    longShare,
    bursty: count >= 2 && variation >= RHYTHM_KNOBS.burstySpread,
  };
}

const SHORT_VARIETY =
  "Vary the short sentences: fragments, dialogue beats, questions, and sensory snaps. " +
  "Do not start every short sentence with a pronoun and a verb.";

const PROSE_PARAGRAPHS =
  "Write normal prose paragraphs, with several sentences in each paragraph. " +
  "Do not put each sentence on its own line.";

function longSentenceNote(rhythm: SentenceRhythm): string {
  const hasLong = rhythm.lengths.some((n) => n >= RHYTHM_KNOBS.longSentenceWords);
  if (!hasLong) return "";
  return (
    ` The sample has sentences of ${RHYTHM_KNOBS.longSentenceWords} words or more.` +
    " Keep those long sentences long."
  );
}

/** One brief line. Wide samples are told to keep the jumps, not to sit on the average. */
export function rhythmGuidance(rhythm: SentenceRhythm): string {
  if (rhythm.lengths.length === 0) {
    return `Let sentence length follow the sample. There were no sentences to measure. ${PROSE_PARAGRAPHS}`;
  }
  const shown = rhythm.lengths.slice(0, RHYTHM_KNOBS.sketchLimit);
  const sketch = shown.join(", ") + (rhythm.lengths.length > shown.length ? ", …" : "");
  const spread = round1(rhythm.variation);
  const burst = round1(rhythm.burstiness);
  const shorts = rhythm.shortShare > 0 ? ` ${SHORT_VARIETY}` : "";
  if (rhythm.bursty) {
    return (
      `Sentence lengths in the sample, in order: ${sketch}. ` +
      `Spread is ${spread} (standard deviation divided by the average). Burstiness is ${burst}. ` +
      `That spread is wide. Match it with short sentences beside long ones. ` +
      `${SHORT_VARIETY} ` +
      `Do not level every sentence toward ${round1(rhythm.average)} words.` +
      longSentenceNote(rhythm) +
      ` ${PROSE_PARAGRAPHS}`
    );
  }
  return (
    `Sentence lengths in the sample, in order: ${sketch}. ` +
    `Spread is ${spread}. Burstiness is ${burst}. ` +
    `The sample keeps a steadier length. Stay near that pace, about ${round1(rhythm.average)} words.` +
    shorts +
    longSentenceNote(rhythm) +
    ` ${PROSE_PARAGRAPHS}`
  );
}
