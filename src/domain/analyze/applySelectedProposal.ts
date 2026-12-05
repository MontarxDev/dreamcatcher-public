import { BIBLE_KINDS, mergeBibleProposal } from "@/domain/analyze/mergeBibleProposal";
import { mergeCanvasProposal } from "@/domain/analyze/mergeCanvasProposal";
import { mergeDraftProposal } from "@/domain/analyze/mergeDraftProposal";
import { mergeWorldMapProposalDetailed } from "@/domain/analyze/mergeWorldMapProposal";
import type { ProjectAnalyzeProposal, ProposalRow } from "@/domain/analyze/types";
import { useBibleStore } from "@/stores/bibleStore";
import { useCanvasStore } from "@/stores/canvasStore";
import { useDraftStore } from "@/stores/draftStore";
import { useWriteSettings } from "@/stores/writeSettings";
import { useWorldMapStore } from "@/stores/worldMapStore";

export type ApplySelectedResult = {
  bibleRows: number;
  canvasRows: number;
  draftRows: number;
  mapRows: number;
  toneRows: number;
  /** Edges/journey stops skipped because endpoints were missing from Bible (no silent auto-add). */
  mapSkipped: number;
};

/**
 * Apply selected proposal rows into Bible / Canvas / Draft / World Map / tones.
 */
export function applySelectedProposal(
  projectId: string,
  proposal: ProjectAnalyzeProposal,
  rowsOverride?: ProposalRow[],
): ApplySelectedResult {
  const rows = rowsOverride ?? proposal.rows;
  const selected = rows.filter((r) => r.selected);

  const bible = useBibleStore.getState();
  const nextBible = mergeBibleProposal(bible.data, selected);
  bible.setData(nextBible);

  const canvasStore = useCanvasStore.getState();
  const existingCards = canvasStore.getCards(projectId);
  const nextCards = mergeCanvasProposal(existingCards, selected);
  canvasStore.setCards(projectId, nextCards);

  const draftStore = useDraftStore.getState();
  const draft = draftStore.getDraft(projectId);
  const nextDraft = mergeDraftProposal(
    {
      scenes: draft.scenes,
      extraInstructions: draft.extraInstructions,
    },
    selected,
  );
  if (selected.some((r) => r.kind === "draftScene" || r.kind === "draftExtra")) {
    // Preserve stable scene IDs from merge (do not rewrite via quickStartFromBible).
    draftStore.replaceDraftScenes(projectId, nextDraft.scenes);
    draftStore.setExtraInstructions(projectId, nextDraft.extraInstructions);
  }

  const mapStore = useWorldMapStore.getState();
  let mapSkipped = 0;
  if (proposal.surfaces.worldMap) {
    // Bible merge above already applied any selected location rows — map edges
    // resolve only against existing + user-selected locations (no silent auto-add).
    mapStore.ensureProject(projectId);
    mapStore.syncFromBible(projectId, nextBible.world.locations);
    const synced = mapStore.getMap(projectId);
    const { map: remapped, skippedEdges, skippedJourneyStops } =
      mergeWorldMapProposalDetailed(
        synced,
        nextBible.world.locations,
        selected,
      );
    mapSkipped = skippedEdges + skippedJourneyStops;
    mapStore.setMap(projectId, remapped);
  }

  const toneRows = selected.filter((r) => r.kind === "toneSuggestion");
  const write = useWriteSettings.getState();
  for (const row of toneRows) {
    const tone = (row.payload as { tone: string }).tone;
    if (tone && !write.selectedTones.includes(tone)) {
      write.toggleTone(tone);
    }
  }

  return {
    bibleRows: selected.filter((r) => BIBLE_KINDS.has(r.kind)).length,
    canvasRows: selected.filter((r) => r.kind === "canvasCard").length,
    draftRows: selected.filter(
      (r) => r.kind === "draftScene" || r.kind === "draftExtra",
    ).length,
    mapRows: selected.filter(
      (r) => r.kind === "mapEdge" || r.kind === "mapJourney",
    ).length,
    toneRows: toneRows.length,
    mapSkipped,
  };
}
