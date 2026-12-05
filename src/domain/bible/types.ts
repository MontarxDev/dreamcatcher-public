import { parseSyncOrigin, type SyncOrigin } from "@/domain/bibleScan/provenance";
import { normalizeProgressions, type BibleProgression } from "./progressions";
import { hideUntilOf, normalizeItemStates, type ItemStateChange } from "./chapterGates";
import { migrateFactionWorldCards } from "@/domain/bible/factionMigration";
import { normalizeStyleProfile, type StyleProfile } from "@/domain/style/profile";

export type CharacterRole =
  | "Protagonist"
  | "Antagonist"
  | "Sidekick"
  | "Mentor"
  | "Love Interest"
  | "Supporting"
  | "Other";

/** Preset roles in display/sort order (excluding Other, which sorts last). */
export const PRESET_CHARACTER_ROLES: Exclude<CharacterRole, "Other">[] = [
  "Protagonist",
  "Antagonist",
  "Love Interest",
  "Mentor",
  "Sidekick",
  "Supporting",
];

/**
 * Main cast roles are always injected when Bible is on (Q5).
 * Supporting / Other / custom roles are mention-gated unless alwaysInclude.
 */
export const MAIN_CAST_ROLES: ReadonlySet<string> = new Set([
  "Protagonist",
  "Antagonist",
  "Love Interest",
  "Mentor",
  "Sidekick",
]);

/** Default alwaysInclude: true for main cast; false for Supporting/Other/imported. */
export function defaultAlwaysIncludeForRole(role: string): boolean {
  return MAIN_CAST_ROLES.has(role.trim());
}

/** True when character should inject without a name/alias mention. */
export function isAlwaysOnCharacter(c: {
  alwaysInclude: boolean;
  role: string;
}): boolean {
  return c.alwaysInclude || MAIN_CAST_ROLES.has(c.role.trim());
}


/** Normalize persisted hide-from-AI field keys (drop empties / non-strings). */
export function normalizeAiHiddenFields(
  raw: unknown,
): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const keys = raw
    .filter((k): k is string => typeof k === "string")
    .map((k) => k.trim())
    .filter(Boolean);
  return keys.length > 0 ? [...new Set(keys)] : undefined;
}

export function isAiFieldHidden(
  fields: string[] | undefined,
  key: string,
): boolean {
  return (fields ?? []).includes(key);
}

export function toggleAiHiddenField(
  fields: string[] | undefined,
  key: string,
): string[] {
  const set = new Set(fields ?? []);
  if (set.has(key)) set.delete(key);
  else set.add(key);
  return [...set];
}

/** Relationship note hide key; general notes use empty targetId → `"rel:"`. */
export function relationshipAiHiddenKey(targetId: string): string {
  return `rel:${targetId}`;
}

export type CharacterRelationship = {
  /** Empty string = general unlinked notes (legacy migrate). */
  targetId: string;
  note: string;
};

export type BibleCharacter = {
  id: string;
  /** Chapter-scoped changes (progressions.ts). */
  progressions?: import("./progressions").BibleProgression[];
  name: string;
  /** Set when the background Bible sync created the card (Undo batch). */
  syncOrigin?: SyncOrigin;
  /** Alternate names / nicknames for entity matching (Analyze, Continuity). */
  aliases?: string[];
  role: CharacterRole | string;
  /** Species / kind (human, elf, dragon, etc.) — used for accurate portraits. */
  species: string;
  /**
   * When true, portraits may use bipedal / anthro / furry body plans.
   * Creature species default to natural anatomy when false.
   */
  humanoidForm: boolean;
  personality: string;
  appearance: string;
  relationshipLinks: CharacterRelationship[];
  alwaysInclude: boolean;
  /** When true, character cannot be moved to the Recycling Bin until unlocked. */
  protected: boolean;
  /** Primary portrait in the project Image Repository. */
  portraitImageId?: string;
  /** All portraits attached to this character (includes primary). */
  portraitImageIds: string[];
  /** @deprecated Migrated into Image Repository; kept only for load-time migration. */
  portraitDataUrl?: string;
  /**
   * Field keys hidden from AI prompts only (still visible in Bible UI).
   * e.g. "personality", "appearance", "rel:<targetId>". Missing/empty = all visible.
   */
  /** Hide from AI prompts until this chapter (document id); see chapterGates. */
  hiddenUntilDocumentId?: string;
  aiHiddenFields?: string[];
};

