/** Deterministically merge overlapping Whisper chunk transcripts. */

export function normalizeChunkText(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

function wordKey(w: string): string {
  return w.toLowerCase().replace(/[^\p{L}\p{N}']+/gu, "");
}

/**
 * Append `next` onto `prev`, dropping the longest word-aligned suffix of `prev`
 * that matches a prefix of `next` (handles the ~5 s Whisper window overlap).
 *
 * - Punctuation and case are ignored when comparing words.
 * - An overlap must be at least 2 words: a single matching word at a seam is
 *   far more likely a real repeat ("very very tired", "no, no") than overlap.
 * - For overlaps of 5+ words, one differing word is tolerated (the same audio
 *   decoded twice can differ by a word); `prev`'s wording is kept.
 */
export function mergeOverlapText(prev: string, next: string): string {
  const a = normalizeChunkText(prev);
  const b = normalizeChunkText(next);
  if (!a) return b;
  if (!b) return a;

  const aWords = a.split(" ");
  const bWords = b.split(" ");
  const aKeys = aWords.map(wordKey);
  const bKeys = bWords.map(wordKey);
  const max = Math.min(aWords.length, bWords.length, 24);
  for (let n = max; n >= 2; n--) {
    let miss = 0;
    const allowed = n >= 5 ? 1 : 0;
    for (let k = 0; k < n; k++) {
      if (aKeys[aKeys.length - n + k] !== bKeys[k]) {
        miss++;
        if (miss > allowed) break;
      }
    }
    if (miss <= allowed) {
      // a mismatch may not sit on the first word (that would be a mid-text splice)
      if (aKeys[aKeys.length - n] !== bKeys[0]) continue;
      const rest = bWords.slice(n).join(" ");
      return rest ? `${a} ${rest}` : a;
    }
  }
  return `${a} ${b}`;
}

export const WHISPER_WINDOW_SAMPLES = 30 * 16000;
export const WHISPER_STRIDE_SAMPLES = 25 * 16000; // 5s overlap
export const WHISPER_OVERLAP_SAMPLES =
  WHISPER_WINDOW_SAMPLES - WHISPER_STRIDE_SAMPLES;

export function countWhisperWindows(sampleCount: number): number {
  if (sampleCount <= 0) return 0;
  if (sampleCount <= WHISPER_WINDOW_SAMPLES) return 1;
  return (
    1 +
    Math.ceil(
      (sampleCount - WHISPER_WINDOW_SAMPLES) / WHISPER_STRIDE_SAMPLES,
    )
  );
}

export function windowOffset(index: number): number {
  return index * WHISPER_STRIDE_SAMPLES;
}
