/** Manuscript language for live spell-check and scanned-PDF OCR. */
export function normalizeManuscriptLanguage(value: unknown): string {
  const raw = typeof value === "string" ? value.trim() : "";
  if (/^[a-z]{2}(-[A-Z]{2})?$/.test(raw)) return raw;
  return "en";
}

/** Dictionaries shipped with the app. Each one loads the first time it is used. */
export const SPELL_DICTIONARY_CODES = ["en", "fr", "es", "de"] as const;
export type SpellDictionaryCode = (typeof SPELL_DICTIONARY_CODES)[number];

/** `en`, `fr`, `es`, or `de`, after the manuscript-language normalizer. Unknown tags are null. */
export function spellDictionaryCode(language: string): SpellDictionaryCode | null {
  const base = normalizeManuscriptLanguage(language).toLowerCase().split("-")[0];
  if (base === "en" || base === "fr" || base === "es" || base === "de") return base;
  return null;
}

/** True when a Hunspell list exists for this manuscript language. */
export function spellLanguageSupported(language: string): boolean {
  return spellDictionaryCode(language) !== null;
}

export function normalizeDictionary(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    const word = item.trim().toLowerCase().replace(/’/g, "'");
    if (!/^[\p{Ll}][\p{Ll}']{1,63}$/u.test(word)) continue;
    if (!out.includes(word)) out.push(word);
    if (out.length >= 2000) break;
  }
  return out;
}

const ignored = new Set<string>();

export function ignoreSpelling(word: string): void {
  const clean = word.trim().toLowerCase().replace(/’/g, "'");
  if (clean) ignored.add(clean);
}

export function isIgnoredSpelling(word: string): boolean {
  return ignored.has(word.trim().toLowerCase().replace(/’/g, "'"));
}

export function resetIgnoredSpellings(): void {
  ignored.clear();
}
