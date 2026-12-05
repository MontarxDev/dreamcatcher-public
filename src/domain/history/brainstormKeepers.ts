/**
 * Brainstorm Keepers — familiar keep/dismiss without writing the manuscript.
 * Keepers live on History cards (thumbs + pin); Apply is still explicit (Use in scene / Add to Bible).
 *
 * Cross-session: thumbs/pin keepers are snapshotted to localStorage (no secrets).
 * Non-keeper history remains session-only.
 */

export type HistoryKeeperCard = {
  id: string;
  /** Owning project; null/undefined = not tied to a project (shown everywhere). */
  projectId?: string | null;
  tool: string;
  status: string;
  content?: string;
  thumbs?: "up" | "down" | null;
  pinned?: boolean;
};

/** Extra fields used when snapshotting keepers for persist. */
export type KeeperPersistSource = HistoryKeeperCard & {
  projectId?: string | null;
  label?: string;
  promptSummary?: string;
  createdAt?: string;
  brainstormCategory?: string;
};

export type KeeperVote = "up" | "down" | null;

export type KeeperPatch = {
  thumbs: KeeperVote;
  pinned: boolean;
};

/** localStorage key for zustand history keepers slice. */
export const KEEPERS_PERSIST_KEY = "dreamcatcher.history.keepers";

/** Versioned envelope for serialize/parse (and graceful migration). */
export const KEEPERS_PERSIST_VERSION = 1;

/** Cap keepers retained across restarts (localStorage budget). */
export const MAX_PERSISTED_KEEPERS = 100;

/** Minimal card snapshot persisted across restarts (no secrets). */
export type PersistedKeeperCard = {
  id: string;
  projectId: string | null;
  tool: "brainstorm";
  label: string;
  promptSummary: string;
  content: string;
  status: "complete";
  createdAt: string;
  brainstormCategory?: string;
  thumbs: KeeperVote;
  pinned: boolean;
  kind: "text";
};

export type KeepersPersistEnvelope = {
  v: number;
  keepers: PersistedKeeperCard[];
};

/** History-card shape produced when rehydrating a keeper (subset + defaults). */
export type RestoredKeeperHistoryCard = {
  id: string;
  projectId: string | null;
  tool: "brainstorm";
  label: string;
  promptSummary: string;
  content: string;
  status: "complete";
  error?: undefined;
  chiclets: [];
  removedChicletIds: [];
  createdAt: string;
  brainstormCategory?: string;
  thumbs: KeeperVote;
  pinned: boolean;
  kind: "text";
};

/** Complete brainstorm idea that can be kept or dismissed. */
export function isBrainstormIdeaCard(card: HistoryKeeperCard): boolean {
  return card.tool === "brainstorm" && card.status === "complete";
}

/** Kept idea: thumbs-up and/or pinned brainstorm card with content. */
export function isBrainstormKeeper(card: HistoryKeeperCard): boolean {
  if (!isBrainstormIdeaCard(card)) return false;
  if (!card.content?.trim()) return false;
  return card.thumbs === "up" || card.pinned === true;
}

/** User dismissed this brainstorm idea (thumbs down). */
export function isBrainstormDismissed(card: HistoryKeeperCard): boolean {
  return isBrainstormIdeaCard(card) && card.thumbs === "down";
}

/**
 * Toggle or set a thumbs vote.
 * Same vote again → clear (null). Opposite vote → switch.
 */
export function nextThumbs(
  current: KeeperVote | undefined,
  vote: "up" | "down",
): KeeperVote {
  const cur = current ?? null;
  if (cur === vote) return null;
  return vote;
}

/**
 * Keep / dismiss / clear for a brainstorm card.
 * Keep → thumbs up + pinned. Dismiss → thumbs down + unpinned. Clear → neutral.
 * Does not mutate manuscript or Bible.
 */
export function applyKeeperVote(
  card: Pick<HistoryKeeperCard, "thumbs" | "pinned">,
  vote: "up" | "down",
): KeeperPatch {
  const next = nextThumbs(card.thumbs, vote);
  if (next === "up") {
    return { thumbs: "up", pinned: true };
  }
  if (next === "down") {
    return { thumbs: "down", pinned: false };
  }
  return { thumbs: null, pinned: false };
}

