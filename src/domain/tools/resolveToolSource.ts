import {
  getExactEditorSelection,
  getRewriteSourceText,
} from "@/lib/editorRegistry";

/**
 * Resolved prose source for spark / rewrite tools.
 * `from`/`to` are only set when a real editor range is known (to > from).
 * Never synthesize document-start ranges from text length alone — that makes
 * History Replace wipe the start of the manuscript.
 */
export type ToolSource = {
  text: string;
  from?: number;
  to?: number;
};

export type ResolveToolSourceInput = {
  /** Explicit override (e.g. from a run* call or selection-menu text). */
  override?: Partial<ToolSource> | null;
  /** Captured when the panel / selection menu opened. */
  pending?: ToolSource | null;
  /**
   * When true (default), fall back to cursor sentence expansion if there is
   * no exact selection and no pending. Set false for tools that require an
   * intentional highlight (Describe / Expand presets).
   */
  allowCursorExpand?: boolean;
};

function validRange(
  from: number | undefined | null,
  to: number | undefined | null,
): { from: number; to: number } | undefined {
  if (from == null || to == null) return undefined;
  if (!(to > from)) return undefined;
  return { from, to };
}

function withOptionalRange(
  text: string,
  range: { from: number; to: number } | undefined,
): ToolSource {
  if (range) return { text, from: range.from, to: range.to };
  return { text };
}

/**
 * Resolve prose source for spark / rewrite tools.
 *
 * Priority (text and range stay on the same tier):
 * 1. override text (if non-empty) + override range only
 * 2. live non-empty editor selection + its range
 * 3. pendingSource text + its range only (never borrow expanded range)
 * 4. optional cursor sentence expansion + its range
 *
 * When the winning tier has no valid range, only `text` is returned.
 */
export function resolveToolSource(
  input: ResolveToolSourceInput = {},
): ToolSource | null {
  const allowCursorExpand = input.allowCursorExpand !== false;
  const exact = getExactEditorSelection();
  const pending = input.pending?.text.trim() ? input.pending : null;
  const overrideText = input.override?.text?.trim() || "";

  if (overrideText) {
    return withOptionalRange(
      overrideText,
      validRange(input.override?.from, input.override?.to),
    );
  }

  if (exact?.text.trim()) {
    return withOptionalRange(
      exact.text.trim(),
      validRange(exact.from, exact.to),
    );
  }

  if (pending) {
    return withOptionalRange(
      pending.text.trim(),
      validRange(pending.from, pending.to),
    );
  }

  if (allowCursorExpand) {
    const expanded = getRewriteSourceText();
    const text = expanded?.text.trim() || "";
    if (!text) return null;
    return withOptionalRange(
      text,
      expanded ? validRange(expanded.from, expanded.to) : undefined,
    );
  }

  return null;
}

/** Capture source for pending store when opening a tool panel. */
export function captureToolSource(
  pendingFallback?: ToolSource | null,
): ToolSource | null {
  return resolveToolSource({
    pending: pendingFallback,
    allowCursorExpand: true,
  });
}

/** True when History Replace/Preview can safely use stored offsets. */
export function hasValidSourceRange(source: {
  from?: number | null;
  to?: number | null;
  sourceFrom?: number | null;
  sourceTo?: number | null;
}): boolean {
  const from = source.from ?? source.sourceFrom;
  const to = source.to ?? source.sourceTo;
  return from != null && to != null && to > from;
}
