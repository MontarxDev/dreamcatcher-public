/**
 * Spelling checks that do not load a word list. Dictionaries stay in their
 * own modules so the app shell does not download them until a language is used.
 */

export type Speller = {
  correct(word: string): boolean;
  suggest(word: string): string[];
};

export function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const row = new Array<number>(n + 1);
  for (let j = 0; j <= n; j++) row[j] = j;
  for (let i = 1; i <= m; i++) {
    let prev = row[0]!;
    row[0] = i;
    for (let j = 1; j <= n; j++) {
      const next = row[j]!;
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(next + 1, row[j - 1]! + 1, prev + cost);
      prev = next;
    }
  }
  return row[n]!;
}

function accepted(word: string, extra: ReadonlySet<string>): boolean {
  const lower = word.toLowerCase().replace(/’/g, "'");
  return extra.has(lower) || extra.has(word);
}

/** True when `spell`, plus accepted words, does not know `word`. */
export function misspelledWith(
  spell: Speller,
  word: string,
  extra: ReadonlySet<string> = new Set(),
): boolean {
  const clean = word.replace(/’/g, "'");
  if (clean.length < 2 || clean.length > 64) return false;
  if (/\d/.test(clean)) return false;
  if (accepted(clean, extra)) return false;
  return !spell.correct(clean);
}

/** A swap of two neighboring letters, such as teh → the. */
function isSingleTransposition(a: string, b: string): boolean {
  if (a.length !== b.length || a === b) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i += 1;
  if (i >= a.length - 1) return false;
  if (a[i] !== b[i + 1] || a[i + 1] !== b[i]) return false;
  for (let j = i + 2; j < a.length; j += 1) {
    if (a[j] !== b[j]) return false;
  }
  return true;
}

/** Up to five dictionary suggestions. A letter swap is listed first. */
export function suggestionsWith(
  spell: Speller,
  word: string,
  extra: ReadonlySet<string> = new Set(),
): string[] {
  const clean = word.replace(/’/g, "'");
  if (!misspelledWith(spell, clean, extra)) return [];
  const lower = clean.toLowerCase();
  const seen = new Set<string>();
  const ranked: { suggestion: string; distance: number; swap: boolean }[] = [];
  for (const suggestion of spell.suggest(clean)) {
    const next = suggestion.trim();
    const key = next.toLowerCase();
    if (!next || seen.has(key)) continue;
    seen.add(key);
    ranked.push({
      suggestion: next,
      distance: levenshtein(lower, key),
      swap: isSingleTransposition(lower, key),
    });
  }
  ranked.sort((a, b) => Number(b.swap) - Number(a.swap) || a.distance - b.distance);
  return ranked.slice(0, 5).map((item) => item.suggestion);
}
