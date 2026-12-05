/**
 * Find & Replace alias expansion: when the find term is exactly a Story
 * Bible character, location or faction name/alias, list that entry's other names so
 * the search can include them ("Also match aliases (N)").
 *
 * Identity uses the shared Bible name index (`NameIndex.exact`: folded —
 * case, accents, apostrophe/hyphen variants, whitespace), the same lookup
 * Bible sync / Analyze use. Names shorter than 2 characters are ignored, as
 * in mention matching. A titled character name also answers to its
 * derived title-free form ("Captain Hook" ↔ "Hook"), as elsewhere in the app.
 */

import {
  foldName,
  NameIndex,
  titleFreeVariant,
  type KnownEntry,
  type KnownNameSource,
} from "@/domain/bibleSync/names";

export type AliasExpansionSource = {
  characters: ReadonlyArray<{ id: string; name: string; aliases?: string[] }>;
  world: {
    locations: ReadonlyArray<{ id: string; name: string; aliases?: string[] }>;
  };
  factions?: ReadonlyArray<{ id: string; name: string; aliases?: string[] }>;
};

export type AliasExpansion = {
  entity: "character" | "location" | "faction";
  id: string;
  /** The entry's primary name. */
  name: string;
  /** Other names of the entry (name + aliases minus the typed term), as written. */
  extraTerms: string[];
};

const MIN_NAME_LEN = 2;

/**
 * Derived title-free aliases (unified title rule, PR #41): "Hook" for
 * "Captain Hook". Like the hover/prompt/underline lookups, a bare form is
 * only derived from character names, never stored, and dropped when two
 * cards share it ("Mr. Hale" / "Mrs. Hale") or an explicit name/alias
 * already owns it. Returns folded bare key → { id, bare } for the unique ones.
 */
function derivedBareAliases(
  bible: AliasExpansionSource,
  explicit: NameIndex,
): Map<string, { id: string; bare: string }> {
  const byKey = new Map<string, Array<{ id: string; bare: string }>>();
  for (const c of bible.characters) {
    const bare = titleFreeVariant(c.name);
    if (!bare) continue;
    const key = foldName(bare);
    const list = byKey.get(key) ?? [];
    if (!list.some((e) => e.id === c.id)) list.push({ id: c.id, bare });
    byKey.set(key, list);
  }
  const out = new Map<string, { id: string; bare: string }>();
  for (const [key, list] of byKey) {
    if (list.length !== 1) continue;
    const owners = explicit.exact(key);
    // Owned by another entry's explicit name/alias → not this card's.
    if (owners.some((o) => o.id !== list[0]!.id)) continue;
    out.set(key, list[0]!);
  }
  return out;
}

/**
 * Resolve the Bible entry the find term names. Null when the term is not an
 * exact name/alias (stored, or a character's derived title-free form), names
 * two different entries (ambiguous), or the entry has no other usable names.
 */
export function resolveAliasExpansion(
  bible: AliasExpansionSource,
  term: string,
): AliasExpansion | null {
  const key = foldName(term);
  if (key.length < MIN_NAME_LEN) return null;

  const source: KnownNameSource = {
    characters: bible.characters.map((c) => ({ id: c.id, name: c.name, aliases: c.aliases })),
    locations: bible.world.locations.map((l) => ({ id: l.id, name: l.name, aliases: l.aliases })),
    factions: (bible.factions ?? []).map((f) => ({ id: f.id, name: f.name, aliases: f.aliases })),
  };
  const explicit = new NameIndex([source]);
  const derived = derivedBareAliases(bible, explicit);

  let hit: KnownEntry;
  const hits = explicit.exact(term);
  if (hits.length > 1) return null;
  if (hits.length === 1) {
    hit = hits[0]!;
  } else {
    const bare = derived.get(key);
    if (!bare) return null;
    hit = { entity: "character", id: bare.id };
  }

  const entry =
    hit.entity === "character"
      ? bible.characters.find((c) => c.id === hit.id)
      : hit.entity === "faction"
        ? bible.factions?.find((f) => f.id === hit.id)
        : bible.world.locations.find((l) => l.id === hit.id);
  if (!entry) return null;

  const names = [entry.name, ...(entry.aliases ?? [])];
  if (hit.entity === "character") {
    for (const d of derived.values()) if (d.id === hit.id) names.push(d.bare);
  }
  const seen = new Set<string>([key]);
  const extraTerms: string[] = [];
  for (const raw of names) {
    const name = (raw ?? "").trim();
    const k = foldName(name);
    if (k.length < MIN_NAME_LEN || seen.has(k)) continue;
    seen.add(k);
    extraTerms.push(name);
  }
  if (extraTerms.length === 0) return null;
  return { entity: hit.entity, id: hit.id, name: entry.name.trim(), extraTerms };
}

/**
 * {@link resolveAliasExpansion} gated like Find & Replace uses it: literal
 * mode only, and only with the active project's loaded Bible.
 */
export function resolveFindAliasExpansion(input: {
  query: string;
  useRegex: boolean;
  activeProjectId: string | null;
  bibleProjectId: string | null;
  bible: AliasExpansionSource;
}): AliasExpansion | null {
  if (input.useRegex) return null;
  if (!input.activeProjectId || input.bibleProjectId !== input.activeProjectId) {
    return null;
  }
  return resolveAliasExpansion(input.bible, input.query.trim());
}
