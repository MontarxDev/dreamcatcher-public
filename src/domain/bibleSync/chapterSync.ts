import { canUseAi } from "@/ai/canUseAi";
import { callAI, routeInfoOf } from "@/ai/router";
import { parseJsonLoose } from "@/domain/analyze/parseExtractJson";
import {
  applySafeCreates,
  buildNameIndex,
  sanitizeSyncNote,
  type SyncAction,
  type SyncEntity,
} from "@/domain/bibleSync/applyPolicy";
import {
  groupCardReviewActions,
  isGroupTypeHint,
  rerouteGroupCreate,
} from "@/domain/bibleSync/groupNames";
import {
  harvestNameEvidence,
  type NameEvidence,
} from "@/domain/bibleSync/harvestProperNames";
import {
  clipText,
  cleanSyncNameLine,
  foldName,
  nameTokens,
  parseSyncName,
  titlesConflict,
  type KnownNameSource,
  type NameIndex,
} from "@/domain/bibleSync/names";
import { syncActionsToReviewItems } from "@/domain/bibleSync/reviewQueue";
import {
  knownNamesWithSeries,
  seriesNameSourceForProject,
} from "@/domain/bibleSync/knownNames";
import { capChapterPlain, chapterSyncPlain } from "@/domain/bibleSync/chapterSyncText";
import type {
  BibleSyncReviewItem,
  SafeCreateResult,
} from "@/domain/bibleSync/types";
import type { StoryBibleData } from "@/domain/bible/types";
import { BIBLE_OFF_SYNC_MESSAGE } from "@/domain/bible/bibleOnOffCopy";
import { isExcludedFromAi } from "@/domain/projects/excludeFromAi";
import { useBibleStore } from "@/stores/bibleStore";
import { useProjectStore } from "@/stores/projectStore";
import { useBibleSyncStore } from "@/stores/bibleSyncStore";
import { toast } from "@/stores/toastStore";


const WORLD_RULES_MAX_CHARS = 360;

/** Short prompt ref (C1/L1/F1) → real Bible entity. */
export type SyncRefMap = Map<string, { entity: SyncEntity; id: string }>;

/** Faction names in the seed (names only; keeps the prompt small). */
const SEED_FACTIONS_MAX = 20;

function clipOneLine(text: string, maxChars: number): string {
  const line = text.replace(/\s+/g, " ").trim();
  if (line.length <= maxChars) return line;
  return `${line.slice(0, maxChars - 1).trimEnd()}…`;
}

/**
 * Compact Bible seed for the prompt: `C1=Name(Role)`, `L1=Name`, `F1=Name`
 * (factions, only when there are any), genre and a
 * capped world-rules line. Only names/roles/genre/rules are sent — never card
 * bodies, so per-card aiHiddenFields (personality/appearance/rel:/notes) are
 * never exposed. Short refs keep tokens low; they are mapped back to real ids.
 */
export function buildBibleSyncSeed(
  data: StoryBibleData,
  opts?: {
    /** Series Codex names (compact, names only) — already known, never create. */
    series?: KnownNameSource | null;
  },
): {
  seed: string;
  refs: SyncRefMap;
} {
  const refs: SyncRefMap = new Map();
  const chars = data.characters.slice(0, 40).map((c, i) => {
    const ref = `C${i + 1}`;
    refs.set(ref, { entity: "character", id: c.id });
    return `${ref}=${c.name}${c.role ? `(${c.role})` : ""}`;
  });
  const locs = data.world.locations.slice(0, 30).map((l, i) => {
    const ref = `L${i + 1}`;
    refs.set(ref, { entity: "location", id: l.id });
    return `${ref}=${l.name}`;
  });
  const factions = (data.factions ?? []).slice(0, SEED_FACTIONS_MAX).map((f, i) => {
    const ref = `F${i + 1}`;
    refs.set(ref, { entity: "faction", id: f.id });
    return `${ref}=${f.name}`;
  });
  const genre = [data.overview.genre, data.overview.subgenre]
    .filter(Boolean)
    .join(" / ");
  const rules = clipOneLine(data.world.magicRules ?? "", WORLD_RULES_MAX_CHARS);
  const seriesLine = formatSeriesNamesLine(data, opts?.series ?? null);
  const seed = [
    genre ? `Genre: ${genre}` : "",
    rules ? `World rules: ${rules}` : "",
    chars.length ? `Characters: ${chars.join(", ")}` : "Characters: (none)",
    locs.length ? `Locations: ${locs.join(", ")}` : "Locations: (none)",
    factions.length ? `Factions: ${factions.join(", ")}` : "",
    seriesLine,
  ]
    .filter(Boolean)
    .join("\n");
  return { seed, refs };
}

