/**
 * Stable short hash of a chapter's plain text (djb2-xor, 32-bit, plus length).
 * Whitespace runs are collapsed and ends trimmed so re-flowing / trailing
 * spaces don't count as a change; any word-level edit does. Used only to skip
 * idle Bible sync when a chapter hasn't changed since its last sync.
 */
export function hashChapterContent(plain: string): string {
  const s = plain.replace(/\s+/g, " ").trim();
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h) ^ s.charCodeAt(i);
  return `${(h >>> 0).toString(16)}.${s.length.toString(36)}`;
}
