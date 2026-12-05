/**
 * One "known names" source for every name consumer (chapter sync, idle gate,
 * harvest chips, selection-tool harvest, review queue, Analyze): the project
 * Bible (names + aliases: characters, locations, factions) plus the project's
 * series Codex — always, regardless of the Codex prompt-injection toggle,
 * which only controls what is *sent* to the AI.
 */
import { buildNameIndex } from "@/domain/bibleSync/applyPolicy";
import { knownNamesFromBible } from "@/domain/bibleSync/harvestProperNames";
import { foldName, type KnownNameSource, type NameIndex } from "@/domain/bibleSync/names";
import type { StoryBibleData } from "@/domain/bible/types";
import { useSeriesStore } from "@/stores/seriesStore";

/** Series Codex of the project's series (names only), or null. */
export function seriesNameSourceForProject(
  projectId: string | null | undefined,
): { source: KnownNameSource; injectCodex: boolean } | null {
  if (!projectId) return null;
  const series = useSeriesStore.getState().getSeriesForProject(projectId);
  if (!series?.codex) return null;
  const codex = series.codex;
  const source: KnownNameSource = {
    characters: (codex.characters ?? []).map((c) => ({
      id: c.id.startsWith("series:") ? c.id : `series:${c.id}`,
      name: c.name,
      aliases: c.aliases,
    })),
    locations: (codex.world?.locations ?? []).map((l) => ({
      id: l.id.startsWith("series:") ? l.id : `series:${l.id}`,
      name: l.name,
      aliases: l.aliases,
    })),
  };
  if (!source.characters.length && !source.locations.length) return null;
  return { source, injectCodex: series.injectCodex !== false };
}

/** Folded Bible + series Codex names and aliases. */
export function knownNamesWithSeries(
  data: Pick<StoryBibleData, "characters" | "world"> & Partial<Pick<StoryBibleData, "factions">>,
  projectId: string | null | undefined,
): Set<string> {
  const known = knownNamesFromBible(data);
  const series = seriesNameSourceForProject(projectId);
  for (const e of [...(series?.source.characters ?? []), ...(series?.source.locations ?? [])]) {
    for (const n of [e.name, ...(e.aliases ?? [])]) {
      const f = foldName(n ?? "");
      if (f) known.add(f);
    }
  }
  return known;
}

/** Name index over the Bible + series Codex (entity-aware fragment checks). */
export function knownNameIndexWithSeries(
  data: StoryBibleData,
  projectId: string | null | undefined,
): NameIndex {
  const series = seriesNameSourceForProject(projectId);
  return buildNameIndex(data, series ? [series.source] : []);
}
