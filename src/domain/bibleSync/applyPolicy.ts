import { stampSyncOrigin, type SyncOrigin } from "@/domain/bibleScan/provenance";
import {
  newEmptyCharacter,
  newEmptyFaction,
  newId,
  type StoryBibleData,
} from "@/domain/bible/types";
import { factionTypeForName } from "@/domain/bible/factionMigration";
import {
  NAME_LIKE_STOP_WORDS,
  NameIndex,
  clipText,
  foldName,
  parseSyncName,
  resolvableMatchIds,
  type KnownEntry,
  type KnownNameSource,
} from "@/domain/bibleSync/names";
import { rerouteGroupCreate } from "@/domain/bibleSync/groupNames";

export type SyncAction =
  | {
      type: "create";
      entity: "character";
      /** Empty / missing role → review (never auto-applied). */
      role: string;
      name: string;
      note?: string;
      /** "heuristic" = local harvest (junk names are dropped, not reviewed). */
      source?: "heuristic" | "ai";
      /** Hold for review even when otherwise safe (e.g. weak heuristic evidence). */
      reviewReason?: string;
      /**
       * The chapter uses this common-word name ("Will", "May") in a
       * name-like context (said Will / Will's / Will nodded), so the name
       * filter accepts it.
       */
      nameContext?: boolean;
    }
  | {
      type: "create";
      entity: "location" | "faction";
      name: string;
      note?: string;
      source?: "heuristic" | "ai";
      reviewReason?: string;
    }
  | {
      type: "update";
      entity: SyncEntity;
      id: string;
      /** Optional target name hint from the model (used to resolve ids). */
      name?: string;
      patch: Record<string, unknown>;
    }
  | { type: "other"; reason: string }
  | {
      /**
       * An existing Character card whose name reads as a group ("Old Guild"):
       * proposes moving it to Factions. Review only, never applied
       * automatically (see groupNames.groupCardReviewActions).
       */
      type: "moveToFaction";
      /** Character card id. */
      id: string;
      name: string;
    }
  | {
      /** Needs a human decision: name collision, role/kind conflict, unresolved target. */
      type: "ambiguous";
      reason: string;
      candidate: SyncAction;
      matchIds?: string[];
    };

/** Story Bible card kinds chapter sync can create / update. */
export type SyncEntity = "character" | "location" | "faction";

export const SYNC_NOTE_MAX = 160;
export { SYNC_NAME_MAX, cleanSyncNameLine } from "@/domain/bibleSync/names";

function isCharacterRoleSupporting(role: string): boolean {
  return role.trim().toLowerCase() === "supporting";
}

