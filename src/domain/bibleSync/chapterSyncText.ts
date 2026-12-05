import { htmlToProsePlain } from "@/domain/analyze/htmlToPlain";
import { hashChapterContent } from "@/domain/bibleSync/contentHash";
import { lastWords } from "@/domain/tools/selectionLookback";

/** Chapter sync sends at most this many words (the tail) to the AI. */
export const CHAPTER_SYNC_MAX_WORDS = 3500;

/**
 * Tail of `plain` capped to `maxWords` words. Under the cap the text is kept
 * as-is (trimmed, line breaks intact, so sentence/paragraph cues survive for
 * the harvester); over it, the shared {@link lastWords} tail is used (M9).
 */
export function capChapterPlain(
  plain: string,
  maxWords = CHAPTER_SYNC_MAX_WORDS,
): string {
  const trimmed = plain.trim();
  const count = trimmed ? trimmed.split(/\s+/).length : 0;
  if (count <= maxWords) return trimmed;
  return lastWords(trimmed, maxWords);
}

/**
 * The exact chapter text chapter sync works on (and the AI sees): HTML
 * stripped, headings dropped (a chapter title is not name evidence), capped to the last {@link CHAPTER_SYNC_MAX_WORDS} words. Shared by
 * the sync itself and by hash recording (idle + manual), so edits outside the
 * AI window never look like a change (Task 7 M1).
 */
export function chapterSyncPlain(bodyHtmlOrPlain: string): string {
  return capChapterPlain(htmlToProsePlain(bodyHtmlOrPlain ?? ""));
}

/** Content hash of {@link chapterSyncPlain}. */
export function chapterSyncHash(bodyHtmlOrPlain: string): string {
  return hashChapterContent(chapterSyncPlain(bodyHtmlOrPlain));
}
