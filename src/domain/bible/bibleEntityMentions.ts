/**
 * Shared Story Bible entity name collection + range finder for Detection
 * underlines (manuscript TipTap + Draft scene fields). Zero AI.
 */

import { titleFreeVariant } from "@/domain/bibleSync/names";
import { isNameMentioned } from "@/domain/prompt/mentionMatch";
import type { StoryBibleData } from "@/domain/bible/types";

/** Cap names to avoid pathological match cost (mirrors manuscript plugin). */
export const MAX_BIBLE_ENTITY_NAMES = 48;

export type BibleEntityRange = {
  start: number;
  end: number;
  /** Slice of the original haystack (preserves field casing). */
  matched: string;
};

/**
 * Character, location and faction names + aliases: trim, length ≥ 2, unique,
 * longer-first, capped at {@link MAX_BIBLE_ENTITY_NAMES}.
 */
export function collectBibleEntityNames(bible: StoryBibleData): string[] {
  const names: string[] = [];
  for (const c of bible.characters) {
    if (c.name.trim().length >= 2) names.push(c.name.trim());
    for (const a of c.aliases ?? []) {
      if (a.trim().length >= 2) names.push(a.trim());
    }
  }
  for (const c of bible.characters) {
    // Unified title rule: "Hook" is a mention of "Captain Hook".
    const bare = titleFreeVariant(c.name);
    if (bare) names.push(bare);
  }
  for (const l of bible.world.locations) {
    if (l.name.trim().length >= 2) names.push(l.name.trim());
    for (const a of l.aliases ?? []) {
      if (a.trim().length >= 2) names.push(a.trim());
    }
  }
  for (const f of bible.factions ?? []) {
    if (f.name.trim().length >= 2) names.push(f.name.trim());
    for (const a of f.aliases ?? []) {
      if (a.trim().length >= 2) names.push(a.trim());
    }
  }
  return [...new Set(names)]
    .sort((a, b) => b.length - a.length)
    .slice(0, MAX_BIBLE_ENTITY_NAMES);
}

function isTokenChar(ch: string | undefined): boolean {
  if (!ch) return false;
  return /[A-Za-z0-9]/.test(ch);
}

/**
 * Non-overlapping entity mention ranges in `text`, preferring longer names.
 * Case-insensitive match; token boundaries match {@link isNameMentioned}.
 */
export function findBibleEntityRanges(
  text: string,
  names: readonly string[],
): BibleEntityRange[] {
  if (!text || names.length === 0) return [];

  const ordered = [...names]
    .map((n) => n.trim())
    .filter((n) => n.length >= 2)
    .sort((a, b) => b.length - a.length);

  const taken: Array<{ start: number; end: number }> = [];
  const ranges: BibleEntityRange[] = [];
  const lowerText = text.toLowerCase();

  const overlaps = (start: number, end: number) =>
    taken.some((t) => start < t.end && end > t.start);

  for (const name of ordered) {
    // Skip names that cannot appear as whole tokens anywhere (cheap gate).
    if (!isNameMentioned(text, name)) continue;

    const lowerName = name.toLowerCase();
    let from = 0;
    while (from <= lowerText.length - lowerName.length) {
      const idx = lowerText.indexOf(lowerName, from);
      if (idx < 0) break;
      const end = idx + lowerName.length;
      const before = idx > 0 ? lowerText[idx - 1] : undefined;
      const after = end < lowerText.length ? lowerText[end] : undefined;
      if (
        !isTokenChar(before) &&
        !isTokenChar(after) &&
        !overlaps(idx, end)
      ) {
        taken.push({ start: idx, end });
        ranges.push({
          start: idx,
          end,
          matched: text.slice(idx, end),
        });
      }
      from = idx + 1;
    }
  }

  ranges.sort((a, b) => a.start - b.start);
  return ranges;
}
