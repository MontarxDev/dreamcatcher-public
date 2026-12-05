/**
 * Per-document exclude-from-AI trust control.
 * Flagged docs never enter Analyze corpus, multi-doc lookback, or Chat recent.
 */

export type ExcludeFromAiDoc = {
  id?: string;
  kind?: string;
  excludeFromAi?: boolean | null;
  deletedAt?: string | null;
};

export function isExcludedFromAi(
  doc: ExcludeFromAiDoc | null | undefined,
): boolean {
  return Boolean(doc?.excludeFromAi);
}

/** Active manuscript docs that may be sent to AI assemblers. */
export function docsEligibleForAi<T extends ExcludeFromAiDoc>(docs: T[]): T[] {
  return docs.filter(
    (d) =>
      d.kind === "document" &&
      !d.deletedAt &&
      !isExcludedFromAi(d),
  );
}
