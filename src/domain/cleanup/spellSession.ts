import {
  spellDictionaryCode,
  type SpellDictionaryCode,
} from "@/domain/editor/spellLanguage";
import type { Speller } from "@/domain/cleanup/spellEngine";

const cache = new Map<SpellDictionaryCode, Promise<Speller>>();

function load(code: SpellDictionaryCode): Promise<Speller> {
  if (code === "fr") return import("./dicts/fr").then((m) => m.createSpeller());
  if (code === "es") return import("./dicts/es").then((m) => m.createSpeller());
  if (code === "de") return import("./dicts/de").then((m) => m.createSpeller());
  return import("./spellcheck").then((m) => m.englishSpeller());
}

/**
 * Hunspell word list for the manuscript language. Each language is its own
 * import, so French, Spanish, and German stay out of the entry chunk until
 * the writer actually uses that language.
 */
export function loadSpeller(language: string): Promise<Speller | null> {
  const code = spellDictionaryCode(language);
  if (!code) return Promise.resolve(null);
  const hit = cache.get(code);
  if (hit) return hit;
  const pending = load(code).catch((err: unknown) => {
    cache.delete(code);
    throw err;
  });
  cache.set(code, pending);
  return pending;
}
