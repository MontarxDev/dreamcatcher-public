/**
 * Faction links. Allies / rivals are kept symmetric (A allied with B means
 * B allied with A) and exclusive (never both); members are existing
 * Character cards. Pure: returns the same object when nothing changes.
 */
import type { BibleFaction, StoryBibleData } from "@/domain/bible/types";

export type FactionRelation = "ally" | "rival";

export function factionRelation(
  data: StoryBibleData,
  aId: string,
  bId: string,
): FactionRelation | null {
  const a = data.factions.find((f) => f.id === aId);
  if (!a) return null;
  if (a.allyIds.includes(bId)) return "ally";
  if (a.rivalIds.includes(bId)) return "rival";
  return null;
}

function withRelation(f: BibleFaction, otherId: string, rel: FactionRelation | null): BibleFaction {
  const allyIds = f.allyIds.filter((id) => id !== otherId);
  const rivalIds = f.rivalIds.filter((id) => id !== otherId);
  if (rel === "ally") allyIds.push(otherId);
  if (rel === "rival") rivalIds.push(otherId);
  return { ...f, allyIds, rivalIds };
}

/** Set (or clear with null) the relation between two factions, both sides. */
export function setFactionRelation(
  data: StoryBibleData,
  aId: string,
  bId: string,
  rel: FactionRelation | null,
): StoryBibleData {
  if (aId === bId) return data;
  const has = (id: string) => data.factions.some((f) => f.id === id);
  if (!has(aId) || !has(bId)) return data;
  if (factionRelation(data, aId, bId) === rel && factionRelation(data, bId, aId) === rel) {
    return data;
  }
  return {
    ...data,
    factions: data.factions.map((f) =>
      f.id === aId ? withRelation(f, bId, rel) : f.id === bId ? withRelation(f, aId, rel) : f,
    ),
  };
}

export function addFactionMember(
  data: StoryBibleData,
  factionId: string,
  characterId: string,
): StoryBibleData {
  if (!data.characters.some((c) => c.id === characterId)) return data;
  const f = data.factions.find((x) => x.id === factionId);
  if (!f || f.memberIds.includes(characterId)) return data;
  return {
    ...data,
    factions: data.factions.map((x) =>
      x.id === factionId ? { ...x, memberIds: [...x.memberIds, characterId] } : x,
    ),
  };
}

export function removeFactionMember(
  data: StoryBibleData,
  factionId: string,
  characterId: string,
): StoryBibleData {
  const f = data.factions.find((x) => x.id === factionId);
  if (!f || !f.memberIds.includes(characterId)) return data;
  return {
    ...data,
    factions: data.factions.map((x) =>
      x.id === factionId ? { ...x, memberIds: x.memberIds.filter((id) => id !== characterId) } : x,
    ),
  };
}

/** Factions a character belongs to (display order). */
export function factionsOfCharacter(data: StoryBibleData, characterId: string): BibleFaction[] {
  return data.factions.filter((f) => f.memberIds.includes(characterId));
}
