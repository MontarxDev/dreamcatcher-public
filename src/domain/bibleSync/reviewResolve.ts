import {
  newEmptyCharacter,
  isAiFieldHidden,
  newEmptyFaction,
  newId,
  type BibleCharacter,
  type BibleFaction,
  type StoryBibleData,
} from "@/domain/bible/types";
import {
  factionTypeForName,
  isLegacyFactionLocation,
  stripLegacyFactionNote,
} from "@/domain/bible/factionMigration";
import {
  buildNameIndex,
  sanitizeSyncNote,
  type KnownNameSource,
  type SyncAction,
  type SyncEntity,
} from "@/domain/bibleSync/applyPolicy";
import { softDeleteCharacter } from "@/domain/bible/bibleTrash";
import { seriesNameSourceForProject } from "@/domain/bibleSync/knownNames";
import { clipText, foldName, isDistinctPlace, parseSyncName } from "@/domain/bibleSync/names";
import {
  addRelationshipLink,
  sanitizeRelationshipLinks,
  updateRelationshipNote,
} from "@/domain/bible/relationshipLinks";
import type { BibleSyncReviewItem } from "@/domain/bibleSync/types";
import { useBibleStore } from "@/stores/bibleStore";
import { useBibleSyncStore } from "@/stores/bibleSyncStore";
import { moveToFactionTitle } from "@/domain/bibleSync/reviewQueue";

/** Longest value a reviewed patch may write into one field. */
export const REVIEW_PATCH_VALUE_MAX = 600;

type Entity = SyncEntity;
type UpdateAction = Extract<SyncAction, { type: "update" }>;
type CreateAction = Extract<SyncAction, { type: "create" }>;
type MoveToFactionAction = Extract<SyncAction, { type: "moveToFaction" }>;

export type ReviewResolveAction = "apply" | "createAnyway" | "merge";

export type ReviewItemView = {
  id: string;
  kind: BibleSyncReviewItem["kind"];
  kindLabel: string;
  title: string;
  /**
   * Short item-specific phrase for accessible button names ("Mara Voss —
   * appearance"), since titles like "Update character" repeat across items.
   */
  subject: string;
  reason: string;
  /** Names of the existing cards this item may refer to. */
  matchNames: string[];
  /** Resolvable update / role create: apply only this item. */
  apply: { label: string } | null;
  /** Ambiguous create: add it as a new Supporting character / location / faction. */
  createAnyway: { label: string } | null;
  /** Trivially safe merge: add the name as an alias of this card. */
  mergeInto: { id: string; name: string } | null;
  /** What Apply would change on the card (old → new), in patch order (M5). */
  changes: ReviewChange[];
  /** Patch fields the Bible has no place for (shown read-only; Dismiss only). */
  ignored: { key: string; value: string }[];
};

/** One field change an update would make. */
export type ReviewChange = {
  field: string;
  label: string;
  /** replace = old value is overwritten; append = new line added; add = list/link added. */
  mode: "replace" | "append" | "add";
  old: string;
  next: string;
};

/** Enough to undo one resolve: the touched cards before / after. */
export type ReviewUndo = {
  projectId: string;
  item: BibleSyncReviewItem;
  touched: TouchedCard[];
};

type TouchedCard = {
  entity: Entity;
  id: string;
  /** null = the resolve created this card. */
  before: Record<string, unknown> | null;
  after: Record<string, unknown>;
};

export type ReviewPlan =
  | { ok: true; data: StoryBibleData; changed: boolean; message: string }
  | { ok: false; message: string };

/** Cards that differ (by reference) between two Bible snapshots. */
function touchedCards(before: StoryBibleData, after: StoryBibleData): TouchedCard[] {
  const out: TouchedCard[] = [];
  for (const c of after.characters) {
    const prev = before.characters.find((x) => x.id === c.id) ?? null;
    if (prev !== c) out.push({ entity: "character", id: c.id, before: prev, after: c });
  }
  for (const l of after.world.locations) {
    const prev = before.world.locations.find((x) => x.id === l.id) ?? null;
    if (prev !== l) out.push({ entity: "location", id: l.id, before: prev, after: l });
  }
  for (const f of after.factions) {
    const prev = before.factions.find((x) => x.id === f.id) ?? null;
    if (prev !== f) out.push({ entity: "faction", id: f.id, before: prev, after: f });
  }
  return out;
}

const KIND_LABEL: Record<BibleSyncReviewItem["kind"], string> = {
  update: "Update",
  promote: "New role",
  relationship: "Relationship",
  world: "World",
  faction: "Factions",
  delete: "Delete",
  ambiguous: "Needs a decision",
};

// ── payload validation ──────────────────────────────────────────────────────

function isEntity(v: unknown): v is Entity {
  return v === "character" || v === "location" || v === "faction";
}

/** Defensive: the queue payload is `unknown` (it may come from older builds). */
export function reviewPayloadAction(item: BibleSyncReviewItem): SyncAction | null {
  return asAction(item.payload, 0);
}