export type BibleLocation = {
  id: string;
  /** Chapter-scoped changes (progressions.ts). */
  progressions?: import("./progressions").BibleProgression[];
  name: string;
  /** Set when the background Bible sync created the card (Undo batch). */
  syncOrigin?: SyncOrigin;
  /**
   * Alternate names for the place ("the Docks" for "Old Harbor"). Optional:
   * Bibles saved before this field existed load without it (no migration
   * write needed; `migrateLocation` normalizes it when present).
   */
  aliases?: string[];
  notes: string;
  /** Reference into the project Image Repository. */
  referenceImageId?: string;
  /**
   * Field keys hidden from AI prompts only (still visible in Bible UI).
   * v1: "notes". Missing/empty = all visible.
   */
  /** Hide from AI prompts until this chapter (document id); see chapterGates. */
  hiddenUntilDocumentId?: string;
  aiHiddenFields?: string[];
};

/** Type suggestions for Faction cards (the field itself is free text). */
export const FACTION_TYPE_SUGGESTIONS = [
  "guild",
  "company",
  "order",
  "house",
  "crew",
  "government",
  "church",
  "gang",
  "other",
] as const;

/**
 * A group in the story (guild, company, order, noble house, crew…). Members
 * link Character cards; allies / rivals link other Faction cards (kept
 * symmetric by the editor, see factionLinks).
 */
export type BibleFaction = {
  id: string;
  name: string;
  /** Set when the background Bible sync created the card (Undo batch). */
  syncOrigin?: SyncOrigin;
  /** Alternate names ("the Guild"). Omitted when empty. */
  aliases?: string[];
  /** Free text; suggestions in {@link FACTION_TYPE_SUGGESTIONS}. */
  type: string;
  description: string;
  goals: string;
  /** Character card ids. */
  memberIds: string[];
  /** Faction card ids. */
  allyIds: string[];
  /** Faction card ids. */
  rivalIds: string[];
  /** Emblem / reference image in the project Image Repository. */
  referenceImageId?: string;
  /**
   * Field keys hidden from AI prompts only (still visible in Bible UI):
   * "description", "goals". Missing/empty = all visible.
   */
  /** Hide from AI prompts until this chapter (document id); see chapterGates. */
  hiddenUntilDocumentId?: string;
  aiHiddenFields?: string[];
};

export type BibleBeat = {
  id: string;
  title: string;
  /** Optional short summary of what happens in this beat. */
  summary?: string;
};

export type BibleScene = {
  id: string;
  title: string;
  pov: string;
  tense: string;
  location: string;
  beat: string;
};

/** Outline Unlimited-style chapter row (links optional manuscript document). */
export type OutlineChapter = {
  id: string;
  title: string;
  summary: string;
  /** Optional link to a project document id */
  documentId?: string;
  pov: string;
  tense: string;
  /** Plotline ids this chapter advances (plot grid). */
  plotlines?: string[];
  /** Optional scene attributes (collapsed "Details"). */
  goal?: string;
  conflict?: string;
  location?: string;
};

/** A coloured thread through the outline (main plot, romance, mystery…). */
export type Plotline = { id: string; name: string; color: string };

export type BibleItem = {
  id: string;
  name: string;
  aliases?: string[];
  /** Weapon, artifact, tool, and so on. */
  kind: string;
  description: string;
  notes: string;
  /** Item tracker: state by chapter (active / lost / destroyed). */
  states?: ItemStateChange[];
  /** Hide from AI prompts until this chapter (document id); see chapterGates. */
  hiddenUntilDocumentId?: string;
};

export type BibleLore = {
  id: string;
  name: string;
  aliases?: string[];
  summary: string;
  notes: string;
  /** Hide from AI prompts until this chapter (document id); see chapterGates. */
  hiddenUntilDocumentId?: string;
};

export type BibleTrashKind =
  | "character"
  | "location"
  | "faction"
  | "item"
  | "lore"
  | "beat"
  | "scene";

export type BibleTrashItem = {
  id: string;
  kind: BibleTrashKind;
  title: string;
  deletedAt: string;
  payload:
    | BibleCharacter
    | BibleLocation
    | BibleFaction
    | BibleItem
    | BibleLore
    | BibleBeat
    | BibleScene;
  /** Character items: faction ids the card was a member of (restored with it). */
  memberOf?: string[];
};

