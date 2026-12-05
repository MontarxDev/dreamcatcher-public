import type { BibleChiclet, StoryBibleData } from "@/domain/bible/types";
import {
  formatUnlistedNamesLine,
  harvestProperNames,
} from "@/domain/bibleSync/harvestProperNames";
import type { HarvestCandidate } from "@/domain/bibleSync/types";
import type { FormatBibleResult } from "@/domain/prompt/formatBibleForPrompt";
import { mergeSeriesCodexIntoBible } from "@/domain/series/mergeSeriesCodex";
import { knownNamesWithSeries } from "@/domain/bibleSync/knownNames";
import {
  LOOKBACK_MAX_WORDS,
  buildSelectionContinuityBlock,
  lastWords,
  lookbackBeforeDocPos,
} from "@/domain/tools/selectionLookback";
import { buildGenreWorldGuard } from "@/domain/tools/genreWorldGuard";
import {
  followingTextBlock,
  manuscriptContextBlock,
  manuscriptContextForSelection,
} from "@/domain/tools/manuscriptContext";
import { getActiveEditor } from "@/lib/editorRegistry";
import { useBibleStore } from "@/stores/bibleStore";
import { useProjectStore } from "@/stores/projectStore";
import { useSeriesStore } from "@/stores/seriesStore";

export type SelectionToolContextInput = {
  /** Plain text strictly before the selection (already position-correct). */
  beforePlain: string;
  selectionText: string;
  chapterTitle?: string | null;
  /** Pre-built genre/world guard (see buildGenreWorldGuard). */
  genreGuard?: string;
  /** When set, harvest proper names from lookback+selection for prompt/chiclet. */
  knownNames?: Set<string>;
  lookbackMaxWords?: number;
};

export type SelectionToolContext = {
  lookback: string;
  continuityBlock: string;
  genreGuard: string;
  contextText: string;
  promptPrefix: string;
  /** Unstructured unlisted-names line (empty when harvest unused). */
  unlistedLine: string;
  /** Harvested unlisted names (for History “Add to Bible” chips). */
  harvest: HarvestCandidate[];
  /** Related passages from the rest of the manuscript (empty when none/excluded). */
  manuscriptContext?: string;
  /** Following text (same chapter) or next-chapter opening. */
  followingText?: string;
};

/** Pure assembly of the selection-tool prefix from already-resolved inputs. */
export function buildSelectionToolContext(
  opts: SelectionToolContextInput,
): SelectionToolContext {
  const lookback = lastWords(
    opts.beforePlain,
    opts.lookbackMaxWords ?? LOOKBACK_MAX_WORDS,
  );
  const continuityBlock = buildSelectionContinuityBlock({
    lookback,
    chapterTitle: opts.chapterTitle,
  });
  const genreGuard = opts.genreGuard ?? "";
  const contextText = [lookback, opts.selectionText].filter(Boolean).join("\n");
  const harvest =
    opts.knownNames != null
      ? harvestProperNames(contextText, opts.knownNames)
      : [];
  const unlistedLine = formatUnlistedNamesLine(harvest);
  const promptPrefix = [genreGuard, continuityBlock, unlistedLine]
    .filter(Boolean)
    .join("\n\n");
  return {
    lookback,
    continuityBlock,
    genreGuard,
    contextText,
    promptPrefix,
    unlistedLine,
    harvest,
  };
}

export type ActiveSelectionToolContext = SelectionToolContext & {
  /** Story Bible block + inject-set chiclets (empty when Bible off / no formatter). */
  bibleFormatted: FormatBibleResult;
  /** Bible chiclets + lookback/unlisted chiclets for History “Looked at”. */
  lookedAtChiclets: BibleChiclet[];
};

const EMPTY_BIBLE: FormatBibleResult = { block: "", chiclets: [] };

/**
 * The one selection-context helper for rewrite-class tools (Rewrite, Expand,
 * Describe/Related Words, Sensory, Quick Edit, Tone Restyle) — I5.
 *
 * - Lookback is read from the live ProseMirror doc strictly before `from`
 *   (I1), capped at `lookbackMaxWords`.
 * - Chapters with `excludeFromAi`: no lookback, no chapter chip, no harvest (I3).
 * - Genre/World guard honours the Bible toggle, caps world rules and never
 *   duplicates what the Bible block already carries (I2).
 * - Harvest / guard use the same merged Series Codex data the Bible block uses.
 */