function asAction(v: unknown, depth: number): SyncAction | null {
  if (!v || typeof v !== "object" || depth > 1) return null;
  const o = v as Record<string, unknown>;
  switch (o.type) {
    case "create":
      if (!isEntity(o.entity) || typeof o.name !== "string") return null;
      if (o.entity === "character") {
        return {
          type: "create",
          entity: "character",
          role: typeof o.role === "string" ? o.role : "",
          name: o.name,
          note: typeof o.note === "string" ? o.note : undefined,
        };
      }
      if (
        o.entity === "location" &&
        typeof o.note === "string" &&
        isLegacyFactionLocation({ notes: o.note })
      ) {
        // Older builds queued group names as World cards noted
        // "Faction / organization": they are Faction creates now.
        const note = stripLegacyFactionNote(o.note);
        return { type: "create", entity: "faction", name: o.name, ...(note ? { note } : {}) };
      }
      return {
        type: "create",
        entity: o.entity,
        name: o.name,
        note: typeof o.note === "string" ? o.note : undefined,
      };
    case "update":
      if (!isEntity(o.entity)) return null;
      if (!o.patch || typeof o.patch !== "object" || Array.isArray(o.patch)) return null;
      return {
        type: "update",
        entity: o.entity,
        id: typeof o.id === "string" ? o.id : "",
        ...(typeof o.name === "string" ? { name: o.name } : {}),
        patch: o.patch as Record<string, unknown>,
      };
    case "other":
      return { type: "other", reason: typeof o.reason === "string" ? o.reason : "" };
    case "moveToFaction":
      if (typeof o.id !== "string" || typeof o.name !== "string") return null;
      return { type: "moveToFaction", id: o.id, name: o.name };
    case "ambiguous": {
      const candidate = asAction(o.candidate, depth + 1);
      if (!candidate) return null;
      return {
        type: "ambiguous",
        reason: typeof o.reason === "string" ? o.reason : "",
        candidate,
        matchIds: Array.isArray(o.matchIds)
          ? o.matchIds.filter((x): x is string => typeof x === "string")
          : undefined,
      };
    }
    default:
      return null;
  }
}

// ── helpers ─────────────────────────────────────────────────────────────────

function nameForId(
  data: StoryBibleData,
  id: string,
  extra: KnownNameSource[] = [],
): string | null {
  const c = data.characters.find((x) => x.id === id);
  if (c) return c.name;
  const l = data.world.locations.find((x) => x.id === id);
  if (l) return l.name;
  const f = data.factions.find((x) => x.id === id);
  if (f) return f.name;
  for (const src of extra) {
    const hit =
      src.characters.find((x) => x.id === id) ?? src.locations.find((x) => x.id === id);
    if (hit) return hit.name;
  }
  return null;
}

function cleanValue(v: unknown): string {
  if (typeof v !== "string") return "";
  return clipText(v.replace(/\s+/g, " ").trim(), REVIEW_PATCH_VALUE_MAX);
}

type FieldSpec = { field: string; label?: string };

/**
 * Patch key (as the AI names it) → Bible field. Fields the schema lacks
 * (goals, backstory, occupation, age…) land in personality / appearance /
 * notes as labelled lines. Anything else is shown read-only (Dismiss only).
 */
const CHARACTER_FIELD: Record<string, FieldSpec> = {
  personality: { field: "personality" },
  note: { field: "personality" },
  notes: { field: "personality" },
  description: { field: "personality" },
  traits: { field: "personality", label: "Traits" },
  trait: { field: "personality", label: "Traits" },
  goals: { field: "personality", label: "Goals" },
  goal: { field: "personality", label: "Goals" },
  motivation: { field: "personality", label: "Motivation" },
  motivations: { field: "personality", label: "Motivation" },
  backstory: { field: "personality", label: "Backstory" },
  background: { field: "personality", label: "Backstory" },
  history: { field: "personality", label: "Backstory" },
  occupation: { field: "personality", label: "Occupation" },
  job: { field: "personality", label: "Occupation" },
  profession: { field: "personality", label: "Occupation" },
  appearance: { field: "appearance" },
  looks: { field: "appearance" },
  age: { field: "appearance", label: "Age" },
  role: { field: "role" },
  species: { field: "species" },
  race: { field: "species" },
  aliases: { field: "aliases" },
  alias: { field: "aliases" },
  nickname: { field: "aliases" },
  nicknames: { field: "aliases" },
  relationships: { field: "relationships" },
  relationship: { field: "relationships" },
  relations: { field: "relationships" },
};
const LOCATION_FIELD: Record<string, FieldSpec> = {
  notes: { field: "notes" },
  note: { field: "notes" },
  description: { field: "notes" },
  details: { field: "notes" },
  history: { field: "notes", label: "History" },
  aliases: { field: "aliases" },
  alias: { field: "aliases" },
};
const FACTION_FIELD: Record<string, FieldSpec> = {
  description: { field: "description" },
  notes: { field: "description" },
  note: { field: "description" },
  details: { field: "description" },
  history: { field: "description", label: "History" },
  goals: { field: "goals" },
  goal: { field: "goals" },
  aims: { field: "goals" },
  agenda: { field: "goals" },
  motivation: { field: "goals" },
  kind: { field: "type" },
  factiontype: { field: "type" },
  aliases: { field: "aliases" },
  alias: { field: "aliases" },
};
/** Identity hints, never shown as "ignored". */
const IDENTITY_KEYS = new Set(["name", "id", "type", "entity", "ref"]);
/** Multi-line fields get the new line appended; others are replaced. */
const APPEND_FIELDS = new Set(["personality", "appearance", "notes", "description", "goals"]);
const FIELD_LABEL: Record<string, string> = {
  personality: "Personality",
  appearance: "Appearance",
  role: "Role",
  species: "Species",
  aliases: "Aliases",
  relationships: "Relationship",
  notes: "Notes",
  description: "Description",
  goals: "Goals",
  type: "Type",
};

type RelLine = { name: string; note: string };
type FieldChange =
  | { field: "aliases"; value: string[] }
  | { field: "relationships"; value: RelLine[] }
  | { field: string; value: string };

