import { countPlainWords } from "@/domain/analyze/htmlToPlain";
import type {
  AnalyzeDepth,
  SourceChapter,
  SourceCorpus,
  TextChunk,
} from "@/domain/analyze/types";
import {
  DEEP_CHUNK_WORDS,
  DEEP_OVERLAP_WORDS,
  QUICK_CHUNK_WORDS,
  QUICK_OVERLAP_WORDS,
} from "@/domain/analyze/types";

export type ChunkOptions = {
  depth: AnalyzeDepth;
  /** Override target words per chunk. */
  chunkWords?: number;
  overlapWords?: number;
};

function wordsOf(text: string): string[] {
  return text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
}

function joinWords(words: string[]): string {
  return words.join(" ");
}

/** Prefer splitting near paragraph / sentence boundaries within a word window. */
function findSplitIndex(words: string[], target: number): number {
  if (words.length <= target) return words.length;
  const min = Math.max(Math.floor(target * 0.7), 1);
  // Prefer sentence boundaries near the target length
  for (let i = target; i >= min; i--) {
    const w = words[i - 1] ?? "";
    if (/[.!?]["']?$/.test(w)) return i;
  }
  return target;
}

function chunkChapter(
  chapter: SourceChapter,
  targetWords: number,
  overlapWords: number,
): TextChunk[] {
  const words = wordsOf(chapter.text);
  if (words.length === 0) return [];

  const chunks: TextChunk[] = [];
  let start = 0;
  while (start < words.length) {
    const end = findSplitIndex(words.slice(start), targetWords) + start;
    const slice = words.slice(start, end);
    chunks.push({
      documentId: chapter.documentId,
      title: chapter.title,
      index: chunks.length,
      totalInDoc: 0,
      text: joinWords(slice),
      wordCount: slice.length,
    });
    if (end >= words.length) break;
    const nextStart = Math.max(end - overlapWords, start + 1);
    start = nextStart;
  }

  return chunks.map((c, i, arr) => ({
    ...c,
    index: i,
    totalInDoc: arr.length,
  }));
}

/**
 * Chunk a corpus chapter-by-chapter (never splice two documents).
 */
export function chunkCorpus(
  corpus: SourceCorpus,
  options: ChunkOptions,
): TextChunk[] {
  const target =
    options.chunkWords ??
    (options.depth === "quick" ? QUICK_CHUNK_WORDS : DEEP_CHUNK_WORDS);
  const overlap =
    options.overlapWords ??
    (options.depth === "quick" ? QUICK_OVERLAP_WORDS : DEEP_OVERLAP_WORDS);

  const out: TextChunk[] = [];
  for (const ch of corpus.chapters) {
    out.push(...chunkChapter(ch, target, overlap));
  }
  return out;
}

export function shouldUseHierarchical(
  corpus: SourceCorpus,
  wordThreshold = 40_000,
  chapterThreshold = 25,
): boolean {
  return (
    corpus.totalWords > wordThreshold ||
    corpus.chapters.length > chapterThreshold
  );
}

export function corpusWordCount(chapters: SourceChapter[]): number {
  return chapters.reduce((n, c) => n + countPlainWords(c.text), 0);
}
