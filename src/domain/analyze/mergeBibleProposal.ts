import {
  fillOrAppend,
  matchName,
  normalizeName,
  textContains,
} from "@/domain/analyze/normalizeName";
import type {
  BeatPayload,
  CharacterPayload,
  FactionPayload,
  KeyDetailPayload,
  LocationPayload,
  MergeFields,
  OverviewFieldPayload,
  ProposalRow,
  ScenePayload,
  WorldFieldPayload,
} from "@/domain/analyze/types";
import { matchFactionName } from "@/domain/analyze/nameOverlap";
import { buildNameIndex } from "@/domain/bibleSync/applyPolicy";
import { isDistinctPlace } from "@/domain/bibleSync/names";
import {
  addRelationshipLink,
  sanitizeRelationshipLinks,
  updateRelationshipNote,
} from "@/domain/bible/relationshipLinks";
import {
  emptyStoryBibleData,
  isPresetCharacterRole,
  newEmptyCharacter,
  newEmptyFaction,
  newId,
  type BibleBeat,
  type BibleCharacter,
  type BibleFaction,
  type BibleLocation,
  type BibleScene,
  type StoryBibleData,
} from "@/domain/bible/types";

function cloneBible(data: StoryBibleData): StoryBibleData {
  return structuredClone(data);
}

function charCandidates(chars: BibleCharacter[]) {
  return chars.map((c) => ({
    id: c.id,
    name: c.name,
    aliases: c.aliases ?? [],
  }));
}

function locCandidates(locs: BibleLocation[]) {
  return locs.map((l) => ({ id: l.id, name: l.name, aliases: l.aliases ?? [] }));
}

function factionCandidates(list: BibleFaction[] | undefined) {
  return (list ?? []).map((f) => ({ id: f.id, name: f.name, aliases: f.aliases ?? [] }));
}

/** Add `name` as an alias unless it already is the card's name or an alias. */
function addAlias(card: { name: string; aliases?: string[] }, name: string): void {
  const t = name.trim();
  if (!t) return;
  const k = normalizeName(t);
  if (normalizeName(card.name) === k) return;
  const list = card.aliases ?? [];
  if (list.some((a) => normalizeName(a) === k)) return;
  card.aliases = [...list, t];
}

type MergeResolution = {
  /** Existing card id to update, or null → create. */
  id: string | null;
  /** The proposal name should be recorded as an alias of the target. */
  asAlias: boolean;
};

/**
 * Where a character / location proposal lands (shared bibleSync name index):
 * - `mergeInto` with an id → that card (if it still exists), as an alias;
 * - `mergeInto` with a same-batch name (`id: ""`) → the card now holding it;
 * - `mergeInto: null` with candidates → user chose "keep as new" (only an
 *   exact name/alias match is reused);
 * - otherwise exact/alias/fuzzy match, then — if the Bible changed since the
 *   proposal — a single same-kind fragment/overlap collision, as an alias.
 */
function resolveMergeTarget(
  data: StoryBibleData,
  entity: "character" | "location" | "faction",
  payload: { name: string; aliases?: string[] } & MergeFields,
): MergeResolution {
  const cands =
    entity === "character"
      ? charCandidates(data.characters)
      : entity === "faction"
        ? factionCandidates(data.factions)
        : locCandidates(data.world.locations);
  const exists = (id: string) => cands.some((c) => c.id === id);
  const mi = payload.mergeInto;
  if (mi && mi.id && exists(mi.id)) return { id: mi.id, asAlias: true };
  if (mi && !mi.id) {
    const held = matchName(mi.name, cands);
    if (held) return { id: held.id, asAlias: true };
  }
  const find = entity === "faction" ? matchFactionName : matchName;
  let match = find(payload.name, cands);
  if (!match) {
    for (const a of payload.aliases ?? []) {
      match = find(a, cands);
      if (match) break;
    }
  }
  if (match) return { id: match.id, asAlias: false };
  const keepNew = mi === null && (payload.mergeCandidates?.length ?? 0) > 0;
  if (keepNew) return { id: null, asAlias: false };
  const hits = buildNameIndex(data)
    .collisions(payload.name, entity)
    .filter((h) => h.entity === entity)
    .filter((h) => {
      if (entity !== "location") return true;
      const n = data.world.locations.find((l) => l.id === h.id)?.name ?? "";
      return !isDistinctPlace(payload.name, n);
    });
  const ids = [...new Set(hits.map((h) => h.id))];
  if (ids.length === 1) return { id: ids[0]!, asAlias: true };
  return { id: null, asAlias: false };
}