function relLines(v: unknown): RelLine[] {
  const one = (x: unknown): RelLine | null => {
    if (typeof x === "string") {
      const m = /^([^:—–-]{1,60})\s*[:—–-]\s*(.+)$/u.exec(x.trim());
      if (m && parseSyncName(m[1]!).ok) return { name: m[1]!.trim(), note: cleanValue(m[2]) };
      const note = cleanValue(x);
      return note ? { name: "", note } : null;
    }
    if (x && typeof x === "object" && !Array.isArray(x)) {
      const o = x as Record<string, unknown>;
      const name = [o.name, o.target, o.targetName, o.with, o.character].find(
        (n): n is string => typeof n === "string" && n.trim() !== "",
      );
      const note = cleanValue(
        [o.note, o.relation, o.relationship, o.description, o.type].find(
          (n) => typeof n === "string" && n.trim() !== "",
        ),
      );
      if (!name && !note) return null;
      return { name: (name ?? "").trim(), note };
    }
    return null;
  };
  if (Array.isArray(v)) return v.map(one).filter((r): r is RelLine => r !== null);
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    if (["name", "target", "targetName", "with", "character"].some((k) => k in o)) {
      const r = one(o);
      return r ? [r] : [];
    }
    return Object.entries(o)
      .map(([k, val]) => ({ name: k.trim(), note: cleanValue(val) }))
      .filter((r) => r.name || r.note);
  }
  const r = one(v);
  return r ? [r] : [];
}

function patchChanges(action: UpdateAction): FieldChange[] {
  return splitPatch(action).changes;
}

/** Mapped changes + the patch keys the Bible has no field for. */
function splitPatch(action: UpdateAction): {
  changes: FieldChange[];
  ignored: { key: string; value: string }[];
} {
  const map =
    action.entity === "character"
      ? CHARACTER_FIELD
      : action.entity === "faction"
        ? FACTION_FIELD
        : LOCATION_FIELD;
  const changes: FieldChange[] = [];
  const ignored: { key: string; value: string }[] = [];
  for (const [rawKey, rawVal] of Object.entries(action.patch)) {
    const key = rawKey.trim().toLowerCase();
    const spec = map[key];
    if (!spec) {
      if (!IDENTITY_KEYS.has(key)) {
        const shown = typeof rawVal === "string" ? rawVal : JSON.stringify(rawVal) ?? "";
        ignored.push({ key: clipText(rawKey, 30), value: clipText(String(shown), 80) });
      }
      continue;
    }
    if (spec.field === "aliases") {
      const list = (Array.isArray(rawVal) ? rawVal : typeof rawVal === "string" ? rawVal.split(",") : [])
        .map(cleanValue)
        .filter(Boolean);
      if (list.length) changes.push({ field: "aliases", value: list });
      continue;
    }
    if (spec.field === "relationships") {
      const rels = relLines(rawVal);
      if (rels.length) changes.push({ field: "relationships", value: rels });
      continue;
    }
    const value = cleanValue(
      Array.isArray(rawVal) ? rawVal.filter((x) => typeof x === "string").join(", ") : rawVal,
    );
    if (!value) continue;
    changes.push({
      field: spec.field,
      value: spec.label ? clipText(`${spec.label}: ${value}`, REVIEW_PATCH_VALUE_MAX) : value,
    });
  }
  return { changes, ignored };
}

function targetExists(data: StoryBibleData, entity: Entity, id: string): boolean {
  if (!id) return false;
  if (entity === "character") return data.characters.some((c) => c.id === id);
  if (entity === "faction") return data.factions.some((f) => f.id === id);
  return data.world.locations.some((l) => l.id === id);
}

/** Line key for duplicate checks: folded, spaces collapsed, end punctuation dropped. */
function lineKey(line: string): string {
  return foldName(line).replace(/[\s.!?;:,]+$/u, "").replace(/\s+/g, " ").trim();
}

/**
 * Append `value` as a new line unless an existing line already says the
 * same thing (M7: whole-line normalized compare, not substring — "Brave"
 * is new next to "Brave and loyal.").
 */
function appendLine(existing: string, value: string): string {
  const cur = existing.trim();
  if (!cur) return value;
  const k = lineKey(value);
  if (!k) return existing;
  if (cur.split(/\n+/).some((l) => lineKey(l) === k)) return existing;
  return `${cur}\n${value}`;
}

/** Relationship target: exact/alias, else a unique character fragment ("Tobias"). */
function relationshipTargetId(
  data: StoryBibleData,
  selfId: string,
  name: string,
): string | null {
  if (!name.trim()) return null;
  const idx = buildNameIndex(data);
  const exact = [...new Set(idx.exact(name).filter((e) => e.entity === "character").map((e) => e.id))];
  const ids = exact.length
    ? exact
    : [
        ...new Set(
          idx
            .collisions(name, "character")
            .filter((e) => e.entity === "character")
            .map((e) => e.id),
        ),
      ];
  return ids.length === 1 && ids[0] !== selfId ? ids[0]! : null;
}

/** Old → new view of an update against the live card. */
function reviewChanges(action: UpdateAction, data: StoryBibleData): ReviewChange[] {
  const card: Record<string, unknown> | undefined =
    action.entity === "character"
      ? data.characters.find((c) => c.id === action.id)
      : action.entity === "faction"
        ? data.factions.find((f) => f.id === action.id)
        : data.world.locations.find((l) => l.id === action.id);
  const cur = (f: string) => {
    const v = card?.[f];
    return Array.isArray(v) ? v.join(", ") : typeof v === "string" ? v : "";
  };
  const out: ReviewChange[] = [];
  for (const ch of patchChanges(action)) {
    const label = FIELD_LABEL[ch.field] ?? ch.field;
    if (ch.field === "aliases") {
      out.push({ field: "aliases", label, mode: "add", old: clipText(cur("aliases"), 80), next: (ch.value as string[]).join(", ") });
    } else if (ch.field === "relationships") {
      for (const r of ch.value as RelLine[]) {
        const id = relationshipTargetId(data, action.id, r.name);
        const target = id ? nameForId(data, id) : null;
        out.push({
          field: "relationships",
          label,
          mode: "add",
          old: "",
          next: target
            ? `${target}${r.note ? `: ${r.note}` : ""}`
            : `General note: ${[r.name, r.note].filter(Boolean).join(": ")}`,
        });
      }
    } else {
      out.push({
        field: ch.field,
        label,
        mode: APPEND_FIELDS.has(ch.field) ? "append" : "replace",
        old: clipText(cur(ch.field), 80),
        next: APPEND_FIELDS.has(ch.field) ? (ch.value as string) : clipText(ch.value as string, 60),
      });
    }
  }
  return out;
}

