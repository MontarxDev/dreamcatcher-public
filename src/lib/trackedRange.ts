/**
 * Exact position tracking for a text range through ProseMirror edits (shared
 * by History card ranges and the inline Preview decoration). Never searches.
 *
 * - Text inserted exactly at the range's start lands before it; at its end,
 *   after it. Edits strictly inside are mapped (callers verify the text).
 * - A step that removes the range's first or last character can't be mapped
 *   back losslessly: the range is **frozen**. A frozen range remembers where
 *   that step started (`anchor`, itself mapped through later edits) and the
 *   range's offset from it, so it still follows edits elsewhere; it thaws
 *   when that exact spot holds the expected text again (Undo, Redo).
 */
import type { Mapping } from "@tiptap/pm/transform";

export type TrackedRange = {
  from: number;
  to: number;
  frozen: boolean;
  /** Frozen only: start of the step that removed the range's edge (mapped). */
  anchor: number;
  /** Frozen only: `from - anchor` at the moment it froze. */
  rel: number;
};

export const trackRange = (from: number, to: number): TrackedRange => ({
  from,
  to,
  frozen: false,
  anchor: 0,
  rel: 0,
});

/**
 * Map `r` through a transaction's mapping. `holds(from, to)` checks (in the
 * new doc) whether a candidate position holds the expected text; it decides
 * whether a frozen range thaws.
 */
export function mapTrackedRange(
  r: TrackedRange,
  mapping: Mapping,
  holds: (from: number, to: number) => boolean,
): TrackedRange {
  const len = r.to - r.from;
  const settle = (anchor: number, rel: number): TrackedRange => {
    const from = anchor + rel;
    return holds(from, from + len)
      ? trackRange(from, from + len)
      : { from, to: from + len, frozen: true, anchor, rel };
  };
  if (r.frozen) return settle(mapping.map(r.anchor, -1), r.rel);

  const maps = mapping.maps;
  let from = r.from;
  let to = r.to;
  for (let i = 0; i < maps.length; i++) {
    const map = maps[i]!;
    let cut: number | null = null;
    map.forEach((oldStart, oldEnd) => {
      // MapResult's deleted* flags are also set for pure insertions, so look
      // at what the step actually removed.
      if (cut != null || oldEnd <= oldStart) return;
      if ((oldStart <= from && from < oldEnd) || (oldStart < to && to <= oldEnd)) {
        cut = oldStart;
      }
    });
    if (cut != null) {
      let anchor: number = cut;
      for (let j = i; j < maps.length; j++) anchor = maps[j]!.map(anchor, -1);
      return settle(anchor, from - cut);
    }
    from = map.map(from, 1);
    to = map.map(to, -1);
  }
  return to > from ? trackRange(from, to) : settle(from, 0);
}