function applyOverviewField(
  data: StoryBibleData,
  field: string,
  value: string,
): void {
  const v = value.trim();
  if (!v) return;
  switch (field) {
    case "styleSample":
      if (!data.overview.styleSample.trim()) data.overview.styleSample = v;
      break;
    case "genre":
      if (!data.overview.genre.trim()) data.overview.genre = v;
      break;
    case "subgenre":
      if (!data.overview.subgenre.trim()) data.overview.subgenre = v;
      break;
    case "braindump":
      data.overview.braindump = fillOrAppend(data.overview.braindump, v);
      break;
    case "synopsis":
      data.plot.synopsis = fillOrAppend(data.plot.synopsis, v);
      break;
    default:
      break;
  }
}

function applyWorldField(
  data: StoryBibleData,
  field: string,
  value: string,
): void {
  const v = value.trim();
  if (!v) return;
  if (field === "magicRules") {
    data.world.magicRules = fillOrAppend(data.world.magicRules, v);
  } else if (field === "timeline") {
    data.world.timeline = fillOrAppend(data.world.timeline, v);
  }
}

function ensureCustomRole(data: StoryBibleData, role: string): void {
  const r = role.trim();
  if (!r || isPresetCharacterRole(r)) return;
  if (!data.customCharacterRoles.some((x) => normalizeName(x) === normalizeName(r))) {
    data.customCharacterRoles = [...data.customCharacterRoles, r];
  }
}

function upsertCharacter(data: StoryBibleData, payload: CharacterPayload): void {
  if (!payload.name.trim()) return;
  const aliases = payload.aliases ?? [];
  const target = resolveMergeTarget(data, "character", payload);
  const match = target.id ? { id: target.id } : null;

  let char: BibleCharacter;
  if (match) {
    char = data.characters.find((c) => c.id === match.id)!;
    if (target.asAlias) addAlias(char, payload.name);
  } else {
    char = newEmptyCharacter({
      name: payload.name.trim(),
      role: payload.role || "Other",
      alwaysInclude: false,
      protected: false,
      aliases: [...aliases.map((a) => a.trim()).filter(Boolean)],
    });
    data.characters.push(char);
  }

  ensureCustomRole(data, payload.role || char.role);
  if (payload.role.trim() && !char.role.trim()) char.role = payload.role.trim();
  else if (payload.role.trim() && char.role === "Supporting" && match === null) {
    char.role = payload.role.trim();
  } else if (payload.role.trim() && !match) {
    char.role = payload.role.trim();
  } else if (payload.role.trim() && match && (!char.role.trim() || char.role === "Other")) {
    char.role = payload.role.trim();
  }

  if (!char.aliases) char.aliases = [];
  for (const a of aliases) {
    const t = a.trim();
    if (!t) continue;
    if (!char.aliases.some((x) => normalizeName(x) === normalizeName(t))) {
      char.aliases.push(t);
    }
  }

  if (!char.species.trim() && payload.species.trim()) {
    char.species = payload.species.trim();
  }
  if (payload.humanoidForm !== null && payload.humanoidForm !== undefined) {
    // only set when creating or still default false with empty species? Plan: null = leave
    // On create we already set from newEmptyCharacter; allow set if creating (no match)
    if (!match) char.humanoidForm = payload.humanoidForm;
  }
  char.personality = fillOrAppend(char.personality, payload.personality);
  char.appearance = fillOrAppend(char.appearance, payload.appearance);

  // Stash pending relationships on a temp field via name — resolved in second pass
  (char as BibleCharacter & { _pendingRels?: CharacterPayload["relationships"] })._pendingRels =
    [
      ...((char as BibleCharacter & { _pendingRels?: CharacterPayload["relationships"] })
        ._pendingRels ?? []),
      ...payload.relationships,
    ];
}

/** Relationship target: name/alias/fuzzy match, else a unique fragment match ("Voss"). */
function relationshipTarget(
  data: StoryBibleData,
  cands: ReturnType<typeof charCandidates>,
  index: ReturnType<typeof buildNameIndex>,
  name: string,
): { id: string } | null {
  const m = matchName(name, cands);
  if (m) return m;
  const ids = [
    ...new Set(
      index
        .collisions(name, "character")
        .filter((h) => h.entity === "character")
        .map((h) => h.id),
    ),
  ];
  return ids.length === 1 && data.characters.some((c) => c.id === ids[0]) ? { id: ids[0]! } : null;
}