function describeUpdate(action: UpdateAction, data: StoryBibleData): string {
  const target =
    nameForId(data, action.id) ?? (action.name ? clipText(action.name, 40) : "unknown card");
  const parts = Object.entries(action.patch)
    .slice(0, 4)
    .map(([k, v]) => {
      const shown = Array.isArray(v)
        ? v.map((x) => String(x)).join(", ")
        : typeof v === "string"
          ? v
          : JSON.stringify(v);
      return `${k} → “${clipText(String(shown ?? "").replace(/\s+/g, " ").trim(), 60)}”`;
    });
  return clipText(`${target}: ${parts.join("; ") || "(no fields)"}`, 240);
}

function describeCreate(action: CreateAction): string {
  const note = action.note ? ` — ${clipText(action.note, 80)}` : "";
  if (action.entity !== "character") {
    return `${clipText(action.name, 60)} (${action.entity})${note}`;
  }
  return action.role.trim()
    ? `${clipText(action.name, 60)} as ${clipText(action.role, 30)}${note}`
    : `${clipText(action.name, 60)} — role unclear${note}`;
}

/** An alias merge is offered only when it's trivially safe. */
function safeMergeTarget(
  action: Extract<SyncAction, { type: "ambiguous" }>,
  data: StoryBibleData,
  extra: KnownNameSource[],
): { id: string; name: string } | null {
  const cand = action.candidate;
  if (cand.type !== "create") return null;
  const ids = [...new Set((action.matchIds ?? []).filter((id) => !id.startsWith("pending:")))];
  if (ids.length !== 1) return null;
  const target: { id: string; name: string; aliases?: string[] } | undefined =
    cand.entity === "character"
      ? data.characters.find((c) => c.id === ids[0])
      : cand.entity === "faction"
        ? data.factions.find((f) => f.id === ids[0])
        : data.world.locations.find((l) => l.id === ids[0]);
  if (!target) return null;
  const parsed = parseSyncName(cand.name);
  if (!parsed.ok) return null;
  const key = foldName(parsed.name);
  if (!key) return null;
  if (foldName(target.name) === key) return null;
  if ((target.aliases ?? []).some((a) => foldName(a) === key)) return null;
  // "Ashfall Mill" is a place in Ashfall, not another name for it.
  if (cand.entity === "location" && isDistinctPlace(parsed.name, target.name)) return null;
  // Every name this could be confused with must be the target itself.
  const idx = buildNameIndex(data, extra);
  const hits =
    cand.entity === "character"
      ? idx.collisions(parsed.name)
      : idx.collisions(parsed.name, cand.entity);
  if (hits.some((h) => h.id !== target.id)) return null;
  return { id: target.id, name: target.name };
}

function updateSubject(action: UpdateAction, data: StoryBibleData): string {
  const target =
    nameForId(data, action.id) ?? (action.name ? clipText(action.name, 40) : "unknown card");
  const mapped = patchChanges(action).map((c) => c.field);
  const fields = [...new Set(mapped.length ? mapped : Object.keys(action.patch))].slice(0, 3);
  return fields.length ? `${clipText(target, 40)} — ${fields.join(", ")}` : clipText(target, 40);
}

/** See {@link ReviewItemView.subject}. */
function subjectFor(action: SyncAction | null, title: string, data: StoryBibleData): string {
  if (!action) return title;
  if (action.type === "update") return updateSubject(action, data);
  if (action.type === "create") return clipText(action.name, 60);
  if (action.type === "moveToFaction") return clipText(action.name, 60);
  if (action.type === "ambiguous") {
    const cand = action.candidate;
    if (cand.type === "create") return clipText(cand.name, 60);
    if (cand.type === "update") return updateSubject(cand, data);
  }
  return title;
}

function titleHas(title: string, reason: string): boolean {
  const r = reason.trim().slice(0, 40).toLowerCase();
  return Boolean(r) && title.toLowerCase().includes(r);
}

// ── view model ──────────────────────────────────────────────────────────────

