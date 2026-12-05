/**
 * One-time World → Factions migration. Before the Factions tab, group names
 * ("Old Guild", "Iron Company") were filed as World location cards whose
 * notes start with "Faction / organization". When a Bible loads, those cards
 * become Faction cards: same id, name, aliases, notes (as description),
 * hide-from-AI and reference image. Idempotent (a migrated Bible has no such
 * World cards left) and lossless (a card is only removed from World once its
 * Faction card exists).
 *
 * Type-only imports from bible/types keep this free of a runtime cycle
 * (parseBibleData calls into here).
 */
import type {
  BibleFaction,
  BibleLocation,
  StoryBibleData,
} from "@/domain/bible/types";
import { groupNameHead } from "@/domain/bibleSync/groupNames";
import { foldName } from "@/domain/bibleSync/names";

/** Legacy World-card label for groups (see bibleSync/groupNames). */
export const LEGACY_FACTION_NOTE = "Faction / organization";

const LEGACY_PREFIX_RE = /^\s*faction\s*\/\s*organi[sz]ation\b\s*(?:[—–:-]\s*)?/i;

/** World card filed as a faction before the Factions tab existed. */
export function isLegacyFactionLocation(loc: Pick<BibleLocation, "notes">): boolean {
  return LEGACY_PREFIX_RE.test(loc.notes ?? "");
}

/** Notes without the legacy "Faction / organization — " label. */
export function stripLegacyFactionNote(notes: string | undefined): string {
  return (notes ?? "").replace(LEGACY_PREFIX_RE, "").trim();
}

/** Head noun → the closest suggested faction type ("" when unknown). */
const TYPE_BY_HEAD: Record<string, string> = {
  guild: "guild",
  guilds: "guild",
  company: "company",
  consortium: "company",
  syndicate: "company",
  cartel: "gang",
  order: "order",
  brotherhood: "order",
  sisterhood: "order",
  fellowship: "order",
  covenant: "church",
  conclave: "church",
  house: "house",
  clan: "house",
  tribe: "house",
  crew: "crew",
  fleet: "crew",
  navy: "government",
  council: "government",
  senate: "government",
  parliament: "government",
  assembly: "government",
  gang: "gang",
  cabal: "gang",
};

export function factionTypeForName(name: string): string {
  const head = groupNameHead(name);
  return head ? (TYPE_BY_HEAD[head] ?? "") : "";
}

export function factionFromLegacyLocation(loc: BibleLocation, id = loc.id): BibleFaction {
  const hidden = (loc.aiHiddenFields ?? []).map((k) => (k === "notes" ? "description" : k));
  const aliases = loc.aliases ?? [];
  return {
    id,
    name: loc.name,
    ...(aliases.length ? { aliases: [...aliases] } : {}),
    type: factionTypeForName(loc.name),
    description: stripLegacyFactionNote(loc.notes),
    goals: "",
    memberIds: [],
    allyIds: [],
    rivalIds: [],
    ...(loc.referenceImageId ? { referenceImageId: loc.referenceImageId } : {}),
    ...(hidden.length ? { aiHiddenFields: [...new Set(hidden)] } : {}),
  };
}

/** Fold a legacy card into an existing same-name faction without losing text. */
function mergeInto(target: BibleFaction, from: BibleFaction): BibleFaction {
  const have = new Set([foldName(target.name), ...(target.aliases ?? []).map(foldName)]);
  const aliases = [...(target.aliases ?? [])];
  for (const a of [from.name, ...(from.aliases ?? [])]) {
    const k = foldName(a);
    if (!k || have.has(k)) continue;
    have.add(k);
    aliases.push(a);
  }
  const cur = target.description.trim();
  const add = from.description.trim();
  const description = !add || cur.includes(add) ? target.description : cur ? `${cur}\n\n${add}` : add;
  const hidden = [...new Set([...(target.aiHiddenFields ?? []), ...(from.aiHiddenFields ?? [])])];
  return {
    ...target,
    ...(aliases.length ? { aliases } : {}),
    type: target.type || from.type,
    description,
    ...(target.referenceImageId || !from.referenceImageId ? {} : { referenceImageId: from.referenceImageId }),
    ...(hidden.length ? { aiHiddenFields: hidden } : {}),
  };
}

/**
 * Move every legacy faction World card into `factions`. Returns the same
 * `data` object (moved 0) when there is nothing to migrate.
 */
export function migrateFactionWorldCards(data: StoryBibleData): {
  data: StoryBibleData;
  moved: number;
} {
  const legacy = data.world.locations.filter(isLegacyFactionLocation);
  if (legacy.length === 0) return { data, moved: 0 };
  const factions = [...(data.factions ?? [])];
  for (const loc of legacy) {
    const key = foldName(loc.name);
    const sameName = key
      ? factions.findIndex(
          (f) => foldName(f.name) === key || (f.aliases ?? []).some((a) => foldName(a) === key),
        )
      : -1;
    if (sameName >= 0) {
      factions[sameName] = mergeInto(factions[sameName]!, factionFromLegacyLocation(loc));
      continue;
    }
    const idTaken = factions.some((f) => f.id === loc.id);
    const id = idTaken ? `fac-${globalThis.crypto.randomUUID()}` : loc.id;
    factions.push(factionFromLegacyLocation(loc, id));
  }
  const moved = new Set(legacy.map((l) => l.id));
  return {
    moved: legacy.length,
    data: {
      ...data,
      factions,
      world: {
        ...data.world,
        locations: data.world.locations.filter((l) => !moved.has(l.id)),
      },
    },
  };
}

/** Cheap check on a raw data_json: does loading it migrate anything? */
export function legacyFactionWorldCardCount(json: string): number {
  try {
    const parsed = JSON.parse(json) as { world?: { locations?: unknown } };
    const locs = parsed?.world?.locations;
    if (!Array.isArray(locs)) return 0;
    return locs.filter(
      (l) =>
        l &&
        typeof l === "object" &&
        typeof (l as { notes?: unknown }).notes === "string" &&
        isLegacyFactionLocation(l as BibleLocation),
    ).length;
  } catch {
    return 0;
  }
}

/** True when stored Bible JSON still has World cards the migration moves. */
export function hasLegacyFactionWorldCards(json: string): boolean {
  return legacyFactionWorldCardCount(json) > 0;
}