export type StoryBibleData = {
  overview: {
    braindump: string;
    genre: string;
    subgenre: string;
    styleSample: string;
  };
  characters: BibleCharacter[];
  customCharacterRoles: string[];
  world: {
    locations: BibleLocation[];
    magicRules: string;
    timeline: string;
  };
  /** Groups (Factions tab). Older Bibles load with `[]`. */
  factions: BibleFaction[];
  plot: {
    synopsis: string;
    beats: BibleBeat[];
    scenes: BibleScene[];
    /** Ordered chapter outline (standard). */
    outlineChapters: OutlineChapter[];
    /** Plot grid threads; optional (older Bibles load without). */
    plotlines?: Plotline[];
  };
  keyDetails: string;
  /** Objects the story keeps track of. Older Bibles load with `[]`. */
  items: BibleItem[];
  /** Myths, history, and other lore cards. Older Bibles load with `[]`. */
  lore: BibleLore[];
  /** One Match My Style profile for this project. Null until the writer builds one. */
  styleProfile: StyleProfile | null;
  /** Soft-deleted bible entities (restore or purge from Recycling Bin). */
  trash: BibleTrashItem[];
};

export type StoryBibleRecord = {
  projectId: string;
  enabled: boolean;
  dataJson: string;
  updatedAt: string;
};

export type BibleChiclet = {
  id: string;
  label: string;
  kind:
    | "character"
    | "location"
    /** Faction card (mention-gated: named, or a member named, in context). */
    | "faction"
    /** Item card (mention-gated; carries its tracked state). */
    | "item"
    | "keyDetail"
    | "style"
    | "genre"
    | "world"
    /** Premise / braindump (independent of style sample). */
    | "premise"
    /** World timeline (independent of magic/world rules). */
    | "timeline"
    /** Prior outline chapter used in Chapter Continuity (Q6). */
    | "chapter"
    /** Series prior-book / series timeline (Q10). */
    | "series"
    /** Selection-tool capped lookback (alive bible sync pack). */
    | "lookback"
    /** Unlisted proper names harvested nearby (Task 5 bibleSync). */
    | "unlisted";
  /**
   * `unlisted` only: the harvested names, so History can offer
   * “Add to Bible as Supporting” chips (Task 8).
   */
  names?: { name: string; kind: "character" | "location" | "faction" }[];
};

type LegacyCharacter = {
  id?: string;
  name?: string;
  aliases?: string[];
  role?: string;
  species?: string;
  humanoidForm?: boolean;
  personality?: string;
  appearance?: string;
  voiceSample?: string;
  relationships?: string;
  relationshipLinks?: CharacterRelationship[];
  alwaysInclude?: boolean;
  protected?: boolean;
  portraitImageId?: string;
  portraitImageIds?: string[];
  portraitDataUrl?: string;
  aiHiddenFields?: string[];
};

type LegacyLocation = {
  id?: string;
  name?: string;
  aliases?: unknown;
  notes?: string;
  referenceImageId?: string;
  aiHiddenFields?: string[];
};

export function emptyStoryBibleData(): StoryBibleData {
  return {
    overview: {
      braindump: "",
      genre: "",
      subgenre: "",
      styleSample: "",
    },
    characters: [],
    customCharacterRoles: [],
    world: {
      locations: [],
      magicRules: "",
      timeline: "",
    },
    factions: [],
    plot: {
      synopsis: "",
      beats: [],
      scenes: [],
      outlineChapters: [],
    },
    keyDetails: "",
    items: [],
    lore: [],
    styleProfile: null,
    trash: [],
  };
}

export function isPresetCharacterRole(role: string): boolean {
  return (
    PRESET_CHARACTER_ROLES.includes(
      role as Exclude<CharacterRole, "Other">,
    ) || role === "Other"
  );
}