export function describeReviewItem(
  item: BibleSyncReviewItem,
  data: StoryBibleData,
  opts?: { knownExtra?: KnownNameSource[] },
): ReviewItemView {
  const extra = opts?.knownExtra ?? [];
  const action = reviewPayloadAction(item);
  const base: ReviewItemView = {
    id: item.id,
    kind: item.kind,
    kindLabel: KIND_LABEL[item.kind] ?? item.kind,
    title: item.title,
    subject: subjectFor(action, item.title, data),
    reason: "",
    matchNames: [],
    apply: null,
    createAnyway: null,
    mergeInto: null,
    changes: [],
    ignored: [],
  };
  if (!action) return { ...base, reason: clipText(item.detail, 200) };

  switch (action.type) {
    case "update": {
      const exists = targetExists(data, action.entity, action.id);
      const { changes, ignored } = splitPatch(action);
      const target = nameForId(data, action.id);
      return {
        ...base,
        reason: describeUpdate(action, data),
        matchNames: target ? [target] : [],
        apply: exists && changes.length > 0 ? { label: "Apply" } : null,
        changes: exists ? reviewChanges(action, data) : [],
        ignored,
      };
    }
    case "create":
      if (action.entity === "character" && action.role.trim()) {
        return {
          ...base,
          reason: describeCreate(action),
          apply: { label: `Add as ${clipText(action.role.trim(), 24)}` },
        };
      }
      return {
        ...base,
        reason: describeCreate(action),
        createAnyway: {
          label:
            action.entity === "location"
              ? "Create location"
              : action.entity === "faction"
                ? "Create faction"
                : "Create as Supporting",
        },
      };
    case "moveToFaction": {
      const card = data.characters.find((c) => c.id === action.id);
      return {
        ...base,
        // Items queued by older builds still say "move to World".
        kind: "faction",
        kindLabel: KIND_LABEL.faction,
        title: moveToFactionTitle(action.name),
        reason: card
          ? "Group names belong in Factions. The Character card goes to the Recycling Bin (restorable); a Faction card takes its place."
          : "That card is no longer in the Bible",
        apply: card && !card.protected ? { label: "Move to Factions" } : null,
      };
    }
    case "other":
      return {
        ...base,
        reason: titleHas(item.title, action.reason) && action.reason.length <= item.title.length
          ? ""
          : clipText(action.reason, 200),
      };
    case "ambiguous": {
      const matchNames = (action.matchIds ?? [])
        .map((id) => nameForId(data, id, extra))
        .filter((n): n is string => Boolean(n));
      const cand = action.candidate;
      const detail =
        cand.type === "create"
          ? describeCreate(cand)
          : cand.type === "update"
            ? describeUpdate(cand, data)
            : "";
      return {
        ...base,
        // The title is usually "Check: <reason>" — don't repeat it.
        reason: clipText(
          [titleHas(item.title, action.reason) ? "" : action.reason, detail]
            .filter(Boolean)
            .join(" · "),
          280,
        ),
        matchNames,
        createAnyway:
          cand.type === "create"
            ? {
                label:
                  cand.entity === "location"
                    ? "Create location anyway"
                    : cand.entity === "faction"
                      ? "Create faction anyway"
                      : "Create anyway (Supporting)",
              }
            : null,
        mergeInto: safeMergeTarget(action, data, extra),
      };
    }
  }
}

// ── planners (pure) ─────────────────────────────────────────────────────────

/** Alias names from `raw` that are new for the card and owned by no other card. */
function newAliases(
  raw: string[],
  card: { id: string; name: string; aliases?: string[] },
  idx: ReturnType<typeof buildNameIndex>,
  selfIds: Set<string>,
): string[] {
  const have = new Set([foldName(card.name), ...(card.aliases ?? []).map(foldName)]);
  const add: string[] = [];
  for (const r of raw) {
    const p = parseSyncName(r);
    if (!p.ok) continue;
    const k = foldName(p.name);
    if (!k || have.has(k)) continue;
    // Never make an alias that is exactly another card's name/alias.
    if (idx.exact(p.name).some((e) => e.id !== card.id && !selfIds.has(e.id))) continue;
    have.add(k);
    add.push(p.name);
  }
  return add;
}

/** "Role: Protagonist → Mentor" parts for replaced fields (toast / undo record). */
function replacedSummary(action: UpdateAction, data: StoryBibleData): string {
  return reviewChanges(action, data)
    .filter((c) => c.mode === "replace" && c.old && c.old !== c.next)
    .map((c) => `${c.label}: ${c.old} → ${c.next}`)
    .join("; ");
}

/**
 * Apply exactly one reviewed update to its card; other fields untouched.
 * `knownExtra` (series Codex) is included in the alias collision check, so an
 * alias that is exactly another series character's/location's name is skipped.
 */
