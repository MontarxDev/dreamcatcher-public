/**
 * Build capped series context for next-book brainstorm (no manuscript bodies).
 * Includes light Series Codex + per-member Story Bible slices for continuity.
 */

import type { StoryBibleData } from "@/domain/bible/types";
import type { SeriesCodex, SeriesRecord } from "@/domain/series/types";

export const DEFAULT_NEXT_BOOK_CODEX_CHARS = 1_200;
/** Total character budget for all member Story Bible slices combined. */
export const DEFAULT_NEXT_BOOK_BIBLE_CHARS_TOTAL = 2_400;
export const MAX_CODEX_CHARACTERS = 8;
export const MAX_CODEX_LOCATIONS = 8;
export const MAX_BIBLE_CHARACTERS = 10;
export const MAX_BIBLE_LOCATIONS = 8;
/** Cap one member's share so a single fat bible cannot monopolize the budget. */
export const MAX_PER_BOOK_BIBLE_CHARS = 1_000;

export type SeriesNextBookMember = {
  projectId: string;
  title: string;
  synopsis: string;
  /** Capped Story Bible slice (characters, locations, rules, key facts). */
  bibleSnippet: string;
};

export type SeriesNextBookContext = {
  seriesId: string;
  seriesName: string;
  members: SeriesNextBookMember[];
  codexSnippet: string;
};

function truncateChars(text: string, maxChars: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (!t) return "";
  if (t.length <= maxChars) return t;
  if (maxChars <= 1) return "…";
  return t.slice(0, maxChars - 1).trimEnd() + "…";
}

/** Light Codex slice: character name+role, location names, magic/timeline one-liners. */
export function formatLightCodexSnippet(
  codex: SeriesCodex,
  maxChars: number,
): string {
  if (maxChars <= 0) return "";
  const parts: string[] = [];

  const chars = codex.characters
    .filter((c) => c.name.trim())
    .slice(0, MAX_CODEX_CHARACTERS)
    .map((c) => {
      const role = (c.role || "").trim();
      const one = (c.personality || "").trim().slice(0, 80);
      if (role && one) return `${c.name.trim()} (${role}): ${one}`;
      if (role) return `${c.name.trim()} (${role})`;
      return c.name.trim();
    });
  if (chars.length) parts.push(`Characters: ${chars.join("; ")}`);

  const locs = codex.world.locations
    .filter((l) => l.name.trim())
    .slice(0, MAX_CODEX_LOCATIONS)
    .map((l) => l.name.trim());
  if (locs.length) parts.push(`Locations: ${locs.join(", ")}`);

  const magic = codex.world.magicRules.trim();
  if (magic) parts.push(`Magic/world: ${truncateChars(magic, 240)}`);

  const timeline = codex.world.timeline.trim();
  if (timeline) parts.push(`Timeline: ${truncateChars(timeline, 240)}`);

  if (!parts.length) return "";
  return truncateChars(parts.join("\n"), maxChars);
}

/**
 * Light per-book Story Bible slice for series next-book continuity.
 * Characters (name/role), locations, magic/world rules, key facts — no chapters.
 */
export function formatLightBibleSnippet(
  data: StoryBibleData,
  maxChars: number,
): string {
  if (maxChars <= 0) return "";
  const parts: string[] = [];

  const genre = [data.overview.genre.trim(), data.overview.subgenre.trim()]
    .filter(Boolean)
    .join(" / ");
  if (genre) parts.push(`Genre: ${genre}`);

  const chars = data.characters
    .filter((c) => c.name.trim())
    .slice(0, MAX_BIBLE_CHARACTERS)
    .map((c) => {
      const role = (c.role || "").trim();
      const one = (c.personality || "").trim().slice(0, 60);
      if (role && one) return `${c.name.trim()} (${role}): ${one}`;
      if (role) return `${c.name.trim()} (${role})`;
      return c.name.trim();
    });
  if (chars.length) parts.push(`Characters: ${chars.join("; ")}`);

  const locs = data.world.locations
    .filter((l) => l.name.trim())
    .slice(0, MAX_BIBLE_LOCATIONS)
    .map((l) => {
      const notes = (l.notes || "").trim().slice(0, 40);
      return notes ? `${l.name.trim()} (${notes})` : l.name.trim();
    });
  if (locs.length) parts.push(`Locations: ${locs.join("; ")}`);

  const magic = data.world.magicRules.trim();
  if (magic) parts.push(`Magic/world: ${truncateChars(magic, 200)}`);

  const timeline = data.world.timeline.trim();
  if (timeline) parts.push(`Timeline: ${truncateChars(timeline, 160)}`);

  const key = data.keyDetails.trim();
  if (key) parts.push(`Key facts: ${truncateChars(key, 200)}`);

  if (!parts.length) return "";
  const joined = parts.join("\n");
  if (joined.length <= maxChars) return joined;
  // Cap without collapsing newlines so the prompt stays scannable.
  const cut = joined.slice(0, Math.max(0, maxChars - 1));
  const lastNl = cut.lastIndexOf("\n");
  const base =
    lastNl > Math.floor(maxChars * 0.4) ? cut.slice(0, lastNl) : cut.trimEnd();
  return `${base}…`;
}

/** Fair per-book share of the total bible character budget. */
export function perBookBibleCharBudget(
  memberCount: number,
  totalChars: number = DEFAULT_NEXT_BOOK_BIBLE_CHARS_TOTAL,
): number {
  if (memberCount <= 0 || totalChars <= 0) return 0;
  const raw = Math.floor(totalChars / memberCount);
  if (raw <= 0) return 0;
  return Math.min(MAX_PER_BOOK_BIBLE_CHARS, raw);
}

export function assembleNextBookContext(args: {
  series: SeriesRecord;
  projectNameById: Record<string, string>;
  projectBlurbById?: Record<string, string>;
  /** Per-member Story Bible data (missing/empty → empty snippet). */
  bibleByProjectId?: Record<string, StoryBibleData>;
  maxCodexChars?: number;
  /** Total char budget across all member bible snippets. */
  maxBibleCharsTotal?: number;
}): SeriesNextBookContext {
  const maxCodexChars = args.maxCodexChars ?? DEFAULT_NEXT_BOOK_CODEX_CHARS;
  const maxBibleTotal =
    args.maxBibleCharsTotal ?? DEFAULT_NEXT_BOOK_BIBLE_CHARS_TOTAL;
  const blurbs = args.projectBlurbById ?? {};
  const bibles = args.bibleByProjectId ?? {};
  const memberCount = args.series.memberProjectIds.length;
  const perBookBudget = perBookBibleCharBudget(memberCount, maxBibleTotal);

  const members: SeriesNextBookMember[] = args.series.memberProjectIds.map(
    (projectId) => {
      const name = (args.projectNameById[projectId] ?? "").trim();
      const title = name || projectId.slice(0, 8);
      const fromSyn = (args.series.bookSynopses[projectId] ?? "").trim();
      const fromBlurb = (blurbs[projectId] ?? "").trim();
      const synopsis = fromSyn || fromBlurb || "";
      const bible = bibles[projectId];
      const bibleSnippet = bible
        ? formatLightBibleSnippet(bible, perBookBudget)
        : "";
      return { projectId, title, synopsis, bibleSnippet };
    },
  );

  return {
    seriesId: args.series.id,
    seriesName: args.series.name,
    members,
    codexSnippet: formatLightCodexSnippet(args.series.codex, maxCodexChars),
  };
}
