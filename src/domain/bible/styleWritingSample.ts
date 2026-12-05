import { countPlainWords, htmlToPlain } from "@/domain/analyze/htmlToPlain";
import { docsEligibleForAi } from "@/domain/projects/excludeFromAi";

/** Prefer selection when it has at least this many words. */
export const STYLE_SAMPLE_MIN_SELECTION_WORDS = 50;

/** Target size for manuscript chapter sample (~1200–1600 words). */
export const STYLE_SAMPLE_TARGET_WORDS = 1400;

export type StyleWritingSampleSource = "selection" | "chapters" | "none";

export type StyleWritingSample = {
  text: string;
  source: StyleWritingSampleSource;
  wordCount: number;
};

export type ChapterBodyLike = {
  kind?: string;
  body?: string;
  deletedAt?: string | null;
  excludeFromAi?: boolean | null;
};

/**
 * Take the start of each chapter so multi-chapter projects are represented,
 * instead of only the first ~N words of chapter 1.
 */
export function sampleChapterProse(
  chapterPlainTexts: string[],
  maxWords = STYLE_SAMPLE_TARGET_WORDS,
): string {
  const chapters = chapterPlainTexts.map((t) => t.trim()).filter(Boolean);
  if (chapters.length === 0 || maxWords <= 0) return "";

  const per = Math.max(120, Math.floor(maxWords / chapters.length));
  const parts: string[] = [];
  let used = 0;

  for (const ch of chapters) {
    if (used >= maxWords) break;
    const take = Math.min(per, maxWords - used);
    const words = ch.split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;
    parts.push(words.slice(0, take).join(" "));
    used += Math.min(words.length, take);
  }

  return parts.join("\n\n");
}

/** Plain texts from project chapter documents (AI-eligible only). */
export function chapterPlainTextsFromDocs(
  documents: ChapterBodyLike[],
): string[] {
  return docsEligibleForAi(documents).map((d) =>
    htmlToPlain(d.body ?? "").trim(),
  ).filter(Boolean);
}

/**
 * Prefer a useful editor selection; otherwise sample manuscript chapter prose.
 */
export function selectStyleWritingSample(input: {
  selectionText?: string | null;
  chapterPlainTexts?: string[];
  minSelectionWords?: number;
  maxWords?: number;
}): StyleWritingSample {
  const minSel = input.minSelectionWords ?? STYLE_SAMPLE_MIN_SELECTION_WORDS;
  const maxWords = input.maxWords ?? STYLE_SAMPLE_TARGET_WORDS;
  const selection = (input.selectionText ?? "").trim();
  const selWords = countPlainWords(selection);

  if (selWords >= minSel) {
    const words = selection.split(/\s+/).filter(Boolean);
    const text = words.slice(0, maxWords).join(" ");
    return { text, source: "selection", wordCount: countPlainWords(text) };
  }

  const sampled = sampleChapterProse(input.chapterPlainTexts ?? [], maxWords);
  if (sampled) {
    return {
      text: sampled,
      source: "chapters",
      wordCount: countPlainWords(sampled),
    };
  }

  return { text: "", source: "none", wordCount: 0 };
}
