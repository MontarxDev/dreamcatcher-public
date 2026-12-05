/**
 * Cross-restart persistence for History cards (Item 3).
 *
 * What is saved: COMPLETE text cards (un-kept ones included) so a restart does
 * not wipe the writer's history. What is never saved: pending / error /
 * cancelled cards, image cards (data URLs are large), dismissed brainstorm
 * ideas, anything over the per-card cap, and anything that is not on the
 * whitelist below — so Preview decoration state, abort controllers or stray
 * fields can never reach storage (the Preview is a ProseMirror decoration,
 * `src/lib/rewritePreview.ts`, not card data).
 *
 * Bounds (oldest NON-keepers go first; keepers are never evicted for space):
 *  - retention: non-keepers older than HISTORY_RETENTION_DAYS are dropped
 *  - count: at most MAX_PERSISTED_HISTORY_CARDS non-keepers
 *  - bytes: the serialized payload stays within MAX_PERSISTED_HISTORY_BYTES
 *
 * Keepers (brainstorm thumbs-up / pinned) keep their existing minimal shape,
 * cap (MAX_PERSISTED_KEEPERS) and storage key; they never expire. The payload
 * stays `{cards: [...]}`, so an older build reading it still finds its
 * keepers (migration is in `normalizeHistoryPayload`: legacy keepers-only
 * payloads load unchanged).
 *
 * Stored Replace anchors (sourceFrom/To) are only a starting point: they go
 * stale across a restart, and Replace / Preview re-verify the range against
 * the live chapter text and refuse honestly when it no longer matches
 * (`resolveHistoryAnchor`), so a restored card can never edit the wrong text.
 */
import {
  isBrainstormDismissed,
  isBrainstormKeeper,
  normalizeKeepersPayload,
  persistedKeeperToHistoryCard,
  toPersistedKeeper,
  MAX_PERSISTED_KEEPERS,
  type PersistedKeeperCard,
} from "@/domain/history/brainstormKeepers";
import type { HistoryCard } from "@/domain/history/types";

export const HISTORY_RETENTION_DAYS = 30;
export const MAX_PERSISTED_HISTORY_CARDS = 200;
/** Serialized JSON budget (chars) — well under the ~5 MB localStorage quota. */
export const MAX_PERSISTED_HISTORY_BYTES = 1_000_000;
/** A card with more content than this is not saved (never truncated). */
export const MAX_PERSISTED_CARD_CHARS = 50_000;

const DAY_MS = 86_400_000;

/** The whitelisted, JSON-safe subset of a HistoryCard that is stored. */
export type PersistedHistoryCard = Pick<
  HistoryCard,
  | "id"
  | "projectId"
  | "tool"
  | "label"
  | "promptSummary"
  | "content"
  | "createdAt"
  | "beforeSnippet"
  | "sourceFrom"
  | "sourceTo"
  | "sourceTruncated"
  | "sourceDocumentId"
  | "providerUsed"
  | "providerFallback"
  | "brainstormCategory"
  | "presetId"
  | "bibleSuggestTarget"
  | "seriesNextBook"
  | "snapshotId"
  | "snapshotDocumentId"
> & {
  status: "complete";
  kind: "text";
  thumbs: "up" | "down" | null;
  pinned: boolean;
  chiclets: HistoryCard["chiclets"];
  removedChicletIds: string[];
};

type CardLike = Partial<HistoryCard> & { id: string };

/** Can this card be written to storage at all? */
export function isPersistableHistoryCard(card: CardLike): boolean {
  if (!card || typeof card.id !== "string" || !card.id) return false;
  if (card.status !== "complete") return false;
  if (card.kind === "image") return false;
  const content = card.content;
  if (typeof content !== "string" || !content.trim()) return false;
  if (content.length > MAX_PERSISTED_CARD_CHARS) return false;
  if (card.tool === "brainstorm" && isBrainstormDismissed(card as never)) return false;
  return true;
}

