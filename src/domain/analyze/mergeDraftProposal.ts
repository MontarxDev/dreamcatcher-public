import { fillOrAppend, matchName } from "@/domain/analyze/normalizeName";
import type {
  DraftExtraPayload,
  DraftScenePayload,
  ProposalRow,
} from "@/domain/analyze/types";
import type { DraftScene } from "@/stores/draftStore";

export type DraftSnapshot = {
  scenes: DraftScene[];
  extraInstructions: string;
};

/**
 * Merge draft scenes + extraInstructions. Empty draft → replace from proposal.
 */
export function mergeDraftProposal(
  draftIn: DraftSnapshot,
  rows: ProposalRow[],
  newId: () => string = () => crypto.randomUUID(),
): DraftSnapshot {
  const sceneRows = rows.filter((r) => r.selected && r.kind === "draftScene");
  const extraRows = rows.filter((r) => r.selected && r.kind === "draftExtra");

  let scenes = draftIn.scenes.map((s) => ({ ...s }));
  let extraInstructions = draftIn.extraInstructions;

  const payloads = sceneRows.map((r) => r.payload as DraftScenePayload);

  if (scenes.length === 0 && payloads.length > 0) {
    scenes = payloads.map((p) => ({
      id: newId(),
      title: p.title.trim() || "Scene",
      pov: p.pov.trim(),
      tense: p.tense.trim() || "Past",
      location: p.location.trim(),
      beat: p.beat.trim(),
    }));
  } else {
    for (const p of payloads) {
      if (!p.title.trim()) continue;
      const match = matchName(
        p.title,
        scenes.map((s) => ({ id: s.id, name: s.title })),
      );
      if (match) {
        const s = scenes.find((x) => x.id === match.id)!;
        if (!s.pov.trim() && p.pov.trim()) s.pov = p.pov.trim();
        if (!s.tense.trim() && p.tense.trim()) s.tense = p.tense.trim();
        if (!s.location.trim() && p.location.trim()) s.location = p.location.trim();
        if (!s.beat.trim() && p.beat.trim()) s.beat = p.beat.trim();
      } else {
        scenes.push({
          id: newId(),
          title: p.title.trim(),
          pov: p.pov.trim(),
          tense: p.tense.trim() || "Past",
          location: p.location.trim(),
          beat: p.beat.trim(),
        });
      }
    }
  }

  for (const row of extraRows) {
    const p = row.payload as DraftExtraPayload;
    extraInstructions = fillOrAppend(extraInstructions, p.text);
  }

  return { scenes, extraInstructions };
}