export function planApplyUpdate(
  data: StoryBibleData,
  action: UpdateAction,
  opts?: { knownExtra?: KnownNameSource[] },
): ReviewPlan {
  const extra = opts?.knownExtra ?? [];
  if (!targetExists(data, action.entity, action.id)) {
    return { ok: false, message: "That card is no longer in the Bible" };
  }
  const changes = patchChanges(action);
  if (changes.length === 0) {
    return { ok: false, message: "Nothing here can be applied automatically" };
  }
  const idx = buildNameIndex(data, extra);
  const replaced = replacedSummary(action, data);
  const done = (name: string, changed: boolean) =>
    changed
      ? `Updated ${clipText(name, 40)}${replaced ? ` (${replaced})` : ""}`
      : `${clipText(name, 40)} already has that`;

  if (action.entity === "faction") {
    const factions = data.factions.map((f) => {
      if (f.id !== action.id) return f;
      const next: BibleFaction = { ...f };
      for (const ch of changes) {
        if (ch.field === "aliases") {
          const add = newAliases(ch.value as string[], next, idx, new Set());
          if (add.length) next.aliases = [...(next.aliases ?? []), ...add];
        } else if (ch.field === "description" || ch.field === "goals") {
          next[ch.field] = appendLine(next[ch.field] ?? "", ch.value as string);
        } else if (ch.field === "type") {
          next.type = clipText(ch.value as string, 40);
        }
      }
      const same =
        next.description === f.description &&
        next.goals === f.goals &&
        next.type === f.type &&
        (next.aliases ?? []).length === (f.aliases ?? []).length;
      return same ? f : next;
    });
    const changed = factions.some((f, i) => f !== data.factions[i]);
    const name = nameForId(data, action.id) ?? "faction";
    return {
      ok: true,
      changed,
      data: changed ? { ...data, factions } : data,
      message: done(name, changed),
    };
  }

  if (action.entity === "location") {
    const locations = data.world.locations.map((l) => {
      if (l.id !== action.id) return l;
      let notes = l.notes ?? "";
      let aliases = l.aliases ?? [];
      const selfKeys = new Set([foldName(l.name), ...aliases.map(foldName)]);
      const seriesSelf = new Set(
        extra
          .flatMap((src) => src.locations)
          .filter((sl) => selfKeys.has(foldName(sl.name)))
          .map((sl) => sl.id),
      );
      for (const ch of changes) {
        if (ch.field === "aliases") {
          const add = newAliases(ch.value as string[], { ...l, aliases }, idx, seriesSelf);
          if (add.length) aliases = [...aliases, ...add];
        } else if (ch.field === "notes") {
          notes = appendLine(notes, ch.value as string);
        }
      }
      if (notes === l.notes && aliases.length === (l.aliases ?? []).length) return l;
      return { ...l, notes, ...(aliases.length ? { aliases } : {}) };
    });
    const changed = locations.some((l, i) => l !== data.world.locations[i]);
    const name = nameForId(data, action.id) ?? "location";
    return {
      ok: true,
      changed,
      data: changed ? { ...data, world: { ...data.world, locations } } : data,
      message: done(name, changed),
    };
  }

  const characters = data.characters.map((c) => {
    if (c.id !== action.id) return c;
    const next: BibleCharacter = { ...c };
    // M6: a series Codex character with this card's own name/alias is the
    // same person mirrored in the Codex, not "another card".
    const selfKeys = new Set([foldName(c.name), ...(c.aliases ?? []).map(foldName)]);
    const seriesSelf = new Set(
      extra
        .flatMap((src) => src.characters)
        .filter((sc) => selfKeys.has(foldName(sc.name)))
        .map((sc) => sc.id),
    );
    for (const ch of changes) {
      if (ch.field === "aliases") {
        const add = newAliases(ch.value as string[], next, idx, seriesSelf);
        if (add.length) next.aliases = [...(next.aliases ?? []), ...add];
        continue;
      }
      if (ch.field === "relationships") {
        let links = [...next.relationshipLinks];
        for (const r of ch.value as RelLine[]) {
          const tid = relationshipTargetId(data, c.id, r.name);
          if (tid) {
            links = addRelationshipLink(links, tid);
            const cur = links.find((l) => l.targetId === tid)?.note ?? "";
            if (r.note) links = updateRelationshipNote(links, tid, appendLine(cur, r.note));
          } else {
            const line = [r.name, r.note].filter(Boolean).join(": ");
            if (!line) continue;
            const general = links.find((l) => l.targetId === "");
            if (general) {
              links = links.map((l) =>
                l.targetId === "" ? { ...l, note: appendLine(l.note, line) } : l,
              );
            } else {
              links = [...links, { targetId: "", note: line }];
            }
          }
        }
        links = sanitizeRelationshipLinks(links);
        if (JSON.stringify(links) !== JSON.stringify(next.relationshipLinks)) {
          next.relationshipLinks = links;
        }
        continue;
      }
      const field = ch.field as "personality" | "appearance" | "role" | "species";
      const value = ch.value as string;
      if (APPEND_FIELDS.has(field)) {
        next[field] = appendLine(next[field] ?? "", value);
      } else {
        next[field] = clipText(value, 60);
      }
    }
    const same =
      next.personality === c.personality &&
      next.appearance === c.appearance &&
      next.role === c.role &&
      next.species === c.species &&
      next.relationshipLinks === c.relationshipLinks &&
      (next.aliases ?? []).length === (c.aliases ?? []).length;
    return same ? c : next;
  });
  const changed = characters.some((c, i) => c !== data.characters[i]);
  const name = nameForId(data, action.id) ?? "character";
  return {
    ok: true,
    changed,
    data: changed ? { ...data, characters } : data,
    message: done(name, changed),
  };
}

function newCard(
  data: StoryBibleData,
  cand: CreateAction,
  role: string,
): { data: StoryBibleData; name: string } | null {
  const parsed = parseSyncName(cand.name);
  const name = parsed.ok ? parsed.name : clipText((parsed.cleaned || "").trim(), 60);
  if (!name || !/\p{L}/u.test(name)) return null;
  const note = sanitizeSyncNote(
    [cand.note, parsed.ok ? parsed.paren : undefined].filter(Boolean).join(" — "),
  );
  if (cand.entity === "faction") {
    return {
      name,
      data: {
        ...data,
        factions: [
          ...data.factions,
          newEmptyFaction({ name, description: note, type: factionTypeForName(name) }),
        ],
      },
    };
  }
  if (cand.entity === "location") {
    return {
      name,
      data: {
        ...data,
        world: {
          ...data.world,
          locations: [...data.world.locations, { id: newId("loc"), name, notes: note }],
        },
      },
    };
  }
  return {
    name,
    data: {
      ...data,
      characters: [...data.characters, newEmptyCharacter({ name, role, personality: note })],
    },
  };
}

/** Role create (e.g. Protagonist) the user approved: still refuses collisions. */
export function planApproveCreate(
  data: StoryBibleData,
  cand: CreateAction,
  opts?: { knownExtra?: KnownNameSource[] },
): ReviewPlan {
  const extra = opts?.knownExtra ?? [];
  const hits = buildNameIndex(data, extra)
    .collisions(cand.name, cand.entity)
    .map((h) => nameForId(data, h.id, extra))
    .filter((n): n is string => Boolean(n));
  if (hits.length) {
    return {
      ok: false,
      message: `“${clipText(cand.name, 40)}” may already be in the Bible (${hits
        .slice(0, 3)
        .join(", ")}) — not added`,
    };
  }
  const role = cand.entity === "character" ? clipText(cand.role.trim(), 40) || "Supporting" : "";
  const made = newCard(data, cand, role);
  if (!made) return { ok: false, message: "That doesn’t look like a name" };
  return {
    ok: true,
    changed: true,
    data: made.data,
    message:
      cand.entity === "character"
        ? `Added ${clipText(made.name, 40)} as ${role}`
        : `Added ${clipText(made.name, 40)} (${cand.entity})`,
  };
}

/**
 * “Create anyway”: the user says the ambiguous name is a new card. Adds it as
 * Supporting / a location / a faction. Only an exact same-kind duplicate is refused.
 */
