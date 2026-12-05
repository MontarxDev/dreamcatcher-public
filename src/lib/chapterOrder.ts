/** Pure helpers for the chapter sidebar's drag / keyboard reordering. */

/** Move `id` to `toIndex` (index in the list *after* removal). Returns a new array, or null when nothing changes. */
export function moveId(ids: readonly string[], id: string, toIndex: number): string[] | null {
  const from = ids.indexOf(id);
  if (from < 0) return null;
  const to = Math.max(0, Math.min(ids.length - 1, toIndex));
  if (to === from) return null;
  const copy = [...ids];
  const [item] = copy.splice(from, 1);
  copy.splice(to, 0, item!);
  return copy;
}

/**
 * Insertion slot (0..rows.length) for a pointer at `y`, given each row's
 * vertical extent. Slot i means "before row i"; rows.length means "after the
 * last row". The pointer decides by row midpoint.
 */
export function insertionSlot(
  rows: ReadonlyArray<{ top: number; bottom: number }>,
  y: number,
): number {
  for (let i = 0; i < rows.length; i++) {
    const mid = (rows[i]!.top + rows[i]!.bottom) / 2;
    if (y < mid) return i;
  }
  return rows.length;
}

/**
 * Final index of the dragged row once dropped into insertion `slot`
 * (slot counts positions in the list *before* removal).
 */
export function slotToIndex(from: number, slot: number): number {
  return slot > from ? slot - 1 : slot;
}
