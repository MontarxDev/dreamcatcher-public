import type { StoryBibleData } from "@/domain/bible/types";

/** Function words inside a multi-word name ("the Docks") are not locked globally. */
const STOP = new Set(
  "the a an of and or in on at to for from with by as but".split(" "),
);

export type ProtectedNameIndex = {
  /** Lowercase tokens that must never be respelt, removed, or collapsed. */
  tokens: Set<string>;
  /** Multi-word names, matched as phrases before any token edit. */
  phrases: string[];
};

export function storyBibleProtectedNames(data: StoryBibleData): string[] {
  const names: string[] = [];
  const add = (value?: string) => {
    const trimmed = value?.trim();
    if (trimmed) names.push(trimmed);
  };
  for (const character of data.characters ?? []) {
    add(character.name);
    for (const alias of character.aliases ?? []) add(alias);
  }
  for (const location of data.world?.locations ?? []) {
    add(location.name);
    for (const alias of location.aliases ?? []) add(alias);
  }
  for (const faction of data.factions ?? []) {
    add(faction.name);
    for (const alias of faction.aliases ?? []) add(alias);
  }
  return names;
}

export function indexProtectedNames(names: string[]): ProtectedNameIndex {
  const tokens = new Set<string>();
  const phrases: string[] = [];
  for (const raw of names) {
    const name = raw.trim();
    if (!name) continue;
    const parts = name.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) phrases.push(name);
    for (const part of parts) {
      const lower = part.toLowerCase().replace(/’/g, "'");
      if (!/^[a-z][a-z'-]*$/i.test(part)) continue;
      if (parts.length >= 2 && STOP.has(lower)) continue;
      tokens.add(lower);
    }
  }
  return { tokens, phrases };
}