export function planCreateAnyway(data: StoryBibleData, cand: CreateAction): ReviewPlan {
  const parsed = parseSyncName(cand.name);
  const name = parsed.ok ? parsed.name : (parsed.cleaned || "").trim();
  const dup = buildNameIndex(data)
    .exact(name)
    .some((e) => e.entity === cand.entity);
  if (dup) {
    return { ok: false, message: `“${clipText(name, 40)}” is already in the Bible` };
  }
  const made = newCard(data, cand, "Supporting");
  if (!made) return { ok: false, message: "That doesn’t look like a name" };
  return {
    ok: true,
    changed: true,
    data: made.data,
    message:
      cand.entity === "character"
        ? `Added ${clipText(made.name, 40)} as Supporting`
        : `Added ${clipText(made.name, 40)} (${cand.entity})`,
  };
}

/** “Merge into <match>”: add the name as an alias, only when trivially safe. */
export function planMergeAsAlias(
  data: StoryBibleData,
  action: Extract<SyncAction, { type: "ambiguous" }>,
  opts?: { knownExtra?: KnownNameSource[] },
): ReviewPlan {
  const target = safeMergeTarget(action, data, opts?.knownExtra ?? []);
  const cand = action.candidate;
  if (!target || cand.type !== "create") {
    return { ok: false, message: "Can’t merge this safely — edit it in Story Bible" };
  }
  const alias = parseSyncName(cand.name);
  if (!alias.ok) return { ok: false, message: "That doesn’t look like a name" };
  const message = `Added “${clipText(alias.name, 40)}” as an alias of ${clipText(target.name, 40)}`;
  if (cand.entity === "faction") {
    const factions = data.factions.map((f) =>
      f.id === target.id ? { ...f, aliases: [...(f.aliases ?? []), alias.name] } : f,
    );
    return { ok: true, changed: true, data: { ...data, factions }, message };
  }
  if (cand.entity === "location") {
    const locations = data.world.locations.map((l) =>
      l.id === target.id ? { ...l, aliases: [...(l.aliases ?? []), alias.name] } : l,
    );
    return { ok: true, changed: true, data: { ...data, world: { ...data.world, locations } }, message };
  }
  const characters = data.characters.map((c) =>
    c.id === target.id ? { ...c, aliases: [...(c.aliases ?? []), alias.name] } : c,
  );
  return { ok: true, changed: true, data: { ...data, characters }, message };
}

/**
 * “Move to Factions”: the group-named Character card goes to the Bible's
 * Recycling Bin (restorable, links to it dropped as on delete) and a Faction
 * card takes its place — or, when a Faction with that name / alias already
 * exists, that card gets the old card's description and aliases instead.
 */
export function planMoveToFaction(data: StoryBibleData, action: MoveToFactionAction): ReviewPlan {
  const card = data.characters.find((c) => c.id === action.id);
  if (!card) return { ok: false, message: "That card is no longer in the Bible" };
  const removed = softDeleteCharacter(data, card.id);
  if (!removed.ok) return { ok: false, message: removed.reason };
  const next = removed.data;
  const name = card.name.trim();
  const key = foldName(name);
  const sources = [
    { text: (card.personality ?? "").trim(), field: "personality" },
    { text: (card.appearance ?? "").trim(), field: "appearance" },
  ].filter((s) => s.text);
  const description = sources.map((s) => s.text).join("\n\n");
  // Text hidden from AI on the Character stays hidden on the Faction.
  const hideDescription = sources.some((s) => isAiFieldHidden(card.aiHiddenFields, s.field));
  const withHidden = (hidden: string[] | undefined) =>
    hideDescription ? [...new Set([...(hidden ?? []), "description"])] : hidden;
  const image = card.portraitImageId ?? card.portraitImageIds?.[0];
  const existing = next.factions.find(
    (f) => foldName(f.name) === key || (f.aliases ?? []).some((a) => foldName(a) === key),
  );
  let factions: BibleFaction[];
  if (existing) {
    const have = new Set([foldName(existing.name), ...(existing.aliases ?? []).map(foldName)]);
    const addAliases = [name, ...(card.aliases ?? [])]
      .map((a) => a.trim())
      .filter((a) => a && !have.has(foldName(a)) && (have.add(foldName(a)), true));
    factions = next.factions.map((f) =>
      f.id === existing.id
        ? {
            ...f,
            ...(description ? { description: appendLine(f.description, description) } : {}),
            ...(addAliases.length ? { aliases: [...(f.aliases ?? []), ...addAliases] } : {}),
            ...(hideDescription ? { aiHiddenFields: withHidden(f.aiHiddenFields) } : {}),
            ...(!f.referenceImageId && image ? { referenceImageId: image } : {}),
          }
        : f,
    );
  } else {
    factions = [
      ...next.factions,
      newEmptyFaction({
        name,
        ...(card.aliases?.length ? { aliases: [...card.aliases] } : {}),
        description,
        type: factionTypeForName(name),
        ...(hideDescription ? { aiHiddenFields: ["description"] } : {}),
        ...(image ? { referenceImageId: image } : {}),
      }),
    ];
  }
  return {
    ok: true,
    changed: true,
    data: { ...next, factions },
    message: `Moved ${clipText(name, 40)} to Factions. The old Character card is in the Recycling Bin.`,
  };
}

/** Plan one resolve action for a queue item against `data` (pure). */
export function planReviewResolve(
  item: BibleSyncReviewItem,
  data: StoryBibleData,
  kind: ReviewResolveAction,
  opts?: { knownExtra?: KnownNameSource[] },
): ReviewPlan {
  const action = reviewPayloadAction(item);
  const nope: ReviewPlan = { ok: false, message: "This item can only be dismissed" };
  if (!action) return nope;
  if (kind === "apply") {
    if (action.type === "update") return planApplyUpdate(data, action, opts);
    if (action.type === "moveToFaction") return planMoveToFaction(data, action);
    if (action.type === "create" && action.entity === "character" && action.role.trim()) {
      return planApproveCreate(data, action, opts);
    }
    return nope;
  }
  if (kind === "createAnyway") {
    if (action.type === "create") return planCreateAnyway(data, action);
    if (action.type === "ambiguous" && action.candidate.type === "create") {
      return planCreateAnyway(data, action.candidate);
    }
    return nope;
  }
  if (action.type === "ambiguous") return planMergeAsAlias(data, action, opts);
  return nope;
}

