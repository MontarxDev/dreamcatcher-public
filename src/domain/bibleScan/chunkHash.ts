/**
 * Chapter-part content hash: `v1:<djb2>:<fnv1a>` over the whitespace-
 * normalized text (~64 bits). Bump {@link CHUNK_HASH_VERSION} when the chunker
 * or the sync prompt changes on purpose: every part then looks new (the local
 * tier re-runs for free; the AI tier still obeys the backfill policy + cap).
 */
export const CHUNK_HASH_VERSION = "v1";

function normalize(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** djb2-xor, unsigned 32-bit (same family as bibleSync/contentHash). */
export function djb2(s: string): number {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h) ^ s.charCodeAt(i);
  return h >>> 0;
}

/** FNV-1a, unsigned 32-bit. */
export function fnv1a(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function chunkHash(text: string): string {
  const s = normalize(text);
  return `${CHUNK_HASH_VERSION}:${djb2(s).toString(16)}:${fnv1a(s).toString(16)}`;
}
