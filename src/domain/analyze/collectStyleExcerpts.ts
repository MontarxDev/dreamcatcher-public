import { countPlainWords } from "@/domain/analyze/htmlToPlain";
import type { SourceCorpus } from "@/domain/analyze/types";

export type StyleExcerpt = {
  title: string;
  text: string;
};

/**
 * Up to 3 excerpts × ~excerptWords from first / mid / last chapter openings.
 */
export function collectStyleExcerpts(
  corpus: SourceCorpus,
  excerptWords = 120,
): StyleExcerpt[] {
  const chapters = corpus.chapters.filter((c) => countPlainWords(c.text) > 0);
  if (chapters.length === 0) return [];

  const indices: number[] = [0];
  if (chapters.length >= 3) {
    indices.push(Math.floor(chapters.length / 2));
    indices.push(chapters.length - 1);
  } else if (chapters.length === 2) {
    indices.push(1);
  }

  const seen = new Set<number>();
  const out: StyleExcerpt[] = [];
  for (const i of indices) {
    if (seen.has(i)) continue;
    seen.add(i);
    const ch = chapters[i];
    const words = ch.text.replace(/\s+/g, " ").trim().split(" ").filter(Boolean);
    const text = words.slice(0, excerptWords).join(" ");
    if (text) out.push({ title: ch.title, text });
  }
  return out;
}

export function formatStyleExcerpts(excerpts: StyleExcerpt[]): string {
  if (!excerpts.length) return "";
  return excerpts
    .map((e, i) => `Excerpt ${i + 1} (${e.title}):\n${e.text}`)
    .join("\n\n");
}