/** Explicit pin toggle for keepers (does not force thumbs down). */
export function applyKeeperPin(
  card: Pick<HistoryKeeperCard, "thumbs" | "pinned">,
  pinned: boolean,
): KeeperPatch {
  if (pinned) {
    return { thumbs: "up", pinned: true };
  }
  // Unpin: clear pin; leave thumbs unless it was only up-for-pin
  return {
    thumbs: card.thumbs === "up" ? null : (card.thumbs ?? null),
    pinned: false,
  };
}

export type HistoryListFilter = "all" | "keepers";

/**
 * Filter History for the right rail.
 * - keepers: only brainstorm keepers
 * - all + hideDismissed: drop thumbs-down brainstorm ideas
 */
/**
 * Cards that belong to `projectId` (plus project-less cards). `undefined`
 * keeps every card. Live-pass 6648a8a: a pinned keeper from another book
 * showed in History — with Use in scene / Add to Bible — for the open one.
 */
export function cardsForProject<T extends HistoryKeeperCard>(
  cards: T[],
  projectId: string | null | undefined,
): T[] {
  if (projectId === undefined) return cards;
  return cards.filter((c) => !c.projectId || c.projectId === projectId);
}

export function filterHistoryForView(
  allCards: HistoryKeeperCard[],
  opts: {
    filter: HistoryListFilter;
    hideDismissed?: boolean;
    /** Open project; omit to keep cards from every project. */
    projectId?: string | null;
  },
): HistoryKeeperCard[] {
  const cards = cardsForProject(allCards, opts.projectId);
  const hideDismissed = opts.hideDismissed ?? true;
  if (opts.filter === "keepers") {
    return cards.filter(isBrainstormKeeper);
  }
  if (!hideDismissed) return cards;
  return cards.filter((c) => !isBrainstormDismissed(c));
}

export function countBrainstormKeepers(
  cards: HistoryKeeperCard[],
  projectId?: string | null,
): number {
  return cardsForProject(cards, projectId).filter(isBrainstormKeeper).length;
}

/**
 * Settings "Clear session history": drop ephemeral History cards only.
 * Durable brainstorm keepers (thumbs-up / pinned) stay in memory and in
 * localStorage via partialize — must not wipe keepers with cards: [].
 */
export function cardsAfterSessionHistoryClear<T extends HistoryKeeperCard>(
  cards: T[],
): T[] {
  return cards.filter(isBrainstormKeeper);
}

function coerceThumbs(value: unknown): KeeperVote {
  if (value === "up" || value === "down" || value === null) return value;
  return null;
}

/** Snapshot a live card into a persistable keeper, or null if not a keeper. */
export function toPersistedKeeper(
  card: KeeperPersistSource,
): PersistedKeeperCard | null {
  if (!isBrainstormKeeper(card)) return null;
  const content = card.content?.trim() ?? "";
  if (!content) return null;
  const thumbs = coerceThumbs(card.thumbs);
  const pinned = card.pinned === true;
  return {
    id: card.id,
    projectId: card.projectId ?? null,
    tool: "brainstorm",
    label:
      typeof card.label === "string" && card.label.trim()
        ? card.label
        : "Brainstorm",
    promptSummary:
      typeof card.promptSummary === "string" ? card.promptSummary : "",
    content: card.content ?? content,
    status: "complete",
    createdAt:
      typeof card.createdAt === "string" && card.createdAt
        ? card.createdAt
        : new Date(0).toISOString(),
    ...(typeof card.brainstormCategory === "string" && card.brainstormCategory
      ? { brainstormCategory: card.brainstormCategory }
      : {}),
    thumbs: thumbs === "down" ? "up" : thumbs,
    pinned,
    kind: "text",
  };
}

/** Keepers only, newest-first order preserved, capped for storage. */
export function extractKeepersForPersist(
  cards: KeeperPersistSource[],
): PersistedKeeperCard[] {
  const out: PersistedKeeperCard[] = [];
  for (const card of cards) {
    const snap = toPersistedKeeper(card);
    if (!snap) continue;
    out.push(snap);
    if (out.length >= MAX_PERSISTED_KEEPERS) break;
  }
  return out;
}