/** Collapse to one line, strip markdown bullets, cap at ~160 chars. */
export function sanitizeSyncNote(raw: string | undefined): string {
  if (!raw) return "";
  const line = raw
    .replace(/^\s*(?:[-*•#>]+\s*)+/gm, "")
    .replace(/[*_`]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (line.length <= SYNC_NOTE_MAX) return line;
  return `${line.slice(0, SYNC_NOTE_MAX - 1).trimEnd()}…`;
}

export function classifySyncAction(
  action: SyncAction,
): "auto-create" | "review" {
  // New World places and Factions are low-risk (no role to get wrong).
  if (
    action.type === "create" &&
    (action.entity === "location" || action.entity === "faction")
  ) {
    return "auto-create";
  }
  if (
    action.type === "create" &&
    action.entity === "character" &&
    isCharacterRoleSupporting(action.role ?? "")
  ) {
    return "auto-create";
  }
  return "review";
}

export type { KnownEntry, KnownNameSource };

/** Project Bible as a name source (characters, locations, factions + aliases). */
export function bibleNameSource(data: StoryBibleData): KnownNameSource {
  return {
    characters: data.characters.map((c) => ({
      id: c.id,
      name: c.name,
      aliases: c.aliases,
    })),
    locations: data.world.locations.map((l) => ({
      id: l.id,
      name: l.name,
      aliases: l.aliases,
    })),
    factions: (data.factions ?? []).map((f) => ({
      id: f.id,
      name: f.name,
      aliases: f.aliases,
    })),
  };
}

/** Normalized name index over the Bible (+ extra sources such as series Codex). */
export function buildNameIndex(
  data: StoryBibleData,
  extra: KnownNameSource[] = [],
): NameIndex {
  return new NameIndex([bibleNameSource(data), ...extra]);
}

const REASON_NAME_MAX = 40;

function stripHold<T extends SyncAction>(a: T): T {
  if (a.type !== "create" || a.reviewReason === undefined) return a;
  const { reviewReason: _drop, ...rest } = a;
  return rest as T;
}

/**
 * Policy chokepoint. Auto-applies only genuinely NEW Supporting characters,
 * World locations and Factions (validated name + one-line note). Everything uncertain becomes an
 * `ambiguous` review action:
 * - name collides with an existing name/alias/location/series entry, including
 *   fragments ("Mara" vs "Mara Voss") and in-batch duplicates;
 * - AI name the filter can't recognize ("unrecognized name");
 * - creates flagged with `reviewReason` (weak heuristic evidence).
 * Heuristic junk names, heuristic names overlapping only other in-batch
 * proposals, and letter-less strings are dropped.
 */
export function applySafeCreates(
  data: StoryBibleData,
  actions: SyncAction[],
  opts?: {
    knownExtra?: KnownNameSource[];
    /**
     * Background sync: at most this many auto-creates (daily limit left);
     * the rest go to review. Undefined = no limit (idle / manual / Analyze).
     */
    maxCreates?: number;
    /** Background sync: stamp created cards with their provenance (Undo batch). */
    origin?: Omit<SyncOrigin, "fp" | "at"> & { at?: string };
  },
): {
  data: StoryBibleData;
  addedCharacters: number;
  addedLocations: number;
  addedFactions: number;
  reviewActions: SyncAction[];
  /**
   * PR40 M5: creates skipped because the exact (normalized) name already
   * names a same-kind card in this project's Bible (or one created earlier
   * in this batch). Nothing to add and nothing to review.
   */
  skippedExisting: { name: string; entity: SyncEntity; id: string }[];
} {
  let addedCharacters = 0;
  let addedLocations = 0;
  let addedFactions = 0;
  const reviewActions: SyncAction[] = [];
  const skippedExisting: { name: string; entity: SyncEntity; id: string }[] = [];
  const factions = data.factions ?? [];
  const projectIds = new Set<string>([
    ...data.characters.map((c) => c.id),
    ...data.world.locations.map((l) => l.id),
    ...factions.map((f) => f.id),
  ]);
  const next: StoryBibleData = {
    ...data,
    characters: [...data.characters],
    world: { ...data.world, locations: [...data.world.locations] },
    factions: [...factions],
  };
  const known = buildNameIndex(data, opts?.knownExtra ?? []);
  /** Ids of cards created by this call. */
  const batchIds = new Set<string>();

  // N2-M1: names held by `ambiguous` items (role/kind conflicts, unresolved
  // targets) are reserved up front, so a superset/subset create in the same
  // batch ("Tobias Crane" vs ambiguous "Tobias") goes to review too.
  for (const raw of actions) {
    if (raw.type !== "ambiguous" || raw.candidate.type !== "create") continue;
    const cand = raw.candidate;
    const p = parseSyncName(cand.name);
    const name = p.ok ? p.name : p.cleaned;
    if (name) known.add(name, { entity: cand.entity, id: `pending:${foldName(name)}` });
  }

  for (const input of actions) {
    // Live-pass r2: a group name is never filed as a Character.
    const raw = rerouteGroupCreate(input);
    if (raw.type !== "create") {
      reviewActions.push(raw);
      continue;
    }
    let parsed = parseSyncName(raw.name);
    if (!parsed.ok && parsed.hard) continue; // no letters at all
    // Common-word names ("Will", "May") confirmed by a name-like context.
    const commonWordText =
      !parsed.ok &&
      raw.entity === "character" &&
      parsed.reason === "common word" &&
      NAME_LIKE_STOP_WORDS.has(foldName(parsed.cleaned))
        ? parsed.cleaned
        : null;
    const commonWord = commonWordText !== null;
    if (commonWordText !== null && raw.entity === "character" && raw.nameContext) {
      parsed = { ok: true, name: commonWordText };
    }
    const display = parsed.ok ? parsed.name : clipText(parsed.cleaned, 60);
    const note = sanitizeSyncNote(
      [raw.note, parsed.ok ? parsed.paren : undefined].filter(Boolean).join(" — "),
    );
    const { nameContext: _ctx, ...rawNoCtx } = raw as Extract<SyncAction, { type: "create"; entity: "character" }>;
    const cleanAction = stripHold({
      ...rawNoCtx,
      name: display,
      note: note || undefined,
    } as SyncAction) as Extract<SyncAction, { type: "create" }>;
    const shown = clipText(display, REASON_NAME_MAX);

    // PR40 M5: the exact (normalized) name already is a same-kind card in
    // this Bible (name or alias), or was just created in this batch: the
    // proposal adds nothing, so skip it instead of queueing a review.
    const sameCard = known
      .exact(display)
      .find(
        (e) =>
          e.entity === cleanAction.entity &&
          (projectIds.has(e.id) || batchIds.has(e.id)),
      );
    if (sameCard) {
      skippedExisting.push({ name: display, entity: sameCard.entity, id: sameCard.id });
      continue;
    }

    // N-C1: exact, alias, fragment/token and in-batch collisions → review.
    const hits = known.collisions(display, cleanAction.entity);
    if (hits.length > 0) {
      const matchIds = resolvableMatchIds(hits);
      // N2-I2: a heuristic name that only overlaps other proposals in this
      // batch (queued or just created) adds nothing — it folds into them
      // (no create, no review).
      if (
        raw.source === "heuristic" &&
        hits.every((h) => h.id.startsWith("pending:") || batchIds.has(h.id))
      ) {
        continue;
      }
      reviewActions.push({
        type: "ambiguous",
        reason:
          matchIds.length > 0
            ? `"${shown}" may match an existing Bible name`
            : `"${shown}" duplicates another proposal in this sync`,
        candidate: cleanAction,
        matchIds,
      });
      continue;
    }

    const reserve = (entry: KnownEntry) => known.add(display, entry);

    if (!parsed.ok) {
      if (raw.source === "heuristic") continue; // harvest junk: drop
      reviewActions.push({
        type: "ambiguous",
        reason: commonWord
          ? `"${shown}" is also a common word — confirm it's a name`
          : `unrecognized name "${shown}"`,
        candidate: cleanAction,
      });
      reserve({ entity: raw.entity, id: `pending:${foldName(display)}` });
      continue;
    }

    if (raw.reviewReason) {
      reviewActions.push({
        type: "ambiguous",
        reason: clipText(raw.reviewReason, 120),
        candidate: cleanAction,
      });
      reserve({ entity: raw.entity, id: `pending:${foldName(display)}` });
      continue;
    }

    if (classifySyncAction(cleanAction) !== "auto-create") {
      reviewActions.push(cleanAction);
      // Reserve the name so a later Supporting create for it can't slip through.
      reserve({ entity: raw.entity, id: `pending:${foldName(display)}` });
      continue;
    }

    if (
      opts?.maxCreates !== undefined &&
      addedCharacters + addedLocations + addedFactions >= Math.max(0, opts.maxCreates)
    ) {
      reviewActions.push({
        type: "ambiguous",
        reason: `"${shown}" held for review — daily background auto-create limit reached`,
        candidate: cleanAction,
      });
      reserve({ entity: raw.entity, id: `pending:${foldName(display)}` });
      continue;
    }
    const stamp = <T extends object>(card: T): T =>
      opts?.origin
        ? stampSyncOrigin(card, { ...opts.origin, at: opts.origin.at ?? new Date().toISOString() })
        : card;

    if (cleanAction.entity === "character") {
      const c = stamp(
        newEmptyCharacter({
          name: display,
          role: "Supporting",
          personality: note,
        }),
      );
      next.characters.push(c);
      batchIds.add(c.id);
      reserve({ entity: "character", id: c.id });
      addedCharacters += 1;
    } else if (cleanAction.entity === "faction") {
      const f = stamp(
        newEmptyFaction({
          name: display,
          description: note,
          type: factionTypeForName(display),
        }),
      );
      next.factions.push(f);
      batchIds.add(f.id);
      reserve({ entity: "faction", id: f.id });
      addedFactions += 1;
    } else {
      const id = newId("loc");
      next.world.locations.push(stamp({ id, name: display, notes: note }));
      batchIds.add(id);
      reserve({ entity: "location", id });
      addedLocations += 1;
    }
  }
  return {
    data: next,
    addedCharacters,
    addedLocations,
    addedFactions,
    reviewActions,
    skippedExisting,
  };
}
