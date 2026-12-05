/** Vertical delta that puts an element back where it was, before it eases home. */
export function flipDelta(beforeTop: number, afterTop: number): number {
  return beforeTop - afterTop;
}

export type FlipPlan = {
  id: string;
  dy: number;
  entered: boolean;
};

/**
 * Compare two measured lists. Moved rows get a translateY invert.
 * Ids that appear after the first snapshot are enters (fade/slide), not flips.
 */
export function planFlip(
  before: ReadonlyMap<string, number>,
  after: ReadonlyMap<string, number>,
  hadPrevious: boolean,
): FlipPlan[] {
  const plans: FlipPlan[] = [];
  for (const [id, next] of after) {
    const prev = before.get(id);
    if (prev == null) {
      if (hadPrevious) plans.push({ id, dy: 0, entered: true });
      continue;
    }
    const dy = flipDelta(prev, next);
    if (dy !== 0) plans.push({ id, dy, entered: false });
  }
  return plans;
}