function resolveRelationships(data: StoryBibleData): void {
  const cands = charCandidates(data.characters);
  const index = buildNameIndex(data);
  for (const char of data.characters) {
    const pending = (
      char as BibleCharacter & { _pendingRels?: CharacterPayload["relationships"] }
    )._pendingRels;
    if (!pending?.length) continue;
    let links = [...char.relationshipLinks];
    for (const r of pending) {
      if (!r.targetName.trim()) continue;
      const target = relationshipTarget(data, cands, index, r.targetName);
      if (!target || target.id === char.id) continue;
      links = addRelationshipLink(links, target.id);
      if (r.note.trim()) {
        const existing = links.find((l) => l.targetId === target.id);
        const note = existing?.note ?? "";
        const next = fillOrAppend(note, r.note);
        links = updateRelationshipNote(links, target.id, next);
      }
    }
    char.relationshipLinks = sanitizeRelationshipLinks(links);
    delete (char as BibleCharacter & { _pendingRels?: unknown })._pendingRels;
  }
}

function upsertLocation(data: StoryBibleData, payload: LocationPayload): void {
  if (!payload.name.trim()) return;
  const target = resolveMergeTarget(data, "location", payload);
  if (target.id) {
    const loc = data.world.locations.find((l) => l.id === target.id)!;
    if (target.asAlias) addAlias(loc, payload.name);
    loc.notes = fillOrAppend(loc.notes, payload.notes);
  } else {
    data.world.locations.push({
      id: newId("loc"),
      name: payload.name.trim(),
      notes: payload.notes.trim(),
    });
  }
}

/** Faction member names waiting for the character pass (same-batch creates). */
const pendingMembers = new WeakMap<BibleFaction, string[]>();

function upsertFaction(data: StoryBibleData, payload: FactionPayload): void {
  if (!payload.name.trim()) return;
  const aliases = (payload.aliases ?? []).map((a) => a.trim()).filter(Boolean);
  const target = resolveMergeTarget(data, "faction", payload);
  let faction: BibleFaction;
  if (target.id) {
    faction = data.factions.find((f) => f.id === target.id)!;
    if (target.asAlias) addAlias(faction, payload.name);
    for (const a of aliases) addAlias(faction, a);
    if (!faction.type.trim() && payload.type.trim()) faction.type = payload.type.trim();
    faction.description = fillOrAppend(faction.description, payload.notes);
  } else {
    faction = newEmptyFaction({
      name: payload.name.trim(),
      type: payload.type.trim(),
      description: payload.notes.trim(),
    });
    for (const a of aliases) addAlias(faction, a);
    data.factions = [...(data.factions ?? []), faction];
  }
  pendingMembers.set(faction, [...(pendingMembers.get(faction) ?? []), ...(payload.members ?? [])]);
}

/** Link faction member names to Character cards (name / alias / unique fragment). */
function resolveFactionMembers(data: StoryBibleData): void {
  const cands = charCandidates(data.characters);
  const index = buildNameIndex(data);
  for (const f of data.factions ?? []) {
    const names = pendingMembers.get(f);
    if (!names?.length) continue;
    pendingMembers.delete(f);
    for (const n of names) {
      if (!n.trim()) continue;
      const target = relationshipTarget(data, cands, index, n);
      if (target && !f.memberIds.includes(target.id)) f.memberIds.push(target.id);
    }
  }
}

function upsertBeat(data: StoryBibleData, payload: BeatPayload): void {
  if (!payload.title.trim()) return;
  const match = matchName(
    payload.title,
    data.plot.beats.map((b) => ({ id: b.id, name: b.title })),
  );
  const summary = (payload.summary ?? "").trim();
  if (!match) {
    const beat: BibleBeat = {
      id: newId("beat"),
      title: payload.title.trim(),
      summary,
    };
    data.plot.beats.push(beat);
    return;
  }
  const beat = data.plot.beats.find((b) => b.id === match.id);
  if (beat && summary) {
    beat.summary = fillOrAppend(beat.summary ?? "", summary);
  }
}

function upsertScene(data: StoryBibleData, payload: ScenePayload): void {
  if (!payload.title.trim()) return;
  const match = matchName(
    payload.title,
    data.plot.scenes.map((s) => ({ id: s.id, name: s.title })),
  );
  if (match) {
    const scene = data.plot.scenes.find((s) => s.id === match.id)!;
    if (!scene.pov.trim() && payload.pov.trim()) scene.pov = payload.pov.trim();
    if (!scene.tense.trim() && payload.tense.trim()) scene.tense = payload.tense.trim();
    if (!scene.location.trim() && payload.location.trim()) {
      scene.location = payload.location.trim();
    }
    if (!scene.beat.trim() && payload.beat.trim()) scene.beat = payload.beat.trim();
  } else {
    const scene: BibleScene = {
      id: newId("scene"),
      title: payload.title.trim(),
      pov: payload.pov.trim(),
      tense: payload.tense.trim(),
      location: payload.location.trim(),
      beat: payload.beat.trim(),
    };
    data.plot.scenes.push(scene);
  }
}

