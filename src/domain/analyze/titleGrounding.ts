import type { ChunkExtract, ExtractCharacter } from "./types";

/**
 * Title grounding for Analyze pass A (live-test 7236200): the model saw the
 * chunk label "Chapter 2: The Woman in the Green Cloak" and made a character
 * "Woman in the Green Cloak" although the prose only says "the stranger".
 * A name is dropped when it never occurs in the chunk TEXT and every one of
 * its significant words comes from the chunk title. A character whose name
 * is title-only but that has an alias found in the text keeps that alias as
 * its name. Names grounded in the text are never touched.
 */

const STOP = new Set(["the", "a", "an", "of", "in", "on", "at", "and", "to", "with"]);

function fold(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}'\s-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function significantWords(s: string): string[] {
  return fold(s)
    .split(" ")
    .filter((w) => w && !STOP.has(w));
}

function inText(name: string, foldedText: string): boolean {
  const n = fold(name).replace(/^(the|a|an) /, "");
  if (!n) return false;
  const escaped = n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, "u").test(foldedText);
}

/** True when `name` is absent from the text and built only from title words. */
export function isTitleOnlyName(name: string, title: string, text: string): boolean {
  const foldedText = fold(text);
  if (inText(name, foldedText)) return false;
  const words = significantWords(name);
  if (words.length === 0) return false;
  const titleWords = new Set(significantWords(title));
  return words.every((w) => titleWords.has(w));
}

export function dropTitleOnlyNames(
  extract: ChunkExtract,
  title: string,
  text: string,
): { extract: ChunkExtract; dropped: string[] } {
  if (!title.trim()) return { extract, dropped: [] };
  const foldedText = fold(text);
  const dropped: string[] = [];
  const characters: ExtractCharacter[] = [];
  for (const c of extract.characters) {
    if (!isTitleOnlyName(c.name, title, text)) {
      characters.push(c);
      continue;
    }
    const grounded = (c.aliases ?? []).find((a) => inText(a, foldedText));
    if (grounded) {
      characters.push({ ...c, name: grounded, aliases: c.aliases.filter((a) => a !== grounded) });
    }
    dropped.push(c.name);
  }
  const locations = extract.locations.filter((l) => {
    if (!isTitleOnlyName(l.name, title, text)) return true;
    dropped.push(l.name);
    return false;
  });
  const factions = (extract.factions ?? []).filter((f) => {
    if (!isTitleOnlyName(f.name, title, text)) return true;
    dropped.push(f.name);
    return false;
  });
  if (dropped.length === 0) return { extract, dropped };
  return { extract: { ...extract, characters, locations, factions }, dropped };
}