/** Compact series Codex names (not already in the project Bible). */
function formatSeriesNamesLine(
  data: StoryBibleData,
  series: KnownNameSource | null,
): string {
  if (!series) return "";
  const have = new Set([
    ...data.characters.map((c) => foldName(c.name)),
    ...data.world.locations.map((l) => foldName(l.name)),
    ...(data.factions ?? []).map((f) => foldName(f.name)),
  ]);
  const pick = (names: string[], max: number) => {
    const out: string[] = [];
    const seen = new Set<string>();
    for (const n of names) {
      const k = foldName(n);
      if (!k || have.has(k) || seen.has(k)) continue;
      seen.add(k);
      out.push(clipText(n, 60));
      if (out.length >= max) break;
    }
    return out;
  };
  const chars = pick(series.characters.map((c) => c.name), 40);
  const locs = pick(series.locations.map((l) => l.name), 30);
  if (!chars.length && !locs.length) return "";
  return [
    "Series Codex (already known; never create):",
    chars.length ? `characters ${chars.join(", ")}` : "",
    locs.length ? `${chars.length ? "; " : ""}places ${locs.join(", ")}` : "",
  ]
    .filter(Boolean)
    .join(" ");
}

export { seriesNameSourceForProject } from "@/domain/bibleSync/knownNames";

function asString(v: unknown): string {
  return typeof v === "string" ? v : v == null ? "" : String(v);
}

/**
 * N-M1: clean an AI name with the policy sanitizer before merging, so
 * "**Pip**" / "\"Pip\"" key the same as the harvested "Pip". A trailing
 * parenthetical ("Mara (the scout)") moves into the note. Names the filter
 * rejects keep their cleaned text so the policy can route them to review.
 */
function cleanAiName(
  rawName: string,
  rawNote: string,
): { name: string; note?: string } | null {
  const parsed = parseSyncName(rawName);
  if (parsed.ok) {
    // Unified title rule: the name stays as written ("Mrs. Hale", "Captain
    // Reyes"); matching treats the title-free form as the same card.
    const note = [rawNote.trim(), parsed.paren].filter(Boolean).join(" — ");
    return { name: parsed.name, note: note || undefined };
  }
  const name = parsed.cleaned || cleanSyncNameLine(rawName) || rawName.trim();
  if (!name) return null;
  return { name, note: rawNote || undefined };
}

/**
 * Parse plus a validity flag: `ok` is true only when the reply is a JSON
 * object with an `actions` array (or a bare array) — i.e. the AI answered,
 * even if with zero actions (N2-I3).
 */
export function parseChapterSyncResult(raw: string): {
  ok: boolean;
  actions: SyncAction[];
} {
  let data: unknown;
  try {
    data = parseJsonLoose(raw);
  } catch {
    return { ok: false, actions: [] };
  }
  if (!data || typeof data !== "object") return { ok: false, actions: [] };
  const root = data as Record<string, unknown>;
  const list = Array.isArray(root.actions)
    ? root.actions
    : Array.isArray(data)
      ? data
      : null;
  if (!list) return { ok: false, actions: [] };
  const out: SyncAction[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const type = asString(o.type);
    const entity = asString(o.entity);
    if (type === "create" && entity === "character") {
      const cleaned = cleanAiName(asString(o.name), asString(o.note));
      if (!cleaned) continue;
      const role = clipText(asString(o.role), 40);
      // Live-pass r2: a group name ("Old Guild") or a faction role hint is
      // never a Character (see groupNames).
      out.push(
        rerouteGroupCreate(
          {
            type: "create",
            entity: "character",
            // Missing role stays empty → review (never auto-applied).
            role,
            name: cleaned.name,
            note: cleaned.note,
            source: "ai",
          },
          isGroupTypeHint(role),
        ),
      );
      continue;
    }
    if (type === "create" && isGroupTypeHint(entity)) {
      // AI type hint: faction / organization → a Faction card.
      const cleaned = cleanAiName(asString(o.name), asString(o.note));
      if (!cleaned) continue;
      out.push(
        rerouteGroupCreate(
          { type: "create", entity: "character", role: "", name: cleaned.name, note: cleaned.note, source: "ai" },
          true,
        ),
      );
      continue;
    }
    if (type === "create" && entity === "location") {
      const cleaned = cleanAiName(asString(o.name), asString(o.note));
      if (!cleaned) continue;
      out.push({
        type: "create",
        entity: "location",
        name: cleaned.name,
        note: cleaned.note,
        source: "ai",
      });
      continue;
    }
    if (
      type === "update" &&
      (entity === "character" || entity === "location" || entity === "faction")
    ) {
      const id = asString(o.id).trim();
      const hint = asString(o.name).trim();
      if (!id && !hint) continue;
      const patch =
        o.patch && typeof o.patch === "object" && !Array.isArray(o.patch)
          ? (o.patch as Record<string, unknown>)
          : {};
      out.push({
        type: "update",
        entity,
        id,
        ...(hint ? { name: hint } : {}),
        patch,
      });
      continue;
    }
    if (type === "other" || type === "delete" || type === "relationship") {
      out.push({
        type: "other",
        reason: asString(o.reason) || type,
      });
    }
  }
  return { ok: true, actions: out };
}

