/**
 * Chapter-aware gates for Story Bible cards (extras round):
 *  - "Hide from AI until chapter N": a card stays out of AI prompts while
 *    the writer is working before chapter N (spoiler-safe at the source).
 *  - Item tracker: an item's state (active / lost / destroyed) by chapter,
 *    so the AI never brings back the broken sword.
 * Both use manuscript order via ChapterPosition (progressions.ts).
 */
import type { ChapterPosition } from "@/domain/bible/progressions";

export type HideUntil = { hiddenUntilDocumentId?: string };

/**
 * True when the card must stay out of AI prompts at `pos`. With no known
 * chapter position a gated card stays hidden (never leak early). A reveal
 * chapter that no longer exists no longer gates the card.
 */
export function hiddenFromAiAt(card: HideUntil, pos: ChapterPosition | null): boolean {
  const id = card.hiddenUntilDocumentId;
  if (!id) return false;
  if (!pos) return true;
  const at = pos.indexOf(id);
  if (at < 0) return false;
  return pos.current < at;
}

export function hideUntilOf(raw: unknown): HideUntil {
  const v = (raw as { hiddenUntilDocumentId?: unknown } | null)?.hiddenUntilDocumentId;
  return typeof v === "string" && v ? { hiddenUntilDocumentId: v } : {};
}

export const ITEM_STATES = ["active", "lost", "destroyed"] as const;
export type ItemState = (typeof ITEM_STATES)[number];
export type ItemStateChange = {
  id: string;
  /** Chapter (document id) the state applies from. */
  fromDocumentId: string;
  state: ItemState;
  /** Optional detail: "snapped in two by the troll". */
  note?: string;
};

const sid = () =>
  `ist_${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10)}`;

export function newItemStateChange(fromDocumentId: string, state: ItemState = "lost"): ItemStateChange {
  return { id: sid(), fromDocumentId, state };
}

export function normalizeItemStates(raw: unknown): { states?: ItemStateChange[] } {
  const list = (raw as { states?: unknown } | null)?.states;
  if (!Array.isArray(list)) return {};
  const out = list
    .filter((p): p is Record<string, unknown> => !!p && typeof p === "object")
    .map((p) => ({
      id: typeof p.id === "string" && p.id ? p.id : sid(),
      fromDocumentId: typeof p.fromDocumentId === "string" ? p.fromDocumentId : "",
      state: (ITEM_STATES as readonly string[]).includes(p.state as string) ? (p.state as ItemState) : "active",
      ...(typeof p.note === "string" && p.note.trim() ? { note: p.note } : {}),
    }))
    .filter((p) => p.fromDocumentId);
  return out.length ? { states: out } : {};
}

/** The latest state change at or before the current chapter; null = never changed (active). */
export function itemStateAt(
  states: ItemStateChange[] | undefined,
  pos: ChapterPosition | null,
): ItemStateChange | null {
  if (!states?.length || !pos) return null;
  let best: { s: ItemStateChange; i: number } | null = null;
  for (const s of states) {
    const i = pos.indexOf(s.fromDocumentId);
    if (i < 0 || i > pos.current) continue;
    if (!best || i >= best.i) best = { s, i };
  }
  return best?.s ?? null;
}

/** Prompt note for an item's state, e.g. "[now: DESTROYED (snapped) — it no longer exists; never use it]". */
export function itemStateNote(state: ItemStateChange | null): string {
  if (!state || state.state === "active") return "";
  const note = state.note?.trim() ? ` (${state.note.trim().slice(0, 80)})` : "";
  return state.state === "destroyed"
    ? `[now: DESTROYED${note} — it no longer exists; never use it]`
    : `[now: LOST${note} — nobody has it; do not use it unless the scene finds it]`;
}