function createdMs(c: { createdAt?: unknown }): number {
  const t = typeof c.createdAt === "string" ? Date.parse(c.createdAt) : NaN;
  return Number.isFinite(t) ? t : 0;
}

const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);
const num = (v: unknown): number | undefined =>
  typeof v === "number" && Number.isFinite(v) ? v : undefined;

function cleanChiclets(v: unknown): HistoryCard["chiclets"] {
  if (!Array.isArray(v)) return [];
  return v.filter(
    (c): c is HistoryCard["chiclets"][number] =>
      !!c &&
      typeof c === "object" &&
      typeof (c as { id?: unknown }).id === "string" &&
      typeof (c as { label?: unknown }).label === "string",
  );
}

/** Copy only whitelisted fields of a (live or stored) card; null if unusable. */
function snapshotCard(raw: unknown): PersistedHistoryCard | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (typeof o.id !== "string" || !o.id) return null;
  if (o.status !== "complete") return null;
  if (typeof o.content !== "string" || !o.content.trim()) return null;
  if (o.content.length > MAX_PERSISTED_CARD_CHARS) return null;
  if (o.kind === "image") return null;
  if (typeof o.tool !== "string" || !o.tool) return null;
  const seriesNextBook =
    o.seriesNextBook &&
    typeof o.seriesNextBook === "object" &&
    typeof (o.seriesNextBook as { seriesId?: unknown }).seriesId === "string"
      ? (o.seriesNextBook as HistoryCard["seriesNextBook"])
      : undefined;
  const target =
    o.bibleSuggestTarget && typeof o.bibleSuggestTarget === "object"
      ? (o.bibleSuggestTarget as HistoryCard["bibleSuggestTarget"])
      : undefined;
  const from = num(o.sourceFrom);
  const to = num(o.sourceTo);
  const out: PersistedHistoryCard = {
    id: o.id,
    projectId: typeof o.projectId === "string" ? o.projectId : null,
    tool: o.tool,
    label: str(o.label) ?? "",
    promptSummary: str(o.promptSummary) ?? "",
    content: o.content,
    status: "complete",
    createdAt: str(o.createdAt) || new Date(0).toISOString(),
    kind: "text",
    thumbs: o.thumbs === "up" || o.thumbs === "down" ? o.thumbs : null,
    pinned: o.pinned === true,
    chiclets: cleanChiclets(o.chiclets),
    removedChicletIds: Array.isArray(o.removedChicletIds)
      ? o.removedChicletIds.filter((x): x is string => typeof x === "string")
      : [],
  };
  if (str(o.beforeSnippet) !== undefined) out.beforeSnippet = str(o.beforeSnippet);
  if (from !== undefined && to !== undefined && to > from) {
    out.sourceFrom = from;
    out.sourceTo = to;
  }
  if (o.sourceTruncated === true) out.sourceTruncated = true;
  if (typeof o.sourceDocumentId === "string") out.sourceDocumentId = o.sourceDocumentId;
  if (str(o.providerUsed)) out.providerUsed = str(o.providerUsed);
  if (typeof o.providerFallback === "boolean") out.providerFallback = o.providerFallback;
  if (str(o.brainstormCategory)) out.brainstormCategory = str(o.brainstormCategory);
  if (str(o.presetId)) out.presetId = str(o.presetId);
  if (target) out.bibleSuggestTarget = target;
  if (seriesNextBook) out.seriesNextBook = seriesNextBook;
  if (str(o.snapshotId) && str(o.snapshotDocumentId)) {
    out.snapshotId = str(o.snapshotId);
    out.snapshotDocumentId = str(o.snapshotDocumentId);
  }
  return out;
}