type ExtractOpts = {
  plain: string;
  title: string;
  bible: StoryBibleData;
  signal?: AbortSignal;
  /** Pre-built seed (so callers can keep the ref map for id resolution). */
  seed?: string;
  /** Quiet idle run: the router may use the cheaper background model. */
  background?: boolean;
  /** Background sync part label ("part 2/3"), appended to the title line. */
  chunkLabel?: string;
};

/** System prompt of the chapter-sync extract (also used for Re-check all estimates). */
export const CHAPTER_SYNC_SYSTEM_PROMPT = [
  "You extract Story Bible sync actions from ONE chapter of fiction.",
  "Extract over invent. Stay inside the given Genre and World rules. Do not invent new factions, tech, or magic outside world rules.",
  "Chapter-only — never assume the rest of the book.",
  "Return ONLY JSON: {\"actions\":[...]} where each action is one of:",
  '- {"type":"create","entity":"character","role":"Supporting"|"Protagonist"|...,"name":"...","note":"optional one line"}',
  '- {"type":"create","entity":"location","name":"...","note":"optional one line"}',
  '- {"type":"create","entity":"faction","name":"...","note":"optional one line"} for groups (guilds, orders, crews, councils, houses) — never as characters',
  '- {"type":"update","entity":"character"|"location"|"faction","id":"C1|L1|F1 ref from the list","name":"...","patch":{...}}',
  '- {"type":"other","reason":"..."} for relationships, world rules, deletes, or ambiguous merges',
  "Names: short proper names only (max 60 chars), taken from the chapter TEXT — the chapter title is a label only, never a source of characters or locations. Notes: one short line.",
  "Prefer Supporting creates for new minor names. Never create a name already in the list; use update with its ref instead.",
  "No markdown fences, no commentary.",
].join(" ");

/** Reply budget of one chapter-sync call. */
export const CHAPTER_SYNC_MAX_TOKENS = 800;

export type ChapterSyncExtract = {
  answered: boolean;
  actions: SyncAction[];
  /** Characters sent (system + prompt); 0 when no request was made. */
  promptChars: number;
  /** Characters of the reply text. */
  replyChars: number;
  model: string | null;
  provider: string | null;
  /** The background model failed and the main model was asked too (2 requests, answered or not). */
  retried: boolean;
  /** Why the AI didn't answer: "no_key", "no valid reply", or a short error. */
  error: string | null;
};

function shortAiError(err: unknown): string {
  if (err instanceof Error && err.name === "MissingCloudKeyError") return "no_key";
  const msg = err instanceof Error ? err.message : typeof err === "string" ? err : "";
  return msg.replace(/\s+/g, " ").trim().slice(0, 80) || "no valid reply";
}

/**
 * Cheap chapter-only extract (extract over invent; stay inside Genre;
 * chapter-only; never the full book). `answered` is true when the AI returned
 * a valid JSON reply (even `{"actions":[]}`), false when it was unavailable,
 * failed, or replied with garbage (N2-I3).
 */
export async function extractChapterSyncResult(
  opts: ExtractOpts,
): Promise<ChapterSyncExtract> {
  const none: ChapterSyncExtract = {
    answered: false,
    actions: [],
    promptChars: 0,
    replyChars: 0,
    model: null,
    provider: null,
    retried: false,
    error: null,
  };
  if (!canUseAi()) return none;
  const seed = opts.seed ?? buildBibleSyncSeed(opts.bible).seed;
  const title = `${opts.title || "(untitled)"}${opts.chunkLabel ? ` (${opts.chunkLabel})` : ""}`;
  const prompt = [
    `Chapter title: ${title}`,
    seed,
    "",
    "Chapter text:",
    opts.plain,
    "",
    "JSON actions:",
  ].join("\n");
  const sent = { ...none, promptChars: CHAPTER_SYNC_SYSTEM_PROMPT.length + prompt.length };
  try {
    const result = await callAI({
      tool: "bible-suggest",
      system: CHAPTER_SYNC_SYSTEM_PROMPT,
      prompt,
      options: {
        temperature: 0.2,
        maxTokens: CHAPTER_SYNC_MAX_TOKENS,
        signal: opts.signal,
        ...(opts.background ? { background: true } : {}),
      },
    });
    const info = routeInfoOf(result);
    const routed = {
      ...sent,
      model: info?.model ?? null,
      provider: info?.provider ?? null,
      retried: info?.retried ?? false,
    };
    if (result.kind !== "text" || !result.text.trim()) {
      return { ...routed, error: "no valid reply" };
    }
    const parsed = parseChapterSyncResult(result.text);
    return {
      ...routed,
      answered: parsed.ok,
      actions: parsed.actions,
      replyChars: result.text.length,
      error: parsed.ok ? null : "no valid reply",
    };
  } catch (err) {
    const info = routeInfoOf(err);
    return {
      ...sent,
      model: info?.model ?? null,
      provider: info?.provider ?? null,
      retried: info?.retried ?? false,
      error: shortAiError(err),
    };
  }
}

/** Per-run caps, applied AFTER the evidence gate (N2-I1). */
export const HEURISTIC_MAX_CREATES = 6;
export const HEURISTIC_MAX_REVIEWS = 8;

