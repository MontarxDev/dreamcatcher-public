import { softDeleteCharacter, softDeleteFaction, softDeleteLocation } from "@/domain/bible/bibleTrash";
import type { StoryBibleData } from "@/domain/bible/types";
import { unchangedSinceSync } from "@/domain/bibleScan/provenance";

export type BackgroundCard = {
  id: string;
  name: string;
  entity: "character" | "location" | "faction";
  batchId: string;
  at: string;
  /** Still exactly as background sync created it (Undo may remove it). */
  unedited: boolean;
};

/** Cards the background sync created (newest first). */
export function backgroundCards(data: StoryBibleData): BackgroundCard[] {
  const out: BackgroundCard[] = [];
  const push = (entity: BackgroundCard["entity"], c: { id: string; name: string; syncOrigin?: { batchId: string; at: string } | null }) => {
    if (!c.syncOrigin) return;
    out.push({
      id: c.id,
      name: c.name,
      entity,
      batchId: c.syncOrigin.batchId,
      at: c.syncOrigin.at,
      unedited: unchangedSinceSync(c as never),
    });
  };
  for (const c of data.characters) push("character", c);
  for (const l of data.world.locations) push("location", l);
  for (const f of data.factions ?? []) push("faction", f);
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

/** The newest batch and its cards (null when background sync added nothing). */
export function latestBackgroundBatch(data: StoryBibleData): { batchId: string; cards: BackgroundCard[] } | null {
  const cards = backgroundCards(data);
  if (!cards.length) return null;
  const batchId = cards[0]!.batchId;
  return { batchId, cards: cards.filter((c) => c.batchId === batchId) };
}

/**
 * Undo batch: move the batch's cards that are still unedited to the
 * Recycling Bin (restorable; links and faction memberships pruned like a
 * normal delete). Edited cards are the user's now and are kept.
 */
export function undoBackgroundBatch(
  data: StoryBibleData,
  batchId: string,
): { data: StoryBibleData; removed: number; kept: number } {
  let next = data;
  let removed = 0;
  let kept = 0;
  for (const card of backgroundCards(data).filter((c) => c.batchId === batchId)) {
    if (!card.unedited) {
      kept += 1;
      continue;
    }
    if (card.entity === "character") {
      const r = softDeleteCharacter(next, card.id);
      if (!r.ok) {
        kept += 1;
        continue;
      }
      next = r.data;
    } else if (card.entity === "faction") {
      next = softDeleteFaction(next, card.id);
    } else {
      next = softDeleteLocation(next, card.id);
    }
    removed += 1;
  }
  return { data: next, removed, kept };
}
