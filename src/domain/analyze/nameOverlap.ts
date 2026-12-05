/**
 * Analyze ↔ bibleSync name unification: overlap lookups over the shared
 * `NameIndex` (folded names, aliases, token fragments, per-kind place-head
 * rule), so Analyze proposes merges instead of duplicate cards
 * ("Mara" vs "Mara Voss").
 */
import { buildNameIndex } from "@/domain/bibleSync/applyPolicy";
import {
  NameIndex,
  isDistinctPlace,
  nameTokens,
  splitLeadingTitle,
  titlesConflict,
  type KnownEntry,
  type KnownNameSource,
} from "@/domain/bibleSync/names";
import type { MergeTarget } from "@/domain/analyze/types";
import { matchName, type NameMatchCandidate } from "@/domain/analyze/normalizeName";
import type { StoryBibleData } from "@/domain/bible/types";

export type OverlapEntity = KnownEntry["entity"];

export function bibleOverlapIndex(data: StoryBibleData): NameIndex {
  return buildNameIndex(data);
}

function cardName(data: StoryBibleData, entity: OverlapEntity, id: string): string | null {
  if (entity === "character") return data.characters.find((c) => c.id === id)?.name ?? null;
  if (entity === "faction") return (data.factions ?? []).find((f) => f.id === id)?.name ?? null;
  return data.world.locations.find((l) => l.id === id)?.name ?? null;
}

/** Existing same-kind cards whose name/alias overlaps `name` (exact, fragment, superset). */
export function overlappingCards(
  index: NameIndex,
  data: StoryBibleData,
  name: string,
  entity: OverlapEntity,
): MergeTarget[] {
  const out: MergeTarget[] = [];
  for (const hit of index.collisions(name, entity)) {
    if (hit.entity !== entity || out.some((o) => o.id === hit.id)) continue;
    const n = cardName(data, entity, hit.id);
    // "Ashfall Mill" is a place in Ashfall, not another name for it.
    if (n && entity === "location" && isDistinctPlace(name, n)) continue;
    if (n) out.push({ id: hit.id, name: n });
  }
  return out;
}

/** Series Codex entry names overlapping `name` (same kind). */
export function codexOverlaps(
  series: KnownNameSource | null | undefined,
  name: string,
  entity: OverlapEntity,
): string[] {
  if (!series) return [];
  const idx = new NameIndex([series]);
  const list =
    entity === "character"
      ? series.characters
      : entity === "faction"
        ? (series.factions ?? [])
        : series.locations;
  const out: string[] = [];
  for (const hit of idx.collisions(name, entity)) {
    if (hit.entity !== entity) continue;
    const n = list.find((e) => e.id === hit.id)?.name;
    if (n && !out.includes(n)) out.push(n);
  }
  return out;
}

function strictSubset(a: Set<string>, b: Set<string>): boolean {
  if (a.size === 0 || a.size >= b.size) return false;
  for (const t of a) if (!b.has(t)) return false;
  return true;
}

/**
 * Same-batch fuller names that contain `name` as a strict token subset
 * ("Mara" ⊂ "Mara Voss"), maximal ones only. Place-headed supersets of a
 * person are skipped by the caller passing same-kind names only.
 */
export function pendingSupersets(name: string, others: string[]): string[] {
  const t = nameTokens(name);
  const bare = splitLeadingTitle(name) === null;
  const sameTokens = (o: Set<string>) => o.size === t.size && [...t].every((x) => o.has(x));
  const supers = others.filter((o) => {
    if (titlesConflict(name, o)) return false;
    const to = nameTokens(o);
    // Unified title rule: bare "Hook" → titled "Captain Hook" (one way only).
    if (bare && splitLeadingTitle(o) !== null && sameTokens(to)) return true;
    return strictSubset(t, to);
  });
  return supers.filter(
    (o) => !supers.some((p) => p !== o && strictSubset(nameTokens(o), nameTokens(p))),
  );
}

const LEADING_THE_RE = /^the\s+/i;

/**
 * Faction name / alias match that ignores a leading "the" on either side
 * ("the Iron Company" = "Iron Company"); groups are usually written with it.
 */
export function matchFactionName<T extends NameMatchCandidate>(
  query: string,
  candidates: T[],
): T | null {
  const direct = matchName(query, candidates);
  if (direct) return direct as T;
  const bare = (s: string) => s.trim().replace(LEADING_THE_RE, "");
  const q = bare(query);
  if (!q) return null;
  const stripped = candidates.map((c) => ({
    ...c,
    name: bare(c.name),
    aliases: (c.aliases ?? []).map(bare),
  }));
  const hit = matchName(q, stripped);
  return hit ? (candidates.find((c) => c.id === hit.id) ?? null) : null;
}