/**
 * Evidence gate for harvested names (N-I1, N2-I1, N2-I3).
 * - Character with ≥2 strong occurrences (not sentence-initial, or in a
 *   name-like context: said/asked/told X, X's, X nodded, a title) →
 *   Supporting create, but ONLY when the AI is unavailable/failed. When the
 *   AI answered (even with zero actions) and didn't propose it, it goes to
 *   review.
 * - Character seen once, sentence-initial, no name-like context → dropped.
 * - Any other character → create held for review (weak evidence).
 * - Location (only ever after at/in/near/toward/from) or faction (group
 *   name) → held for review; it auto-creates only if the AI proposes the
 *   same card (merge drops the hold).
 * Caps: at most HEURISTIC_MAX_CREATES auto-creates (ranked by non-initial
 * hits; overflow is demoted to review) and HEURISTIC_MAX_REVIEWS review holds
 * (ranked by total hits). Output keeps first-appearance order.
 */
export function heuristicActionsFromEvidence(
  evidence: NameEvidence[],
  opts?: { aiAnswered?: boolean },
): SyncAction[] {
  const aiAnswered = opts?.aiAnswered === true;
  type Slot = { order: number; score: number; action: SyncAction };
  const creates: Slot[] = [];
  const reviews: Slot[] = [];
  // The card keeps the title as first written ("Captain Hook"); a title
  // seen only on later mentions of a bare name is noted.
  const noteFor = (e: NameEvidence) =>
    e.title && !foldName(e.name).startsWith(`${foldName(e.title)} `)
      ? `Addressed as ${clipText(e.title, 24)} ${clipText(e.name, 40)}`
      : undefined;
  const ctx = (e: NameEvidence) => (e.commonWord ? { nameContext: true as const } : {});
  /** Strong occurrences: mid-sentence or in a name-like context. */
  const strongOf = (e: NameEvidence) => e.strong ?? e.nonInitial;
  const hold = (e: NameEvidence, reason: string): SyncAction =>
    e.kind === "location" || e.kind === "faction"
      ? {
          type: "create",
          entity: e.kind,
          name: e.name,
          source: "heuristic",
          reviewReason: reason,
        }
      : {
          type: "create",
          entity: "character",
          role: "Supporting",
          name: e.name,
          ...(noteFor(e) ? { note: noteFor(e) } : {}),
          ...ctx(e),
          source: "heuristic",
          reviewReason: reason,
        };

  evidence.forEach((e, order) => {
    const shown = clipText(e.name, 40);
    if (e.kind === "location" || e.kind === "faction") {
      reviews.push({
        order,
        score: e.total,
        action: hold(
          e,
          e.kind === "faction"
            ? `"${shown}" looks like a faction / organization (heuristic only)`
            : e.preposition
            ? `Location guessed from "${e.preposition} ${shown}" (heuristic only)`
            : `Location guessed from place name "${shown}" (heuristic only)`,
        ),
      });
      return;
    }
    if (strongOf(e) >= 2) {
      if (aiAnswered) {
        reviews.push({
          order,
          score: e.total,
          action: hold(e, `"${shown}" seen ${e.total}× in chapter (not confirmed by AI)`),
        });
        return;
      }
      const note = noteFor(e);
      creates.push({
        order,
        score: strongOf(e) * 1000 + e.total,
        action: {
          type: "create",
          entity: "character",
          role: "Supporting",
          name: e.name,
          ...(note ? { note } : {}),
          ...ctx(e),
          source: "heuristic",
        },
      });
      return;
    }
    if (e.total <= 1 && strongOf(e) === 0) return; // too weak: drop
    reviews.push({
      order,
      score: e.total,
      action: hold(e, `"${shown}" seen ${e.total}× in chapter (weak heuristic evidence)`),
    });
  });

  const top = (list: Slot[], n: number) =>
    [...list].sort((a, b) => b.score - a.score || a.order - b.order).slice(0, n);
  const keptCreates = top(creates, HEURISTIC_MAX_CREATES);
  const overflow = creates
    .filter((c) => !keptCreates.includes(c))
    .map((c) => ({
      ...c,
      score: c.score / 1000,
      action: hold(
        evidence[c.order]!,
        `"${clipText(evidence[c.order]!.name, 40)}" seen ${evidence[c.order]!.total}× (over the per-sync auto-create limit)`,
      ),
    }));
  const keptReviews = top([...reviews, ...overflow], HEURISTIC_MAX_REVIEWS);
  return [...keptCreates, ...keptReviews]
    .sort((a, b) => a.order - b.order)
    .map((s) => s.action);
}

/**
 * Sync harvest (N2-I1): evidence over ALL capitalized candidates in the
 * window (no pre-gate cap), known-name fragments recognized as known.
 */
