import { FUZZY_NAME_THRESHOLD } from "@/domain/analyze/types";
import { foldName } from "@/domain/bibleSync/names";

/**
 * Shared name key (bibleSync `foldName`): trim, collapse whitespace,
 * casefold, strip accents, unify apostrophes/hyphens — so Analyze, chapter
 * sync, chips and the series Codex agree on "Zoë O’Brien" = "Zoe O'Brien".
 */
export function normalizeName(name: string): string {
  return foldName(name ?? "");
}

/** Levenshtein distance between two strings. */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const rows = a.length + 1;
  const cols = b.length + 1;
  const prev = new Array<number>(cols);
  const cur = new Array<number>(cols);
  for (let j = 0; j < cols; j++) prev[j] = j;
  for (let i = 1; i < rows; i++) {
    cur[0] = i;
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(cur[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j < cols; j++) prev[j] = cur[j];
  }
  return prev[b.length];
}

/** Similarity ratio in [0, 1] from Levenshtein. */
export function nameSimilarity(a: string, b: string): number {
  const na = normalizeName(a);
  const nb = normalizeName(b);
  if (!na && !nb) return 1;
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const dist = levenshtein(na, nb);
  const maxLen = Math.max(na.length, nb.length);
  return 1 - dist / maxLen;
}

export type NameMatchCandidate = {
  id: string;
  name: string;
  aliases?: string[];
};

/**
 * Match order: exact normalized → alias hit → single fuzzy ≥ threshold.
 * Returns null when ambiguous or no match.
 */
export function matchName(
  query: string,
  candidates: NameMatchCandidate[],
  threshold = FUZZY_NAME_THRESHOLD,
): NameMatchCandidate | null {
  const nq = normalizeName(query);
  if (!nq) return null;

  for (const c of candidates) {
    if (normalizeName(c.name) === nq) return c;
  }
  for (const c of candidates) {
    for (const alias of c.aliases ?? []) {
      if (normalizeName(alias) === nq) return c;
    }
  }

  const fuzzy: Array<{ c: NameMatchCandidate; score: number }> = [];
  for (const c of candidates) {
    let best = nameSimilarity(query, c.name);
    for (const alias of c.aliases ?? []) {
      best = Math.max(best, nameSimilarity(query, alias));
    }
    if (best >= threshold) fuzzy.push({ c, score: best });
  }
  if (fuzzy.length === 1) return fuzzy[0].c;
  if (fuzzy.length > 1) {
    fuzzy.sort((a, b) => b.score - a.score);
    if (fuzzy[0].score - fuzzy[1].score >= 0.02) return fuzzy[0].c;
  }
  return null;
}

/** Normalize text for containment / near-duplicate checks. */
function normalizeForContains(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    // Drop light punctuation so "brilliant." ≈ "brilliant" for containment.
    .replace(/["""''`.,;:!?()[\]{}]/g, "");
}

/**
 * True when `existing` already contains `incoming` (case-insensitive substring).
 * Collapses whitespace and ignores light punctuation so re-analyze reword noise
 * (trailing periods, double spaces) does not re-propose the same field text.
 */
export function textContains(existing: string, incoming: string): boolean {
  const a = normalizeForContains(existing);
  const b = normalizeForContains(incoming);
  if (!b) return true;
  if (!a) return false;
  if (a.includes(b)) return true;
  // Near-identical: same after normalize (covers pure punctuation/case diffs).
  if (a === b) return true;
  return false;
}

/** Fill empty, else append with blank line if not already contained. */
export function fillOrAppend(existing: string, incoming: string): string {
  const next = incoming.trim();
  if (!next) return existing;
  if (!existing.trim()) return next;
  if (textContains(existing, next)) return existing;
  return `${existing.trim()}\n\n${next}`;
}
