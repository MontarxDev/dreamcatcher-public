/**
 * Outline AI writeback (rank 18 / outline-ai-writeback):
 * AI proposes outline chapters → History → Confirm → plot.outlineChapters.
 * NEVER silent mutate Story Bible outline.
 */
import { newId, type OutlineChapter } from "@/domain/bible/types";
import { useBibleStore } from "@/stores/bibleStore";

/** Proposed chapter row from AI / History (no id yet). */
export type ProposedOutlineChapter = {
  title: string;
  summary: string;
  pov: string;
  tense: string;
};

export type OutlineApplyMode = "replace" | "append";

/**
 * Non-empty existing outline always needs Confirm.
 * Empty outline still needs Confirm (Bible outline is never silent-filled).
 */
export function outlineApplyNeedsConfirm(
  _existingChapterCount: number,
  proposedCount: number,
): boolean {
  return proposedCount > 0;
}

/**
 * Resolve how proposed chapters apply to plot.outlineChapters.
 * - auto → always needs-confirm when there are proposals (NEVER silent)
 * - explicit replace/append → that mode (caller already confirmed)
 */
export function resolveOutlineApplyMode(
  existingChapterCount: number,
  mode: OutlineApplyMode | "auto" = "auto",
  proposedCount = 1,
): OutlineApplyMode | "needs-confirm" | "noop" {
  if (proposedCount <= 0) return "noop";
  if (mode === "replace" || mode === "append") return mode;
  // Empty or non-empty: never auto-write Bible outline.
  void existingChapterCount;
  return "needs-confirm";
}

/**
 * Plan applying outline proposals to the Bible Plot outline.
 * Trust: auto never returns an applyMode — always needsConfirm when chapters exist.
 */
export function planOutlineChapterApply(
  existingChapterCount: number,
  chapters: ProposedOutlineChapter[],
  mode: OutlineApplyMode | "auto" = "auto",
): {
  chapters: ProposedOutlineChapter[];
  needsConfirm: boolean;
  applyMode: OutlineApplyMode | null;
} {
  if (chapters.length === 0) {
    return { chapters: [], needsConfirm: false, applyMode: null };
  }
  const resolved = resolveOutlineApplyMode(
    existingChapterCount,
    mode,
    chapters.length,
  );
  if (resolved === "noop") {
    return { chapters: [], needsConfirm: false, applyMode: null };
  }
  if (resolved === "needs-confirm") {
    return { chapters, needsConfirm: true, applyMode: null };
  }
  return { chapters, needsConfirm: false, applyMode: resolved };
}

/** Normalize tense strings to Past/Present/Future when recognizable. */
export function normalizeOutlineTense(raw: string | undefined | null): string {
  const t = (raw ?? "").trim();
  if (!t) return "Past";
  const lower = t.toLowerCase();
  if (lower.startsWith("pres")) return "Present";
  if (lower.startsWith("fut")) return "Future";
  if (lower.startsWith("past")) return "Past";
  return t;
}

/**
 * Parse History/AI content into outline chapter proposals.
 * Prefer JSON `{"chapters":[...]}`; fall back to numbered list lines.
 * Pure — no store writes.
 */
export function parseOutlineChaptersFromContent(
  content: string,
): ProposedOutlineChapter[] {
  const text = (content ?? "").trim();
  if (!text) return [];

  const fromJson = parseOutlineJson(text);
  if (fromJson.length > 0) return fromJson;

  return parseOutlineNumberedList(text);
}

function parseOutlineJson(content: string): ProposedOutlineChapter[] {
  try {
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return [];
    const parsed = JSON.parse(jsonMatch[0]) as {
      chapters?: Array<{
        title?: string;
        summary?: string;
        pov?: string;
        tense?: string;
      }>;
      // Tolerate alternate keys some models use
      outline?: Array<{
        title?: string;
        summary?: string;
        pov?: string;
        tense?: string;
      }>;
    };
    const rows = parsed.chapters ?? parsed.outline ?? [];
    return rows
      .filter((c) => (c.title ?? "").trim())
      .map((c) => ({
        title: (c.title ?? "").trim(),
        summary: (c.summary ?? "").trim(),
        pov: (c.pov ?? "").trim(),
        tense: normalizeOutlineTense(c.tense),
      }));
  } catch {
    return [];
  }
}

/**
 * Numbered outline fallback, e.g.:
 * 1. Harbor Arrival — Ship docks at dusk
 * 2. The Betrayal
 *    Marcus turns coat
 */
