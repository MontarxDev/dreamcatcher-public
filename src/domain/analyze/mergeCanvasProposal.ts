import { matchName, normalizeName, fillOrAppend } from "@/domain/analyze/normalizeName";
import type { CanvasCardPayload, ProposalRow } from "@/domain/analyze/types";
import type { CanvasCard, CanvasCardKind } from "@/stores/canvasStore";

const COL_X: Record<CanvasCardKind, number> = {
  character: 40,
  beat: 280,
  theme: 520,
  note: 760,
  image: 760,
};

function nextY(cards: CanvasCard[], kind: CanvasCardKind): number {
  const col = cards.filter((c) => c.kind === kind);
  if (!col.length) return 40;
  return Math.max(...col.map((c) => c.y)) + 100;
}

/**
 * Merge selected canvasCard rows into existing cards (never delete).
 */
export function mergeCanvasProposal(
  cardsIn: CanvasCard[],
  rows: ProposalRow[],
  newId: () => string = () => crypto.randomUUID(),
): CanvasCard[] {
  const cards = cardsIn.map((c) => ({ ...c }));
  const selected = rows.filter((r) => r.selected && r.kind === "canvasCard");

  for (const row of selected) {
    const p = row.payload as CanvasCardPayload;
    if (!p.title.trim() && !p.body.trim()) continue;
    const title = p.title.trim() || p.kind;
    const match = matchName(
      title,
      cards
        .filter((c) => c.kind === p.kind)
        .map((c) => ({ id: c.id, name: c.title })),
    );
    if (match) {
      const card = cards.find((c) => c.id === match.id)!;
      card.body = fillOrAppend(card.body, p.body);
      if (!card.title.trim()) card.title = title;
    } else {
      cards.push({
        id: newId(),
        kind: p.kind,
        title,
        body: p.body.trim(),
        x: COL_X[p.kind] ?? 40,
        y: nextY(cards, p.kind),
      });
    }
  }
  return cards;
}

export function dedupeCanvasTitleKind(
  kind: CanvasCardKind,
  title: string,
  cards: CanvasCard[],
): boolean {
  const n = normalizeName(title);
  return cards.some(
    (c) => c.kind === kind && normalizeName(c.title) === n,
  );
}