export function heuristicActionsFromPlain(
  plain: string,
  knownNames: Set<string>,
  opts?: { aiAnswered?: boolean; knownIndex?: NameIndex },
): SyncAction[] {
  const evidence = harvestNameEvidence(plain, knownNames, {
    max: Number.POSITIVE_INFINITY,
    skipFragments: true,
    knownIndex: opts?.knownIndex,
  });
  return heuristicActionsFromEvidence(evidence, opts);
}

/**
 * The model echoes the prompt's short refs (`C2`, `L3`, `F1`) in free-text
 * `other` reasons ("F2 monks keep old beacons"). Those reasons become review
 * card text, so swap each known ref for the card's real name.
 */
export function humanizeSyncRefs(
  actions: SyncAction[],
  refs: SyncRefMap,
  data: StoryBibleData,
): SyncAction[] {
  const nameOf = (entity: SyncEntity, id: string): string | null => {
    const list =
      entity === "character"
        ? data.characters
        : entity === "faction"
          ? (data.factions ?? [])
          : data.world.locations;
    const name = list.find((x) => x.id === id)?.name?.trim();
    return name ? name : null;
  };
  return actions.map((a) => {
    if (a.type !== "other" || !a.reason) return a;
    const reason = a.reason.replace(/(?<![A-Za-z0-9])[CLF]\d{1,3}(?![A-Za-z0-9])/g, (m) => {
      const ref = refs.get(m);
      return (ref && nameOf(ref.entity, ref.id)) || m;
    });
    return reason === a.reason ? a : { ...a, reason };
  });
}

/**
 * Validate AI `update` targets against the (live) Bible: short ref (C1/L1/F1) →
 * real id → name/alias hint. Anything unresolved becomes `ambiguous`.
 */
export function resolveUpdateTargets(
  actions: SyncAction[],
  refs: SyncRefMap,
  data: StoryBibleData,
): SyncAction[] {
  const fragments = buildNameIndex(data);
  const exists = (entity: SyncEntity, id: string) =>
    entity === "character"
      ? data.characters.some((c) => c.id === id)
      : entity === "faction"
        ? (data.factions ?? []).some((f) => f.id === id)
        : data.world.locations.some((l) => l.id === id);
  const hintHits = (entity: SyncEntity, hint: string) =>
    fragments.exact(hint).filter((h) => h.entity === entity);
  /** Hint names this card (exact, alias, or name fragment such as "Mara" ~ "Mara Voss"). */
  const hintMatchesCard = (
    entity: SyncEntity,
    id: string,
    hint: string,
  ) =>
    fragments
      .collisions(hint)
      .some((h) => h.entity === entity && h.id === id);

  return actions.map((a) => {
    if (a.type !== "update") return a;
    const raw = a.id.trim();
    const ref = refs.get(raw.toUpperCase());
    let targetId: string | null = null;
    if (ref && ref.entity === a.entity && exists(ref.entity, ref.id)) {
      targetId = ref.id;
    } else if (raw && exists(a.entity, raw)) {
      targetId = raw;
    }
    if (targetId) {
      // N-M2: ref/id and name hint must agree, else a human decides.
      if (a.name && !hintMatchesCard(a.entity, targetId, a.name)) {
        const others = hintHits(a.entity, a.name).map((h) => h.id);
        return {
          type: "ambiguous" as const,
          reason: `Target ${clipText(raw, 20)} and name "${clipText(a.name, 40)}" disagree`,
          candidate: { ...a, id: targetId },
          matchIds: [...new Set([targetId, ...others])],
        };
      }
      return { ...a, id: targetId };
    }
    for (const hint of [a.name, raw]) {
      if (!hint) continue;
      const hits = hintHits(a.entity, hint);
      if (hits.length === 1) return { ...a, id: hits[0]!.id };
      if (hits.length > 1) {
        return {
          type: "ambiguous" as const,
          reason: `"${clipText(hint, 40)}" matches several ${a.entity}s`,
          candidate: a,
          matchIds: hits.map((h) => h.id),
        };
      }
    }
    const partial = [a.name, raw]
      .filter((h): h is string => Boolean(h))
      .flatMap((h) => fragments.collisions(h))
      .filter((h) => h.entity === a.entity)
      .map((h) => h.id);
    return {
      type: "ambiguous" as const,
      reason: `Unknown ${a.entity} target "${clipText(a.name || raw, 40)}"`,
      candidate: a,
      ...(partial.length ? { matchIds: [...new Set(partial)] } : {}),
    };
  });
}

function actionKey(a: SyncAction): string {
  switch (a.type) {
    case "create":
      return `create:${foldName(cleanSyncNameLine(a.name) || a.name)}`;
    case "update":
      return `update:${a.entity}:${a.id}:${JSON.stringify(a.patch)}`;
    case "other":
      return `other:${a.reason}`;
    case "ambiguous":
      return `ambiguous:${a.reason}:${JSON.stringify(a.candidate)}`;
    case "moveToFaction":
      return `moveToFaction:${a.id}`;
  }
}