// ── live-store wrapper ──────────────────────────────────────────────────────

/**
 * Resolve one queue item against the live Bible at click time. On success the
 * change is written (only that item's fields) and the item is removed via the
 * store's `dismiss`, so the same proposal doesn't come back on re-sync.
 */
export function resolveReviewItem(
  itemId: string,
  kind: ReviewResolveAction,
): { ok: boolean; message: string; undo?: ReviewUndo } {
  const sync = useBibleSyncStore.getState();
  const item = sync.reviewQueue.find((i) => i.id === itemId);
  if (!item) return { ok: false, message: "That review item is gone" };
  const live = useBibleStore.getState();
  if (!live.projectId || !live.hydrated) {
    return { ok: false, message: "Open the project to apply this" };
  }
  if (item.projectId != null && item.projectId !== live.projectId) {
    return { ok: false, message: "That item belongs to another project" };
  }
  const series = seriesNameSourceForProject(live.projectId);
  const plan = planReviewResolve(item, live.data, kind, {
    knownExtra: series ? [series.source] : [],
  });
  if (!plan.ok) return plan;
  if (plan.changed) live.setData(plan.data);
  useBibleSyncStore.getState().dismiss(itemId);
  // A move removes a card, which the field-level undo can't restore: no
  // Undo offered (the card is restorable from the Recycling Bin instead).
  const undoable = reviewPayloadAction(item)?.type !== "moveToFaction";
  const touched = plan.changed && undoable ? touchedCards(live.data, plan.data) : [];
  return {
    ok: true,
    message: plan.message,
    ...(touched.length ? { undo: { projectId: live.projectId, item, touched } } : {}),
  };
}

function sameJson(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Undo records already applied. */
const usedUndos = new WeakSet<ReviewUndo>();

/**
 * Undo one resolve (at most once): fields still holding the applied value get their old
 * value back (later user edits are kept); a card the resolve created is
 * removed only if untouched since. The item returns to the queue and is no
 * longer remembered as dismissed.
 */
export function undoReviewResolve(undo: ReviewUndo): { ok: boolean; message: string } {
  // One-shot (review M1): a second click (double toast click, stale toast
  // after the item was resolved again) must not revert a later resolve.
  if (usedUndos.has(undo)) return { ok: false, message: "Already undone" };
  const live = useBibleStore.getState();
  if (live.projectId !== undo.projectId || !live.hydrated) {
    return { ok: false, message: "Open that project to undo" };
  }
  usedUndos.add(undo);
  let data = live.data;
  let keptEdits = false;
  for (const t of undo.touched) {
    const list: Record<string, unknown>[] =
      t.entity === "character"
        ? data.characters
        : t.entity === "faction"
          ? data.factions
          : data.world.locations;
    const cur = list.find((x) => x.id === t.id);
    if (!cur) continue;
    let next: Record<string, unknown> | null;
    if (t.before === null) {
      if (!sameJson(cur, t.after)) {
        keptEdits = true;
        continue;
      }
      next = null;
    } else {
      const patch: Record<string, unknown> = { ...cur };
      for (const k of new Set([...Object.keys(t.before), ...Object.keys(t.after)])) {
        if (sameJson(t.before[k], t.after[k])) continue;
        if (!sameJson(cur[k], t.after[k])) {
          keptEdits = true;
          continue;
        }
        if (t.before[k] === undefined) delete patch[k];
        else patch[k] = t.before[k];
      }
      next = patch;
    }
    const replaced = next
      ? list.map((x) => (x.id === t.id ? next! : x))
      : list.filter((x) => x.id !== t.id);
    data =
      t.entity === "character"
        ? { ...data, characters: replaced as unknown as BibleCharacter[] }
        : t.entity === "faction"
          ? { ...data, factions: replaced as unknown as BibleFaction[] }
          : {
            ...data,
            world: { ...data.world, locations: replaced as unknown as StoryBibleData["world"]["locations"] },
          };
  }
  if (data !== live.data) live.setData(data);
  useBibleSyncStore.getState().restore(undo.item);
  return {
    ok: true,
    message: keptEdits ? "Undone (your later edits were kept)" : "Undone",
  };
}

/**
 * Restored (persisted) items still worth a decision against `data`: drops
 * updates whose target card is gone and creates whose name is already a
 * same-kind card (exact name/alias).
 */
export function pruneStaleReviewItems(
  items: BibleSyncReviewItem[],
  data: StoryBibleData,
): BibleSyncReviewItem[] {
  const idx = buildNameIndex(data);
  return items.filter((item) => {
    const action = reviewPayloadAction(item);
    if (!action) return true;
    if (action.type === "moveToFaction") {
      return data.characters.some((c) => c.id === action.id);
    }
    const inner = action.type === "ambiguous" ? action.candidate : action;
    if (inner.type === "update") return targetExists(data, inner.entity, inner.id);
    if (inner.type === "create") {
      return !idx.exact(inner.name).some((e) => e.entity === inner.entity);
    }
    return true;
  });
}

/** Queue items for the open project (the queue itself is app-wide). */
export function reviewItemsForProject(
  queue: BibleSyncReviewItem[],
  projectId: string | null | undefined,
): BibleSyncReviewItem[] {
  if (!projectId) return [];
  return queue.filter((i) => i.projectId == null || i.projectId === projectId);
}