export function migrateCharacter(raw: LegacyCharacter): BibleCharacter {
  const links: CharacterRelationship[] =
    raw.relationshipLinks && Array.isArray(raw.relationshipLinks)
      ? raw.relationshipLinks.map((l) => ({
          targetId: l.targetId ?? "",
          note: l.note ?? "",
        }))
      : [];

  if (
    links.length === 0 &&
    typeof raw.relationships === "string" &&
    raw.relationships.trim()
  ) {
    links.push({ targetId: "", note: raw.relationships.trim() });
  }

  const species = raw.species ?? "";
  const speciesImplies =
    /\b(humanoid|anthropomorphic|anthro|furry|human\s*hybrid|human[- ]?like)\b/i.test(
      species,
    );
  const humanoidForm =
    raw.humanoidForm ?? (speciesImplies ? true : false);

  const primary = raw.portraitImageId || undefined;
  let portraitImageIds: string[] = Array.isArray(raw.portraitImageIds)
    ? [...new Set(raw.portraitImageIds.filter(Boolean))]
    : [];
  if (primary && !portraitImageIds.includes(primary)) {
    portraitImageIds = [primary, ...portraitImageIds];
  } else if (primary && portraitImageIds[0] !== primary) {
    portraitImageIds = [
      primary,
      ...portraitImageIds.filter((id) => id !== primary),
    ];
  }

  const aliases = Array.isArray(raw.aliases)
    ? raw.aliases.map((a) => String(a).trim()).filter(Boolean)
    : [];

  const role = raw.role || "Supporting";
  const aiHiddenFields = normalizeAiHiddenFields(raw.aiHiddenFields);
  return {
    id: raw.id || newId("char"),
    name: raw.name ?? "",
    aliases,
    role,
    species,
    humanoidForm,
    personality: raw.personality ?? "",
    appearance: raw.appearance ?? "",
    relationshipLinks: links,
    alwaysInclude:
      raw.alwaysInclude ?? defaultAlwaysIncludeForRole(role),
    protected: raw.protected ?? false,
    portraitImageId: primary,
    portraitImageIds,
    portraitDataUrl: raw.portraitDataUrl || undefined,
    ...(aiHiddenFields ? { aiHiddenFields } : {}),
    ...progressionsOf(raw),
    ...originOf(raw),
    ...hideUntilOf(raw),
  };
}

export const PLOTLINE_COLORS = ["#7c5cd6", "#d6609a", "#3e9b8f", "#d08a2c", "#4f7fd1", "#8a9a3a"];

function normalizePlotlines(raw: unknown): { plotlines?: Plotline[] } {
  if (!Array.isArray(raw)) return {};
  const list = raw
    .filter((p): p is Record<string, unknown> => !!p && typeof p === "object" && typeof (p as { id?: unknown }).id === "string")
    .map((p, i) => ({
      id: p.id as string,
      name: typeof p.name === "string" ? p.name : "",
      color: typeof p.color === "string" ? p.color : PLOTLINE_COLORS[i % PLOTLINE_COLORS.length]!,
    }));
  return list.length ? { plotlines: list } : {};
}

function progressionsOf(raw: unknown): { progressions?: BibleProgression[] } {
  const p = normalizeProgressions((raw as { progressions?: unknown } | null)?.progressions);
  return p ? { progressions: p } : {};
}

/** Keep a valid background-sync provenance stamp through load/migrate. */
function originOf(raw: unknown): { syncOrigin?: SyncOrigin } {
  const origin = parseSyncOrigin((raw as { syncOrigin?: unknown } | null)?.syncOrigin);
  return origin ? { syncOrigin: origin } : {};
}

/** Trimmed, non-empty, case-insensitively deduped alias list. */
export function normalizeAliasList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const a of raw) {
    const t = String(a ?? "").trim();
    const k = t.toLowerCase();
    if (!t || seen.has(k)) continue;
    seen.add(k);
    out.push(t);
  }
  return out;
}

export function migrateLocation(raw: LegacyLocation): BibleLocation {
  const aiHiddenFields = normalizeAiHiddenFields(raw.aiHiddenFields);
  const aliases = normalizeAliasList(raw.aliases);
  return {
    id: raw.id || newId("loc"),
    name: raw.name ?? "",
    ...(aliases.length ? { aliases } : {}),
    notes: raw.notes ?? "",
    referenceImageId: raw.referenceImageId || undefined,
    ...(aiHiddenFields ? { aiHiddenFields } : {}),
    ...progressionsOf(raw),
    ...originOf(raw),
    ...hideUntilOf(raw),
  };
}

export function collectCustomCharacterRoles(
  characters: BibleCharacter[],
  existing: string[] = [],
): string[] {
  const set = new Set(
    existing.map((r) => r.trim()).filter((r) => r && !isPresetCharacterRole(r)),
  );
  for (const c of characters) {
    const role = c.role.trim();
    if (role && !isPresetCharacterRole(role)) set.add(role);
  }
  return [...set].sort((a, b) => a.localeCompare(b));
}

