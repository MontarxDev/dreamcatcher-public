// dictionary-en only exports its Node fs loader. These files are the bundled
// Hunspell data (no network). A package subpath import is blocked by exports.
import aff from "../../../node_modules/dictionary-en/index.aff?raw";
import dic from "../../../node_modules/dictionary-en/index.dic?raw";
import nspell from "nspell";
import { MISSPELLING_FIX } from "@/domain/cleanup/misspellingFix";
import {
  levenshtein,
  misspelledWith,
  suggestionsWith,
  type Speller,
} from "@/domain/cleanup/spellEngine";

/**
 * Offline English spelling for cleanup. harper.js 2.13.0 unpacks to ~94 MB,
 * so this uses nspell 2.1.5 (MIT) plus dictionary-en 4.0.0 (MIT AND BSD):
 * the affix file is 3 KB and the word list is 552 KB, loaded from the bundle
 * with no network. French, Spanish, and German live in `dicts/` and load
 * only when that manuscript language is used.
 *
 * Only two kinds of edit are applied:
 * - the known clear typos in MISSPELLING_FIX
 * - a unique one-edit dictionary suggestion on an all-lowercase word
 * Capitalized words are left alone unless they are in that known list, so a
 * name the Story Bible does not have yet is not "corrected".
 */

let spell: Speller | null = null;

function getSpell(): Speller {
  if (!spell) spell = nspell(aff, dic);
  return spell;
}

/** English word list. Other languages load through `loadSpeller`. */
export function englishSpeller(): Speller {
  return getSpell();
}

function replacementIsReal(checker: Speller, replacement: string): boolean {
  return replacement.split(/\s+/).every((part) => checker.correct(part));
}

function applyCase(original: string, replacement: string): string {
  const title =
    original[0] === original[0]?.toUpperCase() &&
    original.slice(1) === original.slice(1).toLowerCase();
  if (replacement.includes(" ")) {
    if (!title) return replacement;
    return replacement[0]!.toUpperCase() + replacement.slice(1);
  }
  if (/[A-Z]/.test(replacement)) return replacement;
  if (!title) return replacement;
  return replacement[0]!.toUpperCase() + replacement.slice(1);
}

/** True when the English dictionary, plus accepted words, does not know `word`. */
export function wordIsMisspelled(word: string, extra: ReadonlySet<string> = new Set()): boolean {
  return misspelledWith(getSpell(), word, extra);
}

/** Up to five English suggestions for a right-click. A letter swap is listed first. */
export function spellingSuggestions(word: string, extra: ReadonlySet<string> = new Set()): string[] {
  return suggestionsWith(getSpell(), word, extra);
}

/** Fix clear misspellings. `protectedTokens` are lowercase and never change. */
export function applyClearMisspellings(text: string, protectedTokens: Set<string>): string {
  const checker = getSpell();
  return text.replace(/[A-Za-z]+(?:'[A-Za-z]+)?/g, (word) => {
    const lower = word.toLowerCase().replace(/’/g, "'");
    if (protectedTokens.has(lower)) return word;
    if (word.length > 1 && word === word.toUpperCase() && /[A-Z]/.test(word)) return word;

    const mapped = MISSPELLING_FIX[lower];
    if (mapped) {
      if (!replacementIsReal(checker, mapped)) return word;
      return applyCase(word, mapped);
    }

    // Names and sentence-start capitals stay unless they are in the known list.
    if (word !== lower) return word;
    if (lower.length < 4) return word;
    if (checker.correct(word)) return word;

    const ranked = checker
      .suggest(word)
      .filter((suggestion) => /^[A-Za-z]+(?:'[A-Za-z]+)?$/.test(suggestion))
      .map((suggestion) => ({
        suggestion,
        distance: levenshtein(lower, suggestion.toLowerCase()),
      }))
      .sort((a, b) => a.distance - b.distance);
    const best = ranked[0];
    if (!best || best.distance !== 1) return word;
    if (ranked[1] && ranked[1].distance === 1) return word;
    if (!checker.correct(best.suggestion)) return word;
    return best.suggestion;
  });
}
