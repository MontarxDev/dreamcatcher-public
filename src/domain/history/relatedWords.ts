/**
 * Related Words / Synonyms results → single picks for History chips.
 * The model returns a short list ("wary captain, salt-veined mariner, …");
 * inserting the whole list into prose is never what the writer wants.
 */

/** Max chips shown; longer lists are clipped. */
export const RELATED_WORDS_MAX = 24;
/** Items longer than this many words are prose, not a pick. */
const MAX_WORDS_PER_ITEM = 5;

function cleanItem(raw: string): string {
  return raw
    .replace(/^\s*(?:[-*•·]+|\d+[.)])\s*/, "")
    .replace(/[*_`]+/g, "")
    .replace(/^["“”'‘’]+|["“”'‘’]+$/g, "")
    .replace(/[.;:!?]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Split a Related Words result into distinct picks (commas, semicolons,
 * newlines, bullets, numbering). Returns [] when the text doesn't look like a
 * word list (e.g. the model answered in prose) so callers keep the plain view.
 */
export function parseRelatedWords(content: string): string[] {
  let text = (content ?? "").trim();
  if (!text) return [];
  // Drop a leading label ("Synonyms:", "Related words:").
  text = text.replace(/^[A-Za-z][A-Za-z /-]{0,30}:\s*/, "");
  const parts = text
    .split(/[,;\n]+/)
    .map(cleanItem)
    .filter(Boolean);
  if (parts.length === 0) return [];
  if (parts.some((p) => p.split(" ").length > MAX_WORDS_PER_ITEM)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const p of parts) {
    const key = p.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
    if (out.length >= RELATED_WORDS_MAX) break;
  }
  return out;
}
