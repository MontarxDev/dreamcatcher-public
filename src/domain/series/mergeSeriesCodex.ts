/**
 * Merge series-level Codex into a project Story Bible for prompt formatting.
 * Project entities always win on a folded name/alias match (shared bibleSync
 * normalizer) — never silent overwrite.
 */

import type { StoryBibleData } from "@/domain/bible/types";
import type { SeriesCodex } from "@/domain/series/types";
import { foldName } from "@/domain/bibleSync/names";

const SERIES_ID_PREFIX = "series:";

function ensureSeriesId(id: string): string {
  return id.startsWith(SERIES_ID_PREFIX) ? id : `${SERIES_ID_PREFIX}${id}`;
}

/** Shared name key (accents / apostrophes / case folded), as chapter sync uses. */
function nameKey(name: string): string {
  return foldName(name ?? "");
}

/** Folded names + aliases of a list of entities. */
function keysOf(list: { name: string; aliases?: string[] }[]): Set<string> {
  const out = new Set<string>();
  for (const e of list) {
    for (const n of [e.name, ...(e.aliases ?? [])]) {
      const k = nameKey(n);
      if (k) out.add(k);
    }
  }
  return out;
}

/** True when the series entry's name or an alias is already a project name/alias. */
function knownIn(keys: Set<string>, e: { name: string; aliases?: string[] }): boolean {
  const k = nameKey(e.name);
  if (!k) return true;
  return [e.name, ...(e.aliases ?? [])].some((n) => keys.has(nameKey(n)));
}

function combineText(project: string, series: string): string {
  const p = project.trim();
  const s = series.trim();
  if (!s) return p;
  if (!p) return s;
  if (p.includes(s) || s.includes(p)) return p.length >= s.length ? p : s;
  return `${p}\n\n[Series] ${s}`;
}

/**
 * Append series characters/locations not already present by name in the project bible.
 * Series magic rules / freeform timeline fill or annotate project fields.
 * Does not mutate inputs.
 */
export function mergeSeriesCodexIntoBible(
  project: StoryBibleData,
  series: SeriesCodex | null | undefined,
): StoryBibleData {
  if (!series) return project;

  const projectCharNames = keysOf(project.characters);
  const seriesChars = series.characters
    .filter((c) => !knownIn(projectCharNames, c))
    .map((c) => ({
      ...c,
      id: ensureSeriesId(c.id),
      // Series cast: always-include main roles still apply via isAlwaysOnCharacter;
      // keep original alwaysInclude flags.
    }));

  const projectLocNames = keysOf(project.world.locations);
  const seriesLocs = series.world.locations
    .filter((l) => !knownIn(projectLocNames, l))
    .map((l) => ({
      ...l,
      id: ensureSeriesId(l.id),
    }));

  const seriesRoles = (series.customCharacterRoles ?? []).filter(Boolean);
  const roleSet = new Set([
    ...(project.customCharacterRoles ?? []),
    ...seriesRoles,
  ]);

  return {
    ...project,
    characters: [...project.characters, ...seriesChars],
    customCharacterRoles: [...roleSet],
    world: {
      ...project.world,
      locations: [...project.world.locations, ...seriesLocs],
      magicRules: combineText(
        project.world.magicRules,
        series.world.magicRules,
      ),
      timeline: combineText(project.world.timeline, series.world.timeline),
    },
  };
}

/**
 * Format structured series timeline entries into a short prompt-friendly string.
 */
export function formatSeriesTimelineForPrompt(
  entries: { title: string; summary?: string; projectId?: string }[],
  opts?: {
    maxEntries?: number;
    projectNames?: Record<string, string>;
    /** Only include entries for these project ids (or untagged). */
    priorProjectIds?: Set<string> | string[];
  },
): string {
  const max = opts?.maxEntries ?? 20;
  const prior =
    opts?.priorProjectIds == null
      ? null
      : opts.priorProjectIds instanceof Set
        ? opts.priorProjectIds
        : new Set(opts.priorProjectIds);

  const lines: string[] = [];
  for (const e of entries) {
    if (!e.title.trim() && !(e.summary ?? "").trim()) continue;
    if (prior && e.projectId && !prior.has(e.projectId)) continue;
    const book =
      e.projectId && opts?.projectNames?.[e.projectId]
        ? opts.projectNames[e.projectId]
        : undefined;
    const head = e.title.trim() || "Beat";
    const sum = (e.summary ?? "").trim();
    const label = book ? `${head} (${book})` : head;
    lines.push(sum ? `${label}: ${sum}` : label);
    if (lines.length >= max) break;
  }
  return lines.join(" | ");
}