function parseOutlineNumberedList(content: string): ProposedOutlineChapter[] {
  const lines = content.split(/\r?\n/);
  const chapters: ProposedOutlineChapter[] = [];
  let current: ProposedOutlineChapter | null = null;

  const heading =
    /^\s*(?:\d+[\).\]]\s*|Chapter\s+\d+[:.\-–—]?\s*)(.+)$/i;

  for (const line of lines) {
    const m = line.match(heading);
    if (m) {
      if (current) chapters.push(current);
      const rest = m[1]!.trim();
      // Split "Title — summary" or "Title: summary"
      const split = rest.match(
        /^(.+?)\s*(?:[—–\-:]{1,2}|\s+-\s+)\s+(.+)$/,
      );
      if (split) {
        current = {
          title: split[1]!.trim(),
          summary: split[2]!.trim(),
          pov: "",
          tense: "Past",
        };
      } else {
        current = {
          title: rest,
          summary: "",
          pov: "",
          tense: "Past",
        };
      }
      continue;
    }
    const trimmed = line.trim();
    if (current && trimmed && !/^#{1,3}\s/.test(trimmed)) {
      current.summary = current.summary
        ? `${current.summary} ${trimmed}`
        : trimmed;
    }
  }
  if (current) chapters.push(current);
  return chapters.filter((c) => c.title.length > 0);
}

/** Map proposals to OutlineChapter rows with fresh ids (no document links). */
export function proposedToOutlineChapters(
  chapters: ProposedOutlineChapter[],
): OutlineChapter[] {
  return chapters.map((c) => ({
    id: newId("och"),
    title: c.title,
    summary: c.summary,
    pov: c.pov,
    tense: c.tense || "Past",
  }));
}

/**
 * Pure merge of existing outline with proposals (no store writes).
 * Empty proposals leave `existing` unchanged.
 */
export function mergeOutlineChapterApply(
  existing: OutlineChapter[],
  chapters: ProposedOutlineChapter[],
  mode: OutlineApplyMode,
): OutlineChapter[] {
  if (chapters.length === 0) return existing;
  const nextRows = proposedToOutlineChapters(chapters);
  return mode === "replace" ? nextRows : [...existing, ...nextRows];
}

/**
 * Apply proposed outline chapters to Story Bible plot.outlineChapters.
 * Caller must have confirmed — this is the only write path from AI proposals.
 */
export function applyProposedOutlineChapters(
  chapters: ProposedOutlineChapter[],
  mode: OutlineApplyMode,
): OutlineChapter[] {
  const store = useBibleStore.getState();
  const data = store.data;
  const existing = data.plot.outlineChapters ?? [];
  if (chapters.length === 0) return existing;
  const outlineChapters = mergeOutlineChapterApply(existing, chapters, mode);
  store.setData({
    ...data,
    plot: {
      ...data.plot,
      outlineChapters,
    },
  });
  return outlineChapters;
}

/** History card detector — re-export single source of truth. */
export { isCanvasOutlineCard } from "@/domain/history/historyApply";

/** Confirm copy for applying outline proposals (History / review UI). */
export function outlineApplyConfirmCopy(input: {
  existingCount: number;
  proposedCount: number;
  mode?: OutlineApplyMode;
}): { title: string; description: string; confirmLabel: string } {
  const n = input.proposedCount;
  const mode = input.mode ?? "replace";
  if (input.existingCount <= 0) {
    return {
      title: "Apply outline chapters to Plot?",
      description: `Add ${n} chapter${n === 1 ? "" : "s"} to Story Bible → Plot outline. Manuscript documents are not changed.`,
      confirmLabel: "Apply to outline",
    };
  }
  if (mode === "append") {
    return {
      title: "Append outline chapters?",
      description: `Append ${n} chapter${n === 1 ? "" : "s"} after your existing ${input.existingCount} outline chapter${input.existingCount === 1 ? "" : "s"}. Document links on current chapters are kept. Manuscript is not changed.`,
      confirmLabel: "Append chapters",
    };
  }
  return {
    title: "Replace Plot outline chapters?",
    description: `Replace ${input.existingCount} existing outline chapter${input.existingCount === 1 ? "" : "s"} with ${n} proposed chapter${n === 1 ? "" : "s"}. Linked document ids on the old rows will be cleared. Manuscript is not changed.`,
    confirmLabel: "Replace outline",
  };
}
