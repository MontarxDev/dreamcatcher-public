import { collectBibleEntityNames } from "@/domain/bible/bibleEntityMentions";
import type { StoryBibleData } from "@/domain/bible/types";
import {
  classifyRambles,
  splitKept,
  type RambleContext,
  type RambleSegment,
  type RecheckStats,
} from "@/domain/stt/rambleFilter";
import {
  collapseRepeats,
  type RemovedRepeat,
  type RepeatLevel,
} from "@/domain/stt/repeatCollapse";

export type PostDictationOptions = {
  repeats: RepeatLevel;
  ramble: boolean;
  ctx: RambleContext;
  /** Only called when `ramble` is on and the heuristic cannot vouch for the text. */
  chat: (system: string, prompt: string, opts?: { maxTokens?: number }) => Promise<string>;
};

export type PostDictationResult = {
  /** What would be inserted now (ramble held out, repeats collapsed). */
  text: string;
  /** Repeats collapsed but nothing held out — the whole thing. */
  fullText: string;
  removedRepeats: RemovedRepeat[];
  rambleSegments: RambleSegment[] | null;
  needsReview: boolean;
  rambleError?: string;
  /** Unclear parts re-asked one at a time; absent when the filter is off. */
  recheck?: RecheckStats;
};

export async function postProcessDictation(
  cleaned: string,
  opts: PostDictationOptions,
): Promise<PostDictationResult> {
  const { text: collapsed, removed } = collapseRepeats(cleaned, { level: opts.repeats });
  if (!opts.ramble) {
    return {
      text: collapsed,
      fullText: collapsed,
      removedRepeats: removed,
      rambleSegments: null,
      needsReview: false,
    };
  }
  const res = await classifyRambles(collapsed, opts.ctx, { chat: opts.chat });
  const { kept } = splitKept(res.segments);
  const heldOut = res.segments.some((s) => !s.keep);
  return {
    text: heldOut ? kept : collapsed,
    fullText: collapsed,
    removedRepeats: removed,
    rambleSegments: res.segments,
    needsReview: heldOut,
    rambleError: res.error,
    recheck: res.recheck,
  };
}

const MAX_SUMMARY = 400;

export function buildRambleContext(
  bible: StoryBibleData,
  projectName: string,
  documentId: string | null,
): RambleContext {
  const outline = bible.plot.outlineChapters.find(
    (c) => documentId && c.documentId === documentId && c.summary.trim(),
  );
  const genre = [bible.overview.genre, bible.overview.subgenre]
    .map((s) => s.trim())
    .filter(Boolean)
    .join(" ");
  return {
    title: projectName,
    genre,
    names: collectBibleEntityNames(bible),
    summary: (outline?.summary ?? bible.overview.braindump ?? "").slice(0, MAX_SUMMARY),
  };
}
