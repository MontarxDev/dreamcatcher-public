import type { Node as PMNode } from "@tiptap/pm/model";

export const LOOKBACK_MAX_WORDS = 250;

/** Last `maxWords` whitespace-separated words of `text` (joined by spaces). */
export function lastWords(text: string, maxWords = LOOKBACK_MAX_WORDS): string {
  if (maxWords <= 0) return "";
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  return words.slice(-maxWords).join(" ");
}

/**
 * `doc.textBetween(from, to, "\n\n", " ")` minus heading nodes: chapter
 * titles / section headings are not prose context and must never become
 * name evidence (live test: "+ Harbor Bell" came from the chapter-title H1).
 */
export function proseTextBetween(doc: PMNode, from: number, to: number): string {
  const parts: string[] = [];
  doc.nodesBetween(from, to, (node, pos) => {
    if (node.type.name === "heading") return false;
    if (node.isTextblock) {
      const start = Math.max(from, pos + 1);
      const end = Math.min(to, pos + 1 + node.content.size);
      if (end > start) parts.push(doc.textBetween(start, end, "\n\n", " "));
      return false;
    }
    return true;
  });
  return parts.join("\n\n");
}

/**
 * Continuity lookback strictly before a ProseMirror position (I1).
 * Heading nodes are skipped (see {@link proseTextBetween}).
 * Uses `doc.textBetween(start, from, "\n\n")` so block boundaries are counted
 * in PM positions — never plain-text offsets — and the result can't contain
 * the selection or anything after it. Only a bounded window before `from` is
 * serialized (widened to the doc start if it yields too few words).
 */
export function lookbackBeforeDocPos(
  doc: PMNode,
  from: number,
  maxWords = LOOKBACK_MAX_WORDS,
): string {
  if (maxWords <= 0) return "";
  const end = Math.min(Math.max(0, Math.floor(from)), doc.content.size);
  if (end <= 0) return "";
  // Generous per-word position budget (block boundaries cost 2 positions).
  const windowStart = Math.max(0, end - maxWords * 16);
  if (windowStart > 0) {
    const text = proseTextBetween(doc, windowStart, end);
    const words = text.trim().split(/\s+/).filter(Boolean);
    // Drop the first token: the window may start mid-word.
    if (words.length - 1 >= maxWords) {
      return words.slice(1).slice(-maxWords).join(" ");
    }
  }
  return lastWords(proseTextBetween(doc, 0, end), maxWords);
}

export function buildSelectionContinuityBlock(opts: {
  lookback: string;
  chapterTitle?: string | null;
}): string {
  const parts: string[] = [];
  if (opts.chapterTitle?.trim()) {
    parts.push(`Chapter: ${opts.chapterTitle.trim()}`);
  }
  if (opts.lookback.trim()) {
    parts.push(
      "Continuity lookback (do not rewrite; nearby context only):\n" +
        opts.lookback.trim(),
    );
  }
  return parts.join("\n\n");
}