const BIBLE_EXPORT_KEYS = [
  "overview",
  "characters",
  "world",
  "factions",
  "plot",
  "keyDetails",
] as const;

/**
 * True when `json` parses to an object that looks like a Story Bible export
 * (at least one known top-level section). Import checks this first, so a
 * wrong file can never replace the Bible with an empty one.
 */
export function looksLikeBibleJson(json: string): boolean {
  try {
    const v: unknown = JSON.parse(json);
    if (!v || typeof v !== "object" || Array.isArray(v)) return false;
    return BIBLE_EXPORT_KEYS.some((k) => k in (v as Record<string, unknown>));
  } catch {
    return false;
  }
}

export function parseBibleData(json: string): StoryBibleData {
  try {
    const parsed = JSON.parse(json) as Partial<StoryBibleData> & {
      characters?: LegacyCharacter[];
    };
    const empty = emptyStoryBibleData();
    const characters = (parsed.characters ?? []).map(migrateCharacter);
    const customCharacterRoles = collectCustomCharacterRoles(
      characters,
      parsed.customCharacterRoles ?? [],
    );
    const locations = (
      (parsed.world?.locations as LegacyLocation[] | undefined) ?? []
    ).map(migrateLocation);
    const factions = normalizeFactions(
      (parsed as { factions?: unknown }).factions,
    );
    const trash = Array.isArray(parsed.trash)
      ? (parsed.trash as BibleTrashItem[]).filter(
          (t) => t && typeof t.id === "string" && typeof t.kind === "string",
        )
      : [];
    const items = normalizeNamedCards(
      (parsed as { items?: unknown }).items,
      migrateItem,
    );
    const lore = normalizeNamedCards(
      (parsed as { lore?: unknown }).lore,
      migrateLore,
    );

    const base: StoryBibleData = {
      overview: { ...empty.overview, ...parsed.overview },
      characters,
      customCharacterRoles,
      world: {
        ...empty.world,
        ...parsed.world,
        locations,
      },
      factions,
      plot: {
        ...empty.plot,
        ...parsed.plot,
        beats: (parsed.plot?.beats ?? []).map((b) => ({
          id: b.id || newId("beat"),
          title: b.title ?? "",
          summary: typeof b.summary === "string" ? b.summary : "",
        })),
        scenes: parsed.plot?.scenes ?? [],
        outlineChapters: Array.isArray(
          (parsed.plot as { outlineChapters?: OutlineChapter[] } | undefined)
            ?.outlineChapters,
        )
          ? (
              (parsed.plot as { outlineChapters: OutlineChapter[] })
                .outlineChapters ?? []
            ).map((c) => ({
              id: c.id || newId("och"),
              title: c.title ?? "",
              summary: c.summary ?? "",
              documentId: c.documentId || undefined,
              pov: c.pov ?? "",
              tense: c.tense ?? "Past",
              ...(Array.isArray(c.plotlines) && c.plotlines.length
                ? { plotlines: c.plotlines.filter((x) => typeof x === "string") }
                : {}),
              ...(typeof c.goal === "string" && c.goal ? { goal: c.goal } : {}),
              ...(typeof c.conflict === "string" && c.conflict ? { conflict: c.conflict } : {}),
              ...(typeof c.location === "string" && c.location ? { location: c.location } : {}),
            }))
          : [],
        ...normalizePlotlines((parsed.plot as { plotlines?: unknown } | undefined)?.plotlines),
      },
      keyDetails: parsed.keyDetails ?? "",
      items,
      lore,
      styleProfile: normalizeStyleProfile(
        (parsed as { styleProfile?: unknown }).styleProfile,
      ),
      trash,
    };
    // One-time World → Factions migration (idempotent), then drop links
    // that point at cards which no longer exist.
    return pruneFactionLinks(migrateFactionWorldCards(base).data);
  } catch {
    return emptyStoryBibleData();
  }
}