/** A create, or the create candidate inside an ambiguous action. */
function proposedCreate(
  a: SyncAction,
): { name: string; entity: SyncEntity } | null {
  if (a.type === "create") return { name: a.name, entity: a.entity };
  if (a.type === "ambiguous" && a.candidate.type === "create") {
    return { name: a.candidate.name, entity: a.candidate.entity };
  }
  return null;
}

function isTokenSubset(a: Set<string>, b: Set<string>): boolean {
  if (a.size === 0) return false;
  for (const t of a) if (!b.has(t)) return false;
  return true;
}

/**
 * Merge heuristic + AI proposals (N2-I2: AI precedence).
 * - AI actions go first; AI duplicates merge by normalized name.
 * - A heuristic create with the same normalized name as an AI create merges
 *   into it (prose casing kept, AI role/note win, heuristic hold dropped); a
 *   role disagreement becomes one `ambiguous` item. On a kind disagreement
 *   (character / location / faction) the AI's kind wins (N3-I1).
 * - A heuristic create whose tokens are a subset of a same-kind AI-proposed
 *   name ("Mara" vs AI "Mara Voss") folds into that AI proposal: no separate
 *   create or review item.
 */
export function mergeSyncActions(
  heuristic: SyncAction[],
  ai: SyncAction[],
): SyncAction[] {
  const out: SyncAction[] = [];
  const byKey = new Map<string, number>();
  /**
   * `first` and `second` agree on the name; returns an `ambiguous` item when
   * they disagree on entity or role. The candidate is the `keep` action
   * (the AI one), sanitized, with `displayName` as the fallback name.
   */
  const conflict = (
    first: Extract<SyncAction, { type: "create" }>,
    second: Extract<SyncAction, { type: "create" }>,
    keep: Extract<SyncAction, { type: "create" }>,
    displayName: string,
  ): SyncAction | null => {
    const candidate = sanitizeCreateForReview(keep, displayName);
    const shown = clipText(candidate.name, 40);
    if (first.entity !== second.entity) {
      return {
        type: "ambiguous",
        reason: `"${shown}" proposed as both ${first.entity} and ${second.entity}`,
        candidate,
      };
    }
    if (
      first.entity === "character" &&
      second.entity === "character" &&
      first.role.trim().toLowerCase() !== second.role.trim().toLowerCase()
    ) {
      return {
        type: "ambiguous",
        reason: `"${shown}" role unclear (${clipText(first.role, 20) || "none"} vs ${clipText(second.role, 20) || "none"})`,
        candidate,
      };
    }
    return null;
  };

  for (const a of ai) {
    const key = actionKey(a);
    const i = byKey.get(key);
    if (i === undefined) {
      byKey.set(key, out.length);
      out.push(a);
      continue;
    }
    const prev = out[i]!;
    if (a.type !== "create" || prev.type !== "create") continue; // exact dup
    const c = conflict(prev, a, a, prev.name);
    if (c) out[i] = c;
    // Same name/entity/role from the AI twice: keep the first.
  }

  const aiProposals = out
    .map(proposedCreate)
    .filter((c): c is { name: string; entity: SyncEntity } => c !== null)
    .map((c) => ({ entity: c.entity, name: c.name, tokens: nameTokens(c.name) }));

  for (const h of heuristic) {
    if (h.type !== "create") {
      out.push(h);
      continue;
    }
    const key = actionKey(h);
    const i = byKey.get(key);
    if (i !== undefined) {
      const prev = out[i]!;
      if (prev.type !== "create") continue; // AI item already needs review
      // N3-I1: the AI answered, so its kind wins a character-vs-location
      // conflict; the heuristic guess is dropped.
      if (prev.entity !== h.entity) continue;
      const c = conflict(h, prev, prev, h.name);
      if (c) {
        out[i] = c;
        continue;
      }
      // Keep the casing seen in the prose; AI wins on role/note. The AI
      // corroborates the name, so any heuristic review hold is dropped.
      const { reviewReason: _hold, ...agreed } = prev;
      const merged: SyncAction = { ...agreed, name: h.name, note: prev.note || h.note };
      // The prose confirms a common-word name ("said Will").
      if (merged.entity === "character" && h.entity === "character" && h.nameContext) {
        merged.nameContext = true;
      }
      out[i] = merged;
      continue;
    }
    // Fold same-kind fragments only ("Crane" → AI "Tobias Crane"); a person
    // never folds into an AI place ("Victoria" vs "Victoria Station").
    // "Mrs. Hale" never folds into the AI's "Mr. Hale".
    const hTokens = nameTokens(h.name);
    const into = aiProposals.find(
      (p) =>
        p.entity === h.entity &&
        !titlesConflict(h.name, p.name) &&
        isTokenSubset(hTokens, p.tokens),
    );
    if (into) {
      // Same person, prose wrote the title ("Captain Hook") and the AI the
      // bare form ("Hook"): keep the name as written in the prose.
      if (
        h.entity === "character" &&
        into.tokens.size === hTokens.size &&
        foldName(h.name) !== foldName(into.name) &&
        foldName(h.name).endsWith(` ${foldName(into.name)}`)
      ) {
        const j = out.findIndex(
          (a) => a.type === "create" && foldName(a.name) === foldName(into.name),
        );
        const target = j >= 0 ? out[j]! : null;
        if (target && target.type === "create") {
          out[j] = { ...target, name: h.name };
          into.name = h.name;
        }
      }
      continue;
    }
    byKey.set(key, out.length);
    out.push(h);
  }
  return out;
}