/** Versioned JSON string for tests and manual storage. */
export function serializeKeepers(cards: KeeperPersistSource[]): string {
  const envelope: KeepersPersistEnvelope = {
    v: KEEPERS_PERSIST_VERSION,
    keepers: extractKeepersForPersist(cards),
  };
  return JSON.stringify(envelope);
}

/**
 * Coerce unknown stored payload into keepers.
 * Accepts: envelope `{v,keepers}`, zustand partial `{cards}`, or bare array.
 * Empty/invalid → [].
 */
export function normalizeKeepersPayload(parsed: unknown): PersistedKeeperCard[] {
  if (parsed == null) return [];

  let rows: unknown[] | null = null;
  if (Array.isArray(parsed)) {
    rows = parsed;
  } else if (typeof parsed === "object") {
    const o = parsed as Record<string, unknown>;
    if (Array.isArray(o.keepers)) rows = o.keepers;
    else if (Array.isArray(o.cards)) rows = o.cards;
  }
  if (!rows) return [];

  const out: PersistedKeeperCard[] = [];
  for (const row of rows) {
    const snap = coercePersistedKeeperRow(row);
    if (!snap) continue;
    out.push(snap);
    if (out.length >= MAX_PERSISTED_KEEPERS) break;
  }
  return out;
}

function coercePersistedKeeperRow(row: unknown): PersistedKeeperCard | null {
  if (!row || typeof row !== "object") return null;
  const o = row as Record<string, unknown>;
  if (typeof o.id !== "string" || !o.id) return null;
  if (typeof o.content !== "string" || !o.content.trim()) return null;
  if (o.tool != null && o.tool !== "brainstorm") return null;
  if (o.status != null && o.status !== "complete") return null;

  const thumbs = coerceThumbs(o.thumbs);
  const pinned = o.pinned === true;
  // Must still qualify as a keeper after coercion.
  if (thumbs !== "up" && !pinned) return null;

  return {
    id: o.id,
    projectId: typeof o.projectId === "string" ? o.projectId : null,
    tool: "brainstorm",
    label:
      typeof o.label === "string" && o.label.trim() ? o.label : "Brainstorm",
    promptSummary: typeof o.promptSummary === "string" ? o.promptSummary : "",
    content: o.content,
    status: "complete",
    createdAt:
      typeof o.createdAt === "string" && o.createdAt
        ? o.createdAt
        : new Date(0).toISOString(),
    ...(typeof o.brainstormCategory === "string" && o.brainstormCategory
      ? { brainstormCategory: o.brainstormCategory }
      : {}),
    thumbs: thumbs === "down" ? "up" : thumbs,
    pinned,
    kind: "text",
  };
}

/** Parse serialized keepers; never throws; empty on failure. */
export function parseKeepers(
  raw: string | null | undefined,
): PersistedKeeperCard[] {
  if (raw == null || raw === "") return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  return normalizeKeepersPayload(parsed);
}

/** Restore a history-card shaped object for the History rail. */
export function persistedKeeperToHistoryCard(
  snap: PersistedKeeperCard,
): RestoredKeeperHistoryCard {
  return {
    id: snap.id,
    projectId: snap.projectId,
    tool: "brainstorm",
    label: snap.label || "Brainstorm",
    promptSummary: snap.promptSummary || "",
    content: snap.content,
    status: "complete",
    chiclets: [],
    removedChicletIds: [],
    createdAt: snap.createdAt,
    ...(snap.brainstormCategory
      ? { brainstormCategory: snap.brainstormCategory }
      : {}),
    thumbs: snap.thumbs,
    pinned: snap.pinned,
    kind: "text",
  };
}

/**
 * Rehydrate: keep session cards; append persisted keepers not already present.
 * Session wins on id collision (live thumbs/content take precedence).
 */
export function mergePersistedKeepersIntoCards<T extends { id: string }>(
  sessionCards: T[],
  persisted: PersistedKeeperCard[],
): Array<T | RestoredKeeperHistoryCard> {
  const seen = new Set(sessionCards.map((c) => c.id));
  const merged: Array<T | RestoredKeeperHistoryCard> = [...sessionCards];
  for (const snap of persisted) {
    if (seen.has(snap.id)) continue;
    seen.add(snap.id);
    merged.push(persistedKeeperToHistoryCard(snap));
  }
  return merged;
}
