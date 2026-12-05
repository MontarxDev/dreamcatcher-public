/**
 * Soft labels for builtin story tools that overlap first-class tools
 * (Feedback / Continuity / Shrink Ray / Rewrite). Labels only — no deletion.
 */

/** First-class tools that some curated story tools approximate. */
export type FirstClassToolOverlap =
  | "Feedback"
  | "Continuity"
  | "Shrink Ray"
  | "Rewrite";

export const FIRST_CLASS_TOOL_OVERLAPS: readonly FirstClassToolOverlap[] = [
  "Feedback",
  "Continuity",
  "Shrink Ray",
  "Rewrite",
] as const;

/** Minimal shape needed for soft grouping (avoids circular import with builtin). */
export type StoryToolOverlapFields = {
  overlapsTool?: FirstClassToolOverlap;
};

/**
 * Canonical description shape: "Like {tool} — {alternate angle}".
 * Used so Story Tools panel and tests share one contract.
 */
export function formatOverlapDescription(
  tool: FirstClassToolOverlap,
  alternateAngle: string,
): string {
  const angle = alternateAngle.trim();
  if (!angle) return `Like ${tool}`;
  // Avoid double "Like X —" if caller already prefixed.
  if (/^like\s+/i.test(angle)) return angle;
  return `Like ${tool} — ${angle}`;
}

/** True when a description follows the overlap label contract. */
export function isOverlapDescription(
  description: string,
  tool?: FirstClassToolOverlap,
): boolean {
  const d = description.trim();
  if (tool) {
    return new RegExp(`^Like\\s+${escapeRegExp(tool)}\\s*[—–-]\\s*.+`, "i").test(
      d,
    );
  }
  return /^Like\s+(Feedback|Continuity(?:\s+Coach)?|Shrink\s+Ray|Rewrite)\s*[—–-]\s*.+/i.test(
    d,
  );
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export type StoryToolOverlapGroup<
  T extends StoryToolOverlapFields = StoryToolOverlapFields,
> = {
  tool: FirstClassToolOverlap | null;
  /** Section heading for soft grouping in the Story Tools panel. */
  heading: string;
  tools: T[];
};

/**
 * Soft-group story tools: overlapping first (by tool order), then the rest.
 * Preserves relative order within each bucket. Does not drop tools.
 */
export function groupStoryToolsByOverlap<T extends StoryToolOverlapFields>(
  tools: T[],
): StoryToolOverlapGroup<T>[] {
  const byTool = new Map<FirstClassToolOverlap, T[]>();
  for (const tool of FIRST_CLASS_TOOL_OVERLAPS) {
    byTool.set(tool, []);
  }
  const rest: T[] = [];

  for (const t of tools) {
    const tool = t.overlapsTool;
    if (tool && byTool.has(tool)) {
      byTool.get(tool)!.push(t);
    } else {
      rest.push(t);
    }
  }

  const groups: StoryToolOverlapGroup<T>[] = [];
  for (const tool of FIRST_CLASS_TOOL_OVERLAPS) {
    const list = byTool.get(tool)!;
    if (list.length === 0) continue;
    groups.push({
      tool,
      heading: overlapGroupHeading(tool),
      tools: list,
    });
  }
  if (rest.length > 0) {
    groups.push({
      tool: null,
      heading: "More tools",
      tools: rest,
    });
  }
  return groups;
}

export function overlapGroupHeading(tool: FirstClassToolOverlap): string {
  return `Related to ${tool}`;
}

/** Short badge text for a story tool card (e.g. "Like Feedback"). */
export function overlapBadgeLabel(
  tool: FirstClassToolOverlap | undefined,
): string | null {
  if (!tool) return null;
  return `Like ${tool}`;
}

/** Card copy without the internal "Like {tool} —" prefix. */
export function storyToolFaceDescription(description: string): string {
  const stripped = description.replace(/^Like\s+.+?\s+[—-]\s+/i, "").trim();
  if (!stripped) return description;
  return stripped.charAt(0).toUpperCase() + stripped.slice(1);
}