/** N-M3: validated/capped name + one-line note, no review hold. */
function sanitizeCreateForReview(
  a: Extract<SyncAction, { type: "create" }>,
  fallbackName: string,
): Extract<SyncAction, { type: "create" }> {
  const parsed = parseSyncName(a.name);
  const name = parsed.ok
    ? parsed.name
    : clipText(parsed.cleaned || cleanSyncNameLine(fallbackName), 60);
  const note = sanitizeSyncNote(a.note);
  const { reviewReason: _hold, ...rest } = a;
  return { ...rest, name, note: note || undefined };
}

/**
 * N-M4: fail closed like updateOutlineSummaryFromChapter — a missing or
 * deleted doc is refused, as is an excluded one.
 */
/**
 * False when the Bible store holds a different project than the one open
 * (lenient when either side is unknown, e.g. before any project opened).
 */
function bibleMatchesOpenProject(): boolean {
  const open = useProjectStore.getState().activeProjectId;
  const loaded = useBibleStore.getState().projectId;
  return !open || !loaded || open === loaded;
}

function docGate(
  documentId: string,
  flag?: boolean,
): "ok" | "excluded" | "missing" {
  if (flag) return "excluded";
  const doc = useProjectStore
    .getState()
    .documents.find((d) => d.id === documentId);
  if (!doc || doc.deletedAt) return "missing";
  if (isExcludedFromAi(doc)) return "excluded";
  return "ok";
}

export type ChapterSyncRunResult = SafeCreateResult & {
  reviewItems: BibleSyncReviewItem[];
  /** An AI request was made (whatever came back). */
  aiCalled: boolean;
  /** The AI returned a valid reply (even an empty action list). */
  aiAnswered: boolean;
  /** Why nothing ran (no AI call, no writes). */
  skipped?: "excluded" | "missing" | "bible_off" | "project" | "aborted" | "empty";
  /** Characters sent to the AI (system + prompt); 0 without a request. */
  promptChars?: number;
  replyChars?: number;
  model?: string | null;
  provider?: string | null;
  /** Background → main model retry (counts as 2 requests). */
  retried?: boolean;
  /** Why the AI didn't answer ("no_key", "no valid reply", short error). */
  aiError?: string | null;
};