/** Newest-first non-keeper selection within retention + count caps. */
function selectNonKeepers<T extends { id: string; createdAt?: unknown }>(
  rows: T[],
  now: number,
): T[] {
  const cutoff = now - HISTORY_RETENTION_DAYS * DAY_MS;
  return rows
    .filter((r) => createdMs(r) >= cutoff)
    .sort((a, b) => createdMs(b) - createdMs(a))
    .slice(0, MAX_PERSISTED_HISTORY_CARDS);
}

/**
 * Cards to write: every keeper (capped, never expired) + the newest
 * non-keepers within the retention/count/byte bounds. Output keeps the input
 * (store, newest-first) order.
 */
export function extractHistoryForPersist(
  cards: ReadonlyArray<CardLike>,
  now: number = Date.now(),
): Array<PersistedHistoryCard | PersistedKeeperCard> {
  const keeperIds = new Set<string>();
  const byId = new Map<string, PersistedHistoryCard | PersistedKeeperCard>();
  let keeperCount = 0;
  for (const c of cards) {
    if (keeperCount >= MAX_PERSISTED_KEEPERS) break;
    if (!isBrainstormKeeper(c as never)) continue;
    const k = toPersistedKeeper(c as never);
    if (!k) continue;
    keeperIds.add(k.id);
    byId.set(k.id, k);
    keeperCount += 1;
  }

  const nonKeepers: PersistedHistoryCard[] = [];
  for (const c of cards) {
    if (keeperIds.has(c.id) || !isPersistableHistoryCard(c)) continue;
    const snap = snapshotCard(c);
    if (snap) nonKeepers.push(snap);
  }
  let chosen = selectNonKeepers(nonKeepers, now);
  for (const n of chosen) byId.set(n.id, n);

  const build = () => cards.map((c) => byId.get(c.id)).filter(Boolean) as Array<
    PersistedHistoryCard | PersistedKeeperCard
  >;
  let out = build();
  // Byte budget: drop the OLDEST non-keepers until it fits (keepers stay).
  while (chosen.length > 0 && JSON.stringify(out).length > MAX_PERSISTED_HISTORY_BYTES) {
    const oldest = chosen[chosen.length - 1]!;
    byId.delete(oldest.id);
    chosen = chosen.slice(0, -1);
    out = build();
  }
  return out;
}

/**
 * Parse whatever is in storage into restorable cards. Accepts the current
 * `{cards}`, the older keepers envelope `{v, keepers}` and a bare array;
 * keeper rows go through the original keeper normalizer (so legacy payloads
 * load unchanged and never expire). Never throws.
 */
export function normalizeHistoryPayload(
  parsed: unknown,
  now: number = Date.now(),
): HistoryCard[] {
  let rows: unknown[] | null = null;
  if (Array.isArray(parsed)) rows = parsed;
  else if (parsed && typeof parsed === "object") {
    const o = parsed as Record<string, unknown>;
    if (Array.isArray(o.cards)) rows = o.cards;
    else if (Array.isArray(o.keepers)) rows = o.keepers;
  }
  if (!rows) return [];

  const out: HistoryCard[] = [];
  const seen = new Set<string>();
  const cutoff = now - HISTORY_RETENTION_DAYS * DAY_MS;
  let keepers = 0;
  let others = 0;
  for (const row of rows) {
    const keeper = normalizeKeepersPayload([row])[0];
    if (keeper) {
      if (seen.has(keeper.id) || keepers >= MAX_PERSISTED_KEEPERS) continue;
      seen.add(keeper.id);
      keepers += 1;
      out.push(persistedKeeperToHistoryCard(keeper) as unknown as HistoryCard);
      continue;
    }
    const snap = snapshotCard(row);
    if (!snap || seen.has(snap.id)) continue;
    if (snap.tool === "brainstorm" && snap.thumbs === "down") continue;
    if (createdMs(snap) < cutoff) continue;
    if (others >= MAX_PERSISTED_HISTORY_CARDS) continue;
    seen.add(snap.id);
    others += 1;
    out.push({ ...snap, pinned: false } as HistoryCard);
  }
  return out;
}
