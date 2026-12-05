/**
 * Group / faction names (live-pass r2): "Old Guild", "Iron Company",
 * "Order of the Heron", "House Veyle" name organizations, not people.
 *
 * A group becomes a Faction card (Story Bible Factions tab). Heuristic first
 * (head nouns); an AI type hint (`entity`/`role` "faction", "organization",
 * …) is honored too. Never a Character. Older builds filed groups as World
 * cards whose note starts with "Faction / organization"; those are migrated to
 * Factions when a Bible loads (see bible/factionMigration).
 */
import type { StoryBibleData } from "@/domain/bible/types";
import type { SyncAction } from "@/domain/bibleSync/applyPolicy";
import {
  HONORIFICS,
  TITLE_WORDS,
  foldName,
  unifyNamePunctuation,
} from "@/domain/bibleSync/names";

/** Head nouns that make a proper name a group ("Old Guild", "Royal Navy"). */
export const GROUP_HEAD_WORDS = new Set(
  (
    "guild guilds company order council brotherhood sisterhood crew navy league syndicate " +
    "cartel clan tribe society cabal brigade legion army fleet watch guard union alliance " +
    "coalition consortium fellowship covenant conclave assembly senate parliament faction " +
    "gang militia regiment battalion corps"
  ).split(/\s+/),
);

function tokensOf(name: string): string[] {
  return unifyNamePunctuation(name ?? "")
    .trim()
    .split(/\s+/)
    .map((w) => foldName(w).replace(/^['"(]+|['".,;:!?)]+$/g, "").replace(/'s$/, ""))
    .filter(Boolean);
}

/**
 * The group head noun of `name`, or null when it doesn't read as a group:
 * - last word is a head noun ("Old Guild", "Harbor Council", "Guild");
 * - "<Head> of …" ("Order of the Heron", "Brotherhood of the Tide");
 * - "House <Name>" (a noble house; "Bleak House" stays a place).
 * A leading title ("Captain", "Brother") means a person.
 */
export function groupNameHead(name: string): string | null {
  let ws = tokensOf(name);
  if (ws[0] === "the") ws = ws.slice(1);
  if (ws.length === 0) return null;
  const first = ws[0]!.replace(/\.$/, "");
  if (TITLE_WORDS.has(first) || HONORIFICS.has(first)) return null;
  if (first === "house") return ws.length === 2 ? "house" : null;
  const last = ws[ws.length - 1]!;
  if (GROUP_HEAD_WORDS.has(last)) return last;
  if (ws.length >= 3 && GROUP_HEAD_WORDS.has(first) && ws[1] === "of") return first;
  return null;
}

const GROUP_HINT_RE = /^(?:factions?|organi[sz]ations?|orgs?|groups?|guilds?)$/;

/** AI type hint (entity / role) meaning a faction or organization. */
export function isGroupTypeHint(hint: string | null | undefined): boolean {
  const h = foldName(hint ?? "");
  if (!h) return false;
  return GROUP_HINT_RE.test(h) || /\bfaction\b|\borgani[sz]ation\b/.test(h);
}

/**
 * A character create for a group name (or with a group type hint) becomes a
 * faction create (same note); everything else is returned as is.
 */
export function rerouteGroupCreate(action: SyncAction, typeHint = false): SyncAction {
  if (action.type !== "create" || action.entity !== "character") return action;
  if (!typeHint && !groupNameHead(action.name)) return action;
  return {
    type: "create",
    entity: "faction",
    name: action.name,
    ...(action.note ? { note: action.note } : {}),
    ...(action.source ? { source: action.source } : {}),
    ...(action.reviewReason !== undefined ? { reviewReason: action.reviewReason } : {}),
  };
}

/**
 * Existing Character cards whose name reads as a group (e.g. "Old Guild",
 * filed before group-name routing): one move-to-Factions review proposal each.
 * Protected cards are the writer's deliberate choice and are left alone.
 * Local heuristic only (no AI); the caller filters dismissed keys.
 */
export function groupCardReviewActions(data: StoryBibleData): SyncAction[] {
  const out: SyncAction[] = [];
  for (const c of data.characters) {
    if (c.protected || !c.name.trim()) continue;
    if (!groupNameHead(c.name)) continue;
    out.push({ type: "moveToFaction", id: c.id, name: c.name.trim() });
  }
  return out;
}