export async function runChapterBibleSync(opts: {
  documentId: string;
  title: string;
  /** HTML or plain chapter body. */
  bodyHtmlOrPlain?: string;
  /** Plain body alias (task interface). */
  bodyPlain?: string;
  /** Caller hint; the document's own excludeFromAi flag is also checked. */
  excludeFromAi?: boolean;
  /** Manual (button) run: toasts. Idle/background runs stay silent. */
  manual: boolean;
  /** Idle run: ask the router for the background model. */
  background?: boolean;
  signal?: AbortSignal;
  /**
   * Background sync: this part's plain text is what gets checked (capped to
   * the same 3,500-word window) instead of the body's tail.
   */
  plainChunk?: string;
  /** Background sync: "part 2/3" on the prompt's title line. */
  chunkLabel?: string;
  /** false = local tier only (heuristics, no AI request). Default true. */
  allowAi?: boolean;
  /** "background" = the background engine (provenance stamp). */
  origin?: "background";
  /** Background sync: auto-creates left today; the rest go to review. */
  maxAutoCreates?: number;
  /** Background sync batch (Undo batch). */
  syncBatchId?: string;
}): Promise<ChapterSyncRunResult> {
  const nothing: ChapterSyncRunResult = {
    addedCharacters: 0,
    addedLocations: 0,
    addedFactions: 0,
    reviewQueued: 0,
    reviewItems: [],
    aiCalled: false,
    aiAnswered: false,
  };
  const skip = (why: NonNullable<ChapterSyncRunResult["skipped"]>): ChapterSyncRunResult => ({
    ...nothing,
    skipped: why,
  });

  const gate = docGate(opts.documentId, opts.excludeFromAi);
  if (gate !== "ok") {
    if (opts.manual) {
      toast(
        gate === "excluded"
          ? "This chapter is hidden from AI"
          : "Chapter not found",
      );
    }
    return skip(gate);
  }
  // N-M5: Story Bible off → no-op (no AI call, no writes).
  if (useBibleStore.getState().enabled === false) {
    if (opts.manual) toast(BIBLE_OFF_SYNC_MESSAGE);
    return skip("bible_off");
  }
  // The loaded Bible (and its on/off switch) must be the open project's:
  // while a project switch is still loading its Bible, the store holds the
  // previous project's, and nothing may be written into it.
  if (!bibleMatchesOpenProject()) return skip("project");
  if (opts.signal?.aborted) return skip("aborted");

  const rawBody = opts.bodyPlain ?? opts.bodyHtmlOrPlain ?? "";
  // Same capped tail the idle / manual hash covers (chapterSyncText); a
  // background part is already plain and bounded to the same window.
  const plain =
    opts.plainChunk !== undefined ? capChapterPlain(opts.plainChunk) : chapterSyncPlain(rawBody);
  if (!plain.trim()) {
    return skip("empty");
  }

  const start = useBibleStore.getState();
  const startProjectId = start.projectId;
  const startSeries = seriesNameSourceForProject(startProjectId);
  const { seed, refs } = buildBibleSyncSeed(start.data, {
    // Names go to the prompt only when the user lets the Codex into prompts.
    series: startSeries?.injectCodex ? startSeries.source : null,
  });

  let ai: ChapterSyncExtract | null = null;
  const aiCalled = opts.allowAi !== false && canUseAi();
  if (aiCalled) {
    ai = await extractChapterSyncResult({
      plain,
      title: opts.title,
      bible: start.data,
      signal: opts.signal,
      seed,
      background: opts.background,
      chunkLabel: opts.chunkLabel,
    });
  }
  const usage = {
    promptChars: ai?.promptChars ?? 0,
    replyChars: ai?.replyChars ?? 0,
    model: ai?.model ?? null,
    provider: ai?.provider ?? null,
    retried: ai?.retried ?? false,
    aiError: ai?.error ?? null,
  };
  // A request was made: callers still need its usage when the run bails.
  const bail = (why: NonNullable<ChapterSyncRunResult["skipped"]>): ChapterSyncRunResult => ({
    ...skip(why),
    aiCalled,
    ...usage,
  });

  // C1/M2: re-read live state after the await; bail on abort / project switch
  // / doc newly excluded. Never write a pre-await snapshot back.
  if (opts.signal?.aborted) return bail("aborted");
  const live = useBibleStore.getState();
  if (live.projectId !== startProjectId) return bail("project");
  if (live.enabled === false) return bail("bible_off");
  if (!bibleMatchesOpenProject()) return bail("project");
  const after = docGate(opts.documentId, opts.excludeFromAi);
  if (after !== "ok") return bail(after);
  const answered = ai?.answered ?? false;

  // Series Codex names are known too (local index only), so series cast
  // isn't duplicated into the project Bible.
  const series = seriesNameSourceForProject(live.projectId);
  const knownExtra = series ? [series.source] : [];
  const knownNames = knownNamesWithSeries(live.data, live.projectId);

  // N2-I3: heuristic-only auto-create only when the AI didn't answer.
  const heuristicActions = heuristicActionsFromPlain(plain, knownNames, {
    aiAnswered: answered,
    knownIndex: buildNameIndex(live.data, knownExtra),
  });
  const resolvedAi = humanizeSyncRefs(
    resolveUpdateTargets(ai?.actions ?? [], refs, live.data),
    refs,
    live.data,
  );
  const actions = mergeSyncActions(heuristicActions, resolvedAi);
  const result = applySafeCreates(live.data, actions, {
    knownExtra,
    maxCreates: opts.maxAutoCreates,
    origin:
      opts.origin === "background"
        ? {
            via: "background",
            documentId: opts.documentId,
            batchId: opts.syncBatchId ?? "background",
          }
        : undefined,
  });

  if (result.addedCharacters > 0 || result.addedLocations > 0 || result.addedFactions > 0) {
    live.setData(result.data);
  }

  // Older Character cards with group names ("Old Guild", filed before the
  // group-name routing) get a move-to-Factions review. Proposal only.
  const reviewActions = [...result.reviewActions, ...groupCardReviewActions(result.data)];

  // N2-M4: items the user already dismissed for this project stay dismissed.
  const syncStore = useBibleSyncStore.getState();
  const proposed = syncActionsToReviewItems(reviewActions, {
    documentId: opts.documentId,
    projectId: live.projectId,
  }).filter((item) => !syncStore.isDismissed(live.projectId, item.key));
  // N3-M5 / N4-M3: count and return only items the queue actually accepted
  // (not duplicates of already-queued keys).
  const queuedBefore = new Set(
    useBibleSyncStore.getState().reviewQueue.map((i) => i.id),
  );
  const reviewQueued = proposed.length > 0 ? syncStore.enqueue(proposed) : 0;
  const queuedAfter = new Set(
    useBibleSyncStore.getState().reviewQueue.map((i) => i.id),
  );
  const reviewItems = proposed.filter(
    (i) => queuedAfter.has(i.id) && !queuedBefore.has(i.id),
  );
  const added = result.addedCharacters + result.addedLocations + result.addedFactions;
  if (opts.manual) {
    toast(`Added ${added} · ${reviewQueued} need review.`);
  }

  return {
    addedCharacters: result.addedCharacters,
    addedLocations: result.addedLocations,
    addedFactions: result.addedFactions,
    reviewQueued,
    reviewItems,
    aiCalled,
    aiAnswered: answered,
    ...usage,
  };
}
