import type { Node as PMNode } from "@tiptap/pm/model";
import {
  isIgnoredSpelling,
  spellLanguageSupported,
} from "@/domain/editor/spellLanguage";

export type SpellRange = { from: number; to: number; word: string };

/** Letters, including accents (café, niño, Straße). One internal apostrophe. */
const WORD = /[\p{L}]+(?:['’][\p{L}]+)?/gu;
/** Characters checked around the caret in a very long paragraph. */
const WINDOW = 1800;

/**
 * Misspellings in one textblock. A long block is windowed around `cursor`
 * so a 150k-word paragraph does not scan on the keystroke path.
 * `blockPos` is the position before the block node.
 */
export function misspellingsInBlock(
  block: PMNode,
  blockPos: number,
  cursor: number,
  language: string,
  isMisspelled: (word: string) => boolean,
): SpellRange[] {
  if (!spellLanguageSupported(language)) return [];
  const text = block.textBetween(0, block.content.size, "\n", "\uFFFC");
  if (!text) return [];
  const origin = blockPos + 1;
  let sliceFrom = 0;
  let sliceTo = text.length;
  if (text.length > WINDOW * 2) {
    const offset = Math.min(Math.max(cursor - origin, 0), text.length);
    sliceFrom = Math.max(0, offset - WINDOW);
    sliceTo = Math.min(text.length, offset + WINDOW);
  }
  const slice = text.slice(sliceFrom, sliceTo);
  const hits: SpellRange[] = [];
  for (const match of slice.matchAll(WORD)) {
    const word = match[0];
    const index = match.index ?? 0;
    if (isIgnoredSpelling(word) || !isMisspelled(word)) continue;
    const from = origin + sliceFrom + index;
    hits.push({ from, to: from + word.length, word });
  }
  return hits;
}
