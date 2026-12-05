import { groupNameHead } from "@/domain/bibleSync/groupNames";
import type { StoryBibleData } from "@/domain/bible/types";
import {
  applySafeCreates,
  type KnownNameSource,
  type SyncAction,
  type SyncEntity,
} from "@/domain/bibleSync/applyPolicy";
import {
  knownNameIndexWithSeries,
  knownNamesWithSeries,
  seriesNameSourceForProject,
} from "@/domain/bibleSync/knownNames";
import { clipText, foldName } from "@/domain/bibleSync/names";
import type { HarvestCandidate } from "@/domain/bibleSync/types";
import { useBibleStore } from "@/stores/bibleStore";

export type HarvestAddOutcome =
  | {
      status: "added";
      data: StoryBibleData;
      entity: SyncEntity;
      message: string;
    }
  /** Name/alias/fragment collision (or series Codex): nothing created. */
  | { status: "collision"; matchNames: string[]; message: string }
  /** Not a recognizable proper name: nothing created. */
  | { status: "invalid"; message: string }
  /** Bible not loaded / belongs to another project: nothing created. */
  | { status: "unavailable"; message: string };

function nameForId(
  data: StoryBibleData,
  id: string,
  extra: KnownNameSource[],
): string | null {
  const c = data.characters.find((x) => x.id === id);
  if (c) return c.name;
  const l = data.world.locations.find((x) => x.id === id);
  if (l) return l.name;
  const f = (data.factions ?? []).find((x) => x.id === id);
  if (f) return f.name;
  for (const src of extra) {
    const sc = src.characters.find((x) => x.id === id);
    if (sc) return sc.name;
    const sl = src.locations.find((x) => x.id === id);
    if (sl) return sl.name;
  }
  return null;
}

/**
 * Pure: run one harvest chip through the same policy chokepoint as chapter
 * auto-create (`applySafeCreates` + name index, incl. series Codex names), so
 * a chip can never add a duplicate or a fragment of an existing name.
 */
export function planHarvestAdd(
  data: StoryBibleData,
  candidate: HarvestCandidate,
  opts?: { knownExtra?: KnownNameSource[] },
): Exclude<HarvestAddOutcome, { status: "unavailable" }> {
  const extra = opts?.knownExtra ?? [];
  // A group name ("Old Guild") is a faction whatever the chip guessed
  // (character chips are rerouted by the policy chokepoint too).
  const kind =
    candidate.kind === "location" && groupNameHead(candidate.name)
      ? "faction"
      : candidate.kind;
  const action: SyncAction =
    kind === "location" || kind === "faction"
      ? {
          type: "create",
          entity: kind,
          name: candidate.name,
          note: candidate.note,
        }
      : {
          type: "create",
          entity: "character",
          role: "Supporting",
          name: candidate.name,
          note: candidate.note,
        };
  const shown = clipText(candidate.name.trim(), 40);
  const res = applySafeCreates(data, [action], { knownExtra: extra });
  if (res.addedCharacters + res.addedLocations + res.addedFactions > 0) {
    const entity: SyncEntity =
      res.addedFactions > 0 ? "faction" : res.addedLocations > 0 ? "location" : "character";
    return {
      status: "added",
      data: res.data,
      entity,
      message:
        entity === "faction"
          ? `Added “${shown}” to Story Bible as a faction`
          : entity === "location"
            ? `Added “${shown}” to Story Bible as a location`
            : `Added “${shown}” to Story Bible as Supporting`,
    };
  }
  const same = res.skippedExisting[0];
  if (same) {
    const existing = nameForId(data, same.id, extra) ?? same.name;
    return {
      status: "collision",
      matchNames: [existing],
      message: `“${shown}” may already be in the Bible (${clipText(existing, 40)}) — not added.`,
    };
  }
  const review = res.reviewActions[0];
  if (review?.type === "ambiguous" && (review.matchIds?.length ?? 0) > 0) {
    const matchNames = (review.matchIds ?? [])
      .map((id) => nameForId(data, id, extra))
      .filter((n): n is string => Boolean(n));
    return {
      status: "collision",
      matchNames,
      message: matchNames.length
        ? `“${shown}” may already be in the Bible (${matchNames
            .slice(0, 3)
            .map((n) => clipText(n, 40))
            .join(", ")}) — not added.`
        : `“${shown}” may already be in the Bible — not added.`,
    };
  }
  return {
    status: "invalid",
    message: `“${shown}” doesn’t look like a name — not added.`,
  };
}

/**
 * Chip action “Add to Bible as Supporting” (a location / faction when the
 * harvester classified it as a place / group). Uses the live Bible at click time; writes only
 * on a clean create.
 */
export function addHarvestCandidateToBible(
  candidate: HarvestCandidate,
  opts?: { projectId?: string | null },
): HarvestAddOutcome {
  const live = useBibleStore.getState();
  if (!live.projectId || !live.hydrated) {
    return { status: "unavailable", message: "Open the project to add names" };
  }
  if (live.enabled === false) {
    return { status: "unavailable", message: "Story Bible is off for this project — turn it on to add names" };
  }
  if (opts?.projectId && opts.projectId !== live.projectId) {
    return {
      status: "unavailable",
      message: "That suggestion belongs to another project",
    };
  }
  const series = seriesNameSourceForProject(live.projectId);
  const out = planHarvestAdd(live.data, candidate, {
    knownExtra: series ? [series.source] : [],
  });
  if (out.status === "added") live.setData(out.data);
  return out;
}

/**
 * Chips not yet in the live Bible or series Codex (M10): exact names,
 * aliases and fragments ("Mara" once "Mara Voss" exists) are hidden, with
 * the same per-kind place rule as sync ("Victoria" stays visible next to
 * the place "Victoria Station").
 */
export function unlistedHarvestCandidates(
  data: StoryBibleData,
  candidates: HarvestCandidate[],
  projectId?: string | null,
): HarvestCandidate[] {
  const known = knownNamesWithSeries(data, projectId);
  const index = knownNameIndexWithSeries(data, projectId);
  return candidates.filter(
    (c) =>
      !known.has(foldName(c.name)) &&
      index.collisions(c.name, c.kind).length === 0,
  );
}