function appendKeyDetail(data: StoryBibleData, line: string): void {
  const l = line.trim();
  if (!l) return;
  const existing = data.keyDetails
    .split("\n")
    .map((x) => x.trim())
    .filter(Boolean);
  if (existing.some((x) => normalizeName(x) === normalizeName(l) || textContains(x, l))) {
    return;
  }
  data.keyDetails = data.keyDetails.trim()
    ? `${data.keyDetails.trim()}\n${l}`
    : l;
}

/** Proposal row kinds that mergeBibleProposal applies. */
export const BIBLE_KINDS: ReadonlySet<string> = new Set([
  "character",
  "location",
  "faction",
  "beat",
  "scene",
  "overviewField",
  "worldField",
  "keyDetail",
]);

export function isBibleProposalKind(kind: string): boolean {
  return BIBLE_KINDS.has(kind);
}

/**
 * Rows that need a human decision and are never force-selected (select
 * all, import / cleanup auto-apply): a name overlapping existing or
 * same-batch cards that the user hasn't decided on, or a name already in
 * the series Codex.
 */
export function needsNameDecision(r: ProposalRow): boolean {
  if (r.kind !== "character" && r.kind !== "location" && r.kind !== "faction") return false;
  const p = (r.payload ?? {}) as MergeFields & { characterCardNote?: string };
  if (p.codexNote || p.characterCardNote) return true;
  return (p.mergeCandidates?.length ?? 0) > 0 && p.mergeChosen !== true;
}

/** Bible rows marked selected for applySelectedProposal(rowsOverride). */
export function selectBibleRowsForApply(rows: ProposalRow[]): ProposalRow[] {
  return rows
    .filter((r) => BIBLE_KINDS.has(r.kind) && !needsNameDecision(r))
    .map((r) => ({ ...r, selected: true }));
}

/**
 * Style/tone proposal kinds auto-applied after manuscript import.
 * styleSample lands as overviewField (already in BIBLE_KINDS).
 * Canvas / Draft / World Map kinds are intentionally excluded.
 */
export const STYLE_AUTO_APPLY_KINDS: ReadonlySet<string> = new Set([
  "toneSuggestion",
]);

export function isStyleAutoApplyKind(kind: string): boolean {
  return STYLE_AUTO_APPLY_KINDS.has(kind);
}

/** Post-import auto-apply: Story Bible + writing style/tones only. */
export function selectImportAutoApplyRows(rows: ProposalRow[]): ProposalRow[] {
  return rows
    .filter(
      (r) =>
        (BIBLE_KINDS.has(r.kind) || STYLE_AUTO_APPLY_KINDS.has(r.kind)) &&
        !needsNameDecision(r),
    )
    .map((r) => ({ ...r, selected: true }));
}

/**
 * Apply selected Bible-related proposal rows. Non-destructive.
 */
export function mergeBibleProposal(
  bibleIn: StoryBibleData,
  rows: ProposalRow[],
): StoryBibleData {
  const data = cloneBible(bibleIn ?? emptyStoryBibleData());
  // Merges into a same-batch name ("Mara" → new "Mara Voss") run after the
  // row that creates that name.
  const isPendingMerge = (r: ProposalRow) =>
    (r.kind === "character" || r.kind === "location" || r.kind === "faction") &&
    ((r.payload ?? {}) as MergeFields).mergeInto?.id === "";
  const picked = rows.filter((r) => r.selected && BIBLE_KINDS.has(r.kind));
  const selected = [
    ...picked.filter((r) => !isPendingMerge(r)),
    ...picked.filter(isPendingMerge),
  ];

  for (const row of selected) {
    switch (row.kind) {
      case "character":
        upsertCharacter(data, row.payload as CharacterPayload);
        break;
      case "location":
        upsertLocation(data, row.payload as LocationPayload);
        break;
      case "faction":
        upsertFaction(data, row.payload as FactionPayload);
        break;
      case "beat":
        upsertBeat(data, row.payload as BeatPayload);
        break;
      case "scene":
        upsertScene(data, row.payload as ScenePayload);
        break;
      case "overviewField": {
        const p = row.payload as OverviewFieldPayload;
        applyOverviewField(data, p.field, p.value);
        break;
      }
      case "worldField": {
        const p = row.payload as WorldFieldPayload;
        applyWorldField(data, p.field, p.value);
        break;
      }
      case "keyDetail": {
        const p = row.payload as KeyDetailPayload;
        appendKeyDetail(data, p.line);
        break;
      }
      default:
        break;
    }
  }

  resolveRelationships(data);
  resolveFactionMembers(data);
  return data;
}
