import type { Node as PMNode } from "@tiptap/pm/model";

const WORD_CHAR = /[\p{L}\p{N}_'’]/u;

/**
 * The word around document position `pos` (right-click / keyboard menu on an
 * empty selection). Stays inside one textblock; inline atoms count as
 * separators. Null when `pos` is not on or right after a word character.
 */
export function wordRangeAt(
  doc: PMNode,
  pos: number,
): { from: number; to: number } | null {
  if (pos < 0 || pos > doc.content.size) return null;
  const $pos = doc.resolve(pos);
  const parent = $pos.parent;
  if (!parent.isTextblock) return null;
  // One char per position: text chars 1:1, inline leaves as U+FFFC.
  const text = parent.textBetween(0, parent.content.size, undefined, "\uFFFC");
  const off = $pos.parentOffset;
  const isWord = (i: number) => i >= 0 && i < text.length && WORD_CHAR.test(text[i]);
  let start: number;
  if (isWord(off)) start = off;
  else if (isWord(off - 1)) start = off - 1;
  else return null;
  let end = start;
  while (isWord(start - 1)) start--;
  while (isWord(end)) end++;
  // Trim edge punctuation that is only a word char mid-word ("'", "-").
  while (start < end && /['’-]/.test(text[start])) start++;
  while (end > start && /['’-]/.test(text[end - 1])) end--;
  if (start >= end) return null;
  const base = $pos.start();
  return { from: base + start, to: base + end };
}
