export const GENRE_WORLD_GUARD_LINE =
  "Honor Genre and world rules; no anachronistic tech, weapons, or factions; do not invent named cast or places unless asked.";

/** Same cap as the chapter-sync seed (chapterSync WORLD_RULES_MAX_CHARS). */
export const GUARD_WORLD_RULES_MAX_CHARS = 360;
const GUARD_GENRE_MAX_CHARS = 80;

function clipOneLine(text: string, maxChars: number): string {
  const line = text.replace(/\s+/g, " ").trim();
  if (line.length <= maxChars) return line;
  return `${line.slice(0, maxChars - 1).trimEnd()}…`;
}

/**
 * Shared craft guard for selection tools (I2).
 * - The static guard line is always sent (cheap, no Bible data).
 * - Genre / World rules are added only when the Story Bible is on for this
 *   call, and only if the Bible block being sent doesn't already carry them.
 * - World rules are clipped to one ~360-char line.
 * (Genre/world rules have no per-field aiHiddenFields; card fields do and are
 * handled by the Bible formatter.)
 */
export function buildGenreWorldGuard(opts: {
  bibleEnabled: boolean;
  genre?: string;
  subgenre?: string;
  worldRules?: string;
  /** The formatted Story Bible block that accompanies this prompt, if any. */
  bibleBlock?: string;
}): string {
  const parts = [GENRE_WORLD_GUARD_LINE];
  if (!opts.bibleEnabled) return parts.join("\n");
  const block = (opts.bibleBlock ?? "").replace(/\s+/g, " ");
  const genre = [opts.genre?.trim(), opts.subgenre?.trim()]
    .filter(Boolean)
    .join(" / ");
  const primaryGenre = opts.genre?.trim() ?? "";
  if (genre && !(primaryGenre && block.includes(`Genre: ${primaryGenre}`))) {
    parts.push(`Genre: ${clipOneLine(genre, GUARD_GENRE_MAX_CHARS)}`);
  }
  const rules = opts.worldRules?.trim() ?? "";
  // Already in the Bible block (possibly clipped there): match its opening.
  const rulesHead = clipOneLine(rules, 400).slice(0, 40);
  if (rules && !block.includes(rulesHead)) {
    parts.push(
      `World rules: ${clipOneLine(rules, GUARD_WORLD_RULES_MAX_CHARS)}`,
    );
  }
  return parts.join("\n");
}
