import { chunkHash } from "@/domain/bibleScan/chunkHash";

/**
 * Where a card came from when the background sync created it. `fp` is the
 * card's fingerprint at creation: while the card still matches it, "Undo
 * batch" may remove it; any edit makes it the user's card (never removed).
 */
export type SyncOrigin = {
  via: "background";
  documentId: string;
  at: string;
  batchId: string;
  fp: string;
};

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) {
    const arr = value.map(canonical).filter((v) => v !== undefined);
    return arr.length ? arr : undefined;
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(value).sort()) {
      const v = canonical((value as Record<string, unknown>)[k]);
      if (v !== undefined) out[k] = v;
    }
    return Object.keys(out).length ? out : undefined;
  }
  if (value === "" || value === null || value === false || value === undefined) return undefined;
  if (typeof value === "string") return value.trim() || undefined;
  return value;
}

/**
 * Stable fingerprint of a card's user-visible content: id and provenance
 * excluded, keys sorted, empty values dropped (so load-time defaults such as
 * `portraitImageIds: []` don't count as an edit).
 */
export function cardFingerprint(card: object): string {
  const { id: _id, syncOrigin: _origin, ...rest } = card as Record<string, unknown>;
  return chunkHash(JSON.stringify(canonical(rest) ?? {}));
}

/** Normalize a persisted syncOrigin; null when absent or malformed. */
export function parseSyncOrigin(raw: unknown): SyncOrigin | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (o.via !== "background") return null;
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  if (!str(o.batchId) || !str(o.fp)) return null;
  return {
    via: "background",
    documentId: str(o.documentId),
    at: str(o.at),
    batchId: str(o.batchId),
    fp: str(o.fp),
  };
}

/** True while the card still equals what the background sync created. */
export function unchangedSinceSync<T extends { syncOrigin?: SyncOrigin | null }>(card: T): boolean {
  const origin = card.syncOrigin;
  return Boolean(origin && origin.fp === cardFingerprint(card));
}

/** Stamp a freshly created card with its origin + fingerprint. */
export function stampSyncOrigin<T extends object>(
  card: T,
  origin: Omit<SyncOrigin, "fp">,
): T & { syncOrigin: SyncOrigin } {
  return { ...card, syncOrigin: { ...origin, fp: cardFingerprint(card) } };
}