/** Normalize one persisted faction; null when it isn't a usable card. */
export function migrateFaction(raw: unknown): BibleFaction | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.name !== "string") return null;
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const ids = (v: unknown) =>
    Array.isArray(v)
      ? [...new Set(v.filter((x): x is string => typeof x === "string" && x.trim() !== ""))]
      : [];
  const aliases = normalizeAliasList(o.aliases);
  const aiHiddenFields = normalizeAiHiddenFields(o.aiHiddenFields);
  const referenceImageId = str(o.referenceImageId) || undefined;
  return {
    id: str(o.id) || newId("fac"),
    name: o.name,
    ...(aliases.length ? { aliases } : {}),
    type: str(o.type),
    description: str(o.description),
    goals: str(o.goals),
    memberIds: ids(o.memberIds),
    allyIds: ids(o.allyIds),
    rivalIds: ids(o.rivalIds),
    ...(referenceImageId ? { referenceImageId } : {}),
    ...(aiHiddenFields ? { aiHiddenFields } : {}),
    ...originOf(raw),
    ...hideUntilOf(raw),
  };
}

function migrateItem(raw: unknown): BibleItem | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.name !== "string") return null;
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const aliases = normalizeAliasList(o.aliases);
  return {
    id: str(o.id) || newId("item"),
    name: o.name,
    ...(aliases.length ? { aliases } : {}),
    kind: str(o.kind),
    description: str(o.description),
    notes: str(o.notes),
    ...normalizeItemStates(raw),
    ...hideUntilOf(raw),
  };
}

function migrateLore(raw: unknown): BibleLore | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.name !== "string") return null;
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const aliases = normalizeAliasList(o.aliases);
  return {
    id: str(o.id) || newId("lore"),
    name: o.name,
    ...(aliases.length ? { aliases } : {}),
    summary: str(o.summary),
    notes: str(o.notes),
    ...hideUntilOf(raw),
  };
}

function normalizeNamedCards<T extends { id: string }>(
  raw: unknown,
  migrate: (row: unknown) => T | null,
): T[] {
  if (!Array.isArray(raw)) return [];
  const out: T[] = [];
  const seen = new Set<string>();
  for (const row of raw) {
    const card = migrate(row);
    if (!card || seen.has(card.id)) continue;
    seen.add(card.id);
    out.push(card);
  }
  return out;
}

function normalizeFactions(raw: unknown): BibleFaction[] {
  if (!Array.isArray(raw)) return [];
  const out: BibleFaction[] = [];
  const seen = new Set<string>();
  for (const r of raw) {
    const f = migrateFaction(r);
    if (!f || seen.has(f.id)) continue;
    seen.add(f.id);
    out.push(f);
  }
  return out;
}

/**
 * Members must be existing Character cards, allies / rivals other existing
 * Faction cards (never itself). A faction that is both ally and rival keeps
 * the ally link. Cards are returned unchanged (same object) when clean.
 */
export function pruneFactionLinks(data: StoryBibleData): StoryBibleData {
  const charIds = new Set(data.characters.map((c) => c.id));
  const facIds = new Set(data.factions.map((f) => f.id));
  let changed = false;
  const factions = data.factions.map((f) => {
    const memberIds = f.memberIds.filter((id) => charIds.has(id));
    const allyIds = f.allyIds.filter((id) => id !== f.id && facIds.has(id));
    const rivalIds = f.rivalIds.filter(
      (id) => id !== f.id && facIds.has(id) && !allyIds.includes(id),
    );
    if (
      memberIds.length === f.memberIds.length &&
      allyIds.length === f.allyIds.length &&
      rivalIds.length === f.rivalIds.length
    ) {
      return f;
    }
    changed = true;
    return { ...f, memberIds, allyIds, rivalIds };
  });
  return changed ? { ...data, factions } : data;
}

export function newEmptyFaction(patch: Partial<BibleFaction> = {}): BibleFaction {
  return {
    id: newId("fac"),
    name: "New Faction",
    type: "",
    description: "",
    goals: "",
    memberIds: [],
    allyIds: [],
    rivalIds: [],
    ...patch,
  };
}

export function newId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`;
}

export function newEmptyCharacter(
  patch: Partial<BibleCharacter> = {},
): BibleCharacter {
  const role = patch.role ?? "Supporting";
  return {
    id: newId("char"),
    name: "New Character",
    aliases: [],
    role,
    species: "",
    humanoidForm: false,
    personality: "",
    appearance: "",
    relationshipLinks: [],
    alwaysInclude: defaultAlwaysIncludeForRole(String(role)),
    protected: false,
    portraitImageIds: [],
    ...patch,
  };
}
