import { countPlainWords } from "@/domain/analyze/htmlToPlain";

/** Shown when a cleanup proposal would drop or inflate the chapter. */
export const CLEANUP_KEPT_ORIGINAL =
  "Failed: kept original — cleaned text drifted more than 10% in word count or dropped the ending.";

export function paragraphList(text: string): string[] {
  return text
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
}

function significantWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9']+/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2);
}

/** True when the cleaned word count is outside 90–110% of the original. */
export function wordCountDrifted(originalWords: number, cleanedWords: number): boolean {
  if (originalWords <= 0) return cleanedWords > 0;
  return cleanedWords * 10 < originalWords * 9 || cleanedWords * 10 > originalWords * 11;
}

function lastParagraphMissing(original: string, cleaned: string): boolean {
  const paragraphs = paragraphList(original);
  const last = paragraphs[paragraphs.length - 1] ?? "";
  const wanted = significantWords(last);
  if (wanted.length < 6) return false;
  const have = new Set(significantWords(cleaned));
  let hits = 0;
  for (const word of wanted) {
    if (have.has(word)) hits += 1;
  }
  return hits / wanted.length < 0.6;
}

/** Same bound the AI cleanup uses: ±10% words, and the ending paragraph must remain. */
export function cleanupDrifted(original: string, cleaned: string): boolean {
  return (
    wordCountDrifted(countPlainWords(original), countPlainWords(cleaned)) ||
    lastParagraphMissing(original, cleaned)
  );
}