export function selectionToolContextFromActiveEditor(opts: {
  selectionText: string;
  from?: number | null;
  /** Selection end (doc pos): text after it is eligible as manuscript context. */
  to?: number | null;
  /**
   * Include related passages from the rest of the manuscript (default true,
   * off for compact micro-tasks).
   */
  manuscriptContext?: boolean;
  /**
   * Build the Bible block for `contextText` (mention-gate). `data` is the
   * Bible merged with the Series Codex when that's injected. Omit if the tool
   * sends none.
   */
  formatBible?: (contextText: string, data: StoryBibleData) => FormatBibleResult;
  /** Per-tool Bible toggle (e.g. Tone "use Story Bible"); ANDed with the store flag. */
  bibleOn?: boolean;
  lookbackMaxWords?: number;
  /**
   * Micro-task (Related Words): lookback only — no genre/world guard, no
   * chapter chip, no unlisted-names harvest (the tool sends its own
   * names-only Bible line).
   */
  compact?: boolean;
}): ActiveSelectionToolContext {
  const project = useProjectStore.getState();
  const activeDoc = project.activeDocument();
  const excluded = activeDoc?.excludeFromAi === true;
  const ed = getActiveEditor();

  const beforePlain =
    !excluded && ed && !ed.isDestroyed && opts.from != null && opts.from > 0
      ? lookbackBeforeDocPos(
          ed.state.doc,
          opts.from,
          opts.lookbackMaxWords ?? LOOKBACK_MAX_WORDS,
        )
      : "";

  const bible = useBibleStore.getState();
  const bibleOn = bible.enabled && opts.bibleOn !== false;
  let data = bible.data;
  if (bibleOn && bible.projectId) {
    const series = useSeriesStore
      .getState()
      .getSeriesForProject(bible.projectId);
    if (series?.injectCodex) {
      data = mergeSeriesCodexIntoBible(bible.data, series.codex);
    }
  }

  const base = buildSelectionToolContext({
    beforePlain,
    selectionText: opts.selectionText,
    chapterTitle: excluded || opts.compact ? null : (activeDoc?.title ?? null),
    // M2: names known to the harvest = project Bible + series Codex, always
    // (the inject toggle only controls what goes into the prompt) — the same
    // source chapter sync, the idle gate and the chips use. Compact
    // (Related Words) sends no unlisted-names harvest at all.
    knownNames:
      bibleOn && !excluded && !opts.compact
        ? knownNamesWithSeries(data, bible.projectId)
        : undefined,
    lookbackMaxWords: opts.lookbackMaxWords,
  });

  const parts =
    !excluded && !opts.compact && opts.manuscriptContext !== false
      ? manuscriptContextForSelection({
          selectionText: opts.selectionText,
          from: opts.from,
          to: opts.to,
          alreadySent: base.lookback,
        })
      : { following: "", nextChapter: "", related: "" };
  const followingBlock = followingTextBlock(parts);
  const manuscriptText = [parts.following, parts.nextChapter, parts.related]
    .filter((t) => t.trim())
    .join("\n");
  const manuscriptBlock = manuscriptContextBlock(parts.related);

  // Bible mention-gate also sees the manuscript passages, so an entry named
  // there (not only in the selection) is sent too.
  const bibleFormatted =
    bibleOn && opts.formatBible
      ? opts.formatBible(
          [base.contextText, manuscriptText].filter(Boolean).join("\n"),
          data,
        )
      : EMPTY_BIBLE;

  const genreGuard = opts.compact
    ? ""
    : buildGenreWorldGuard({
    bibleEnabled: bibleOn,
    genre: data.overview.genre,
    subgenre: data.overview.subgenre,
    worldRules: data.world.magicRules,
    bibleBlock: bibleFormatted.block,
  });
  const promptPrefix = [
    genreGuard,
    manuscriptBlock,
    base.continuityBlock,
    followingBlock,
    base.unlistedLine,
  ]
    .filter(Boolean)
    .join("\n\n");
  const ctx: SelectionToolContext = {
    ...base,
    genreGuard,
    promptPrefix,
    manuscriptContext: parts.related,
    followingText: parts.following || parts.nextChapter,
  };
  return {
    ...ctx,
    bibleFormatted,
    lookedAtChiclets: [
      ...bibleFormatted.chiclets,
      ...selectionLookbackChiclets(ctx),
    ],
  };
}

/** Looked-at honesty chips for selection-tool lookback + unlisted harvest. */
export function selectionLookbackChiclets(
  ctx: Pick<SelectionToolContext, "lookback" | "unlistedLine"> &
    Partial<Pick<SelectionToolContext, "harvest" | "manuscriptContext" | "followingText">>,
): BibleChiclet[] {
  const out: BibleChiclet[] = [];
  if (ctx.lookback.trim()) {
    out.push({ id: "lookback", label: "Lookback", kind: "lookback" });
  }
  if (ctx.followingText?.trim()) {
    out.push({ id: "following", label: "Following text", kind: "lookback" });
  }
  if (ctx.manuscriptContext?.trim()) {
    out.push({ id: "manuscript", label: "Rest of manuscript", kind: "lookback" });
  }
  if (ctx.unlistedLine.trim()) {
    const names = (ctx.harvest ?? []).map((c) => ({ name: c.name, kind: c.kind }));
    out.push({
      id: "unlisted",
      label: "Unlisted names",
      kind: "unlisted",
      // Names only (already in the prompt line) — drive the History chips.
      ...(names.length ? { names } : {}),
    });
  }
  return out;
}

/** Prepend genre/continuity/unlisted prefix to a tool user prompt (no-op if empty). */
export function withSelectionPromptPrefix(
  promptPrefix: string,
  userPrompt: string,
): string {
  const prefix = promptPrefix.trim();
  if (!prefix) return userPrompt;
  return `${prefix}\n\n${userPrompt}`;
}
