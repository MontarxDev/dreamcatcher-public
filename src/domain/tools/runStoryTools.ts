import { getRecentEditorText, windowDocRange } from "@/lib/editorRegistry";
import type { BibleChiclet } from "@/domain/bible/types";
import {
  selectionToolContextFromActiveEditor,
  withSelectionPromptPrefix,
} from "@/domain/tools/buildSelectionToolContext";
import { runGeneration } from "@/domain/history/runGeneration";
import { proseModeInstruction } from "@/domain/prompt/proseModeHints";
import { assembleChapterContinuity } from "@/domain/tools/assembleChapterContinuity";
import {
  parseOutlineChaptersFromContent,
  planOutlineChapterApply,
  type ProposedOutlineChapter,
} from "@/domain/tools/outlineWriteback";
import {
  captureToolSource,
  resolveToolSource,
} from "@/domain/tools/resolveToolSource";
import {
  buildSensoryUserPrompt,
  resolveWindowedSourceRange,
  rewriteClassMaxTokens,
  SELECTION_WINDOW_DEFAULT,
  selectionSoftWarnMessage,
  selectionTruncatedMessage,
  sparkBibleFormat,
  sparkSystemPrompt,
  storyAdvisorySystemPrompt,
  windowedRangeFromEditorWalk,
  windowSelection,
  windowSelectionBalanced,
  windowSelectionTail,
  type StoryAdvisoryToolKind,
} from "@/domain/tools/selectionBudget";
import { useBibleStore } from "@/stores/bibleStore";
import { useCanvasStore } from "@/stores/canvasStore";
import { useDraftStore } from "@/stores/draftStore";
import { useHistoryStore } from "@/stores/historyStore";
import { useProjectStore } from "@/stores/projectStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useSparkSettings } from "@/stores/sparkSettings";
import { toast } from "@/stores/toastStore";
import { BUILTIN_STORY_TOOLS } from "@/domain/storyTools/builtin";

/**
 * Freeze selection for toolbar / More Tools (P2-15).
 * Always re-resolve via captureToolSource so a *live* highlight refreshes
 * pendingSource; when the editor has already blurred, pending/cursor expand
 * still win so Feedback / Shrink / Sensory / Quick Edit keep range.
 */
export function ensureSparkPendingSource(): ReturnType<
  typeof resolveToolSource
> {
  const settings = useSparkSettings.getState();
  const captured = captureToolSource(settings.pendingSource);
  if (captured?.text?.trim()) {
    settings.setPendingSource(captured);
    return captured;
  }
  return null;
}

/**
 * Clear user-facing error when Feedback / Shrink / Quick Edit / Story Tools
 * have no selection and no recent prose. Never invent text on empty.
 */
export const STORY_TOOL_EMPTY_SOURCE_ERROR =
  "Select text or write some prose first.";

/**
 * Pure invent-on-empty gate for story tools that require source prose.
 * Prefers selection/pending over recent; throws when both are blank.
 */
export function requireStoryToolSource(
  selectionOrPending: string | null | undefined,
  recentProse: string | null | undefined,
): string {
  const text =
    selectionOrPending?.trim() || recentProse?.trim() || "";
  if (!text) {
    throw new Error(STORY_TOOL_EMPTY_SOURCE_ERROR);
  }
  return text;
}

/**
 * Recent editor lookback for story tools. Skipped when the active document
 * is marked excludeFromAi (research notes must not silently feed tools).
 */
export function recentProseForStoryTools(
  recentEditorText: string | null | undefined,
  excludeFromAi: boolean | undefined,
): string {
  if (excludeFromAi) return "";
  return recentEditorText?.trim() || "";
}

/**
 * Selection / pending / cursor expand, then recent prose.
 * Hard-blocks invent-on-empty (Feedback, Shrink, Quick Edit, Story Tools).
 * Match runVisualize: clear error when nothing to work from.
 */
function selectionOrRecent(): string {
  // Freeze first so toolbar one-shots keep selection after focus moves.
  ensureSparkPendingSource();
  const source = resolveToolSource({
    pending: useSparkSettings.getState().pendingSource,
    allowCursorExpand: true,
  });
  const activeDoc = useProjectStore.getState().activeDocument();
  const recent = recentProseForStoryTools(
    getRecentEditorText(400),
    activeDoc?.excludeFromAi,
  );
  return requireStoryToolSource(source?.text, recent);
}

/**
 * Slim bible for {{bible}} embed + matching Looked-at chiclets.
 * formatForPrompt already includes "Context from Story Bible:" — do not wrap again.
 */
function storyToolBibleFormatted(contextText?: string): {
  block: string;
  chiclets: BibleChiclet[];
} {
  const bible = useBibleStore.getState();
  if (!bible.enabled) return { block: "", chiclets: [] };
  return bible.formatForPromptDetailed(undefined, {
    mode: "slim",
    maxWords: 700,
    contextText,
  });
}

/**
 * Run a Story Tool by id. Security: resolves **only** from the code-only
 * builtin catalog (BUILTIN_STORY_TOOLS) — never accepts an arbitrary
 * promptTemplate from a caller, the store, or an imported archive. Unknown
 * ids are refused (no fallback, no silent no-op).
 */
export async function runStoryTool(id: string): Promise<string> {
  const tool = BUILTIN_STORY_TOOLS.find((t) => t.id === id);
  if (!tool) {
    throw new Error(`Unknown story tool: ${String(id)}`);
  }
  const raw = selectionOrRecent();
  const windowed = windowSelection(raw);
  if (windowed.softWarn) {
    toast(
      selectionSoftWarnMessage(windowed.originalWords, windowed.windowWords),
      "info",
      { ttlMs: 5000 },
    );
  }
  const embedsBible = tool.promptTemplate.includes("{{bible}}");
  const bibleFormatted = embedsBible
    ? storyToolBibleFormatted(windowed.text)
    : { block: "", chiclets: [] };
  const prompt = tool.promptTemplate
    .split("{{selection}}").join(windowed.text)
    .split("{{bible}}").join(bibleFormatted.block);
  const settings = useSettingsStore.getState();
  return runGeneration({
    tool: "plugin",
    label: `Story Tools • ${tool.name}`,
    userPrompt: prompt,
    // Bible already embedded via {{bible}}; avoid second prepend.
    useBible: false,
    // Honest Looked-at from the same inject set as the embedded block.
    lookedAtChiclets: embedsBible ? bibleFormatted.chiclets : undefined,
    temperature: settings.defaultTemperature,
    maxTokens: tool.maxTokens ?? settings.defaultMaxTokens,
    system: "You are a fiction writing assistant. Be concrete and useful.",
  });
}

/**
 * Fixed generation budgets for critique / beat summary (not prose expansion).
 * Keep sane regardless of selection length — windowing caps the *input*.
 */
export const FEEDBACK_MAX_TOKENS = 700;
export const SHRINK_RAY_MAX_TOKENS = 500;

/** Short History/card preview — first N chars of the (windowed) selection. */
export const STORY_TOOL_BEFORE_SNIPPET_CHARS = 400;

export type StoryToolWindowMode = "start" | "tail" | "balanced";

export type StoryToolSelectionPrep = {
  /** Windowed text for the model prompt. */
  text: string;
  originalWords: number;
  windowWords: number;
  truncated: boolean;
  softWarn: boolean;
  /** Window strategy used for this prep. */
  windowMode: StoryToolWindowMode;
  /** Short before-snippet for History (from windowed text). */
  beforeSnippet: string;
};

/**
 * Window selection for Feedback / Shrink Ray.
 * - Feedback uses **balanced** (start + end) so opening and climax are both visible.
 * - Shrink uses **tail** (end of chapter often holds resolution beats).
 * Soft-warn ≥6k words.
 */
export function prepareStoryToolSelection(
  raw: string,
  mode: StoryToolWindowMode = "start",
): StoryToolSelectionPrep {
  const windowed =
    mode === "tail"
      ? windowSelectionTail(raw)
      : mode === "balanced"
        ? windowSelectionBalanced(raw)
        : windowSelection(raw);
  return {
    text: windowed.text,
    originalWords: windowed.originalWords,
    windowWords: windowed.windowWords,
    truncated: windowed.truncated,
    softWarn: windowed.softWarn,
    windowMode: mode,
    beforeSnippet: windowed.text.slice(0, STORY_TOOL_BEFORE_SNIPPET_CHARS),
  };
}

function toastSoftWarnIfNeeded(prep: StoryToolSelectionPrep): void {
  if (!prep.softWarn) return;
  toast(
    selectionSoftWarnMessage(
      prep.originalWords,
      prep.windowWords,
      prep.windowMode,
    ),
    "info",
    { ttlMs: 5000 },
  );
}

export async function runFeedback(): Promise<string> {
  const prep = prepareStoryToolSelection(selectionOrRecent(), "balanced");
  toastSoftWarnIfNeeded(prep);
  return runGeneration({
    tool: "feedback",
    label: "Feedback • 5-point critique",
    userPrompt: [
      "Give a numbered 5-point critique of this passage covering:",
      "1) clarity  2) character  3) pacing  4) prose  5) emotional impact.",
      "Cite short quotes from the passage. Do not rewrite the whole passage.",
      prep.truncated
        ? "(Passage windowed for length — critique only the provided excerpt.)"
        : "",
      `"""\n${prep.text}\n"""`,
    ]
      .filter(Boolean)
      .join("\n\n"),
    useBible: true,
    bibleFormat: {
      mode: "slim",
      maxWords: 700,
      contextText: prep.text,
    },
    temperature: 0.5,
    maxTokens: FEEDBACK_MAX_TOKENS,
    beforeSnippet: prep.beforeSnippet,
    system: storyAdvisorySystemPrompt("feedback"),
  });
}

export { runContinuityCoach } from "@/domain/tools/runContinuityCoach";

export async function runShrinkRay(): Promise<string> {
  const prep = prepareStoryToolSelection(selectionOrRecent(), "tail");
  toastSoftWarnIfNeeded(prep);
  return runGeneration({
    tool: "shrink",
    label: "Shrink Ray",
    userPrompt: [
      "Summarize this chapter/passage into numbered story beats (in order).",
      "Preserve event order. No fluff or preamble — beats only.",
      prep.truncated
        ? "(Passage windowed to the trailing portion for length — beat only the provided excerpt.)"
        : "",
      `"""\n${prep.text}\n"""`,
    ]
      .filter(Boolean)
      .join("\n\n"),
    useBible: true,
    bibleFormat: {
      mode: "slim",
      maxWords: 700,
      contextText: prep.text,
    },
    temperature: 0.4,
    maxTokens: SHRINK_RAY_MAX_TOKENS,
    beforeSnippet: prep.beforeSnippet,
    system: storyAdvisorySystemPrompt("shrink"),
  });
}

/** Re-export for tests / callers that need the craft prompt kind. */
export type { StoryAdvisoryToolKind };

/** Sensory Rewrite floor — slightly above rewrite floor for detail enrichment. */
export const SENSORY_MAX_TOKENS_FLOOR = 250;
/** Quick Edit floor — matches rewrite lengthMode "same" floor. */
export const QUICK_EDIT_MAX_TOKENS_FLOOR = 200;

/**
 * Resolve the model-prompt window + a matching window range for Replace/Preview.
 * Replace/Preview target this window only (Partial) — never the untruncated tail.
 * Prefers walking the live PM doc for an exact range; falls back to the
 * string-prefix estimate when there is no active editor or no valid range.
 */
function resolveStoryToolWindowRange(source: {
  text: string;
  from?: number;
  to?: number;
}) {
  const { from, to } = source;
  const editorWalk =
    from != null && to != null && to > from
      ? windowDocRange(from, to, SELECTION_WINDOW_DEFAULT)
      : null;
  return editorWalk
    ? windowedRangeFromEditorWalk(editorWalk)
    : resolveWindowedSourceRange(source);
}


/**
 * Sensory Rewrite: full selection windowed for the prompt (~1200w).
 * When truncated, Replace/Preview use the window range only (Partial badge)
 * — never the untruncated tail.
 */
export async function runSensoryRewrite(): Promise<string> {
  ensureSparkPendingSource();
  const source = resolveToolSource({
    pending: useSparkSettings.getState().pendingSource,
    allowCursorExpand: true,
  });
  // Re-freeze resolved range so Replace stays valid after blur.
  if (source?.text?.trim()) {
    useSparkSettings.getState().setPendingSource(source);
  }
  const fullText = source?.text.trim() || selectionOrRecent();
  const { windowed, beforeSnippet, sourceFrom, sourceTo } =
    resolveStoryToolWindowRange({
      text: fullText,
      from: source?.from,
      to: source?.to,
    });
  if (windowed.truncated) {
    toast(
      selectionTruncatedMessage(windowed.originalWords, windowed.windowWords),
      "info",
      { ttlMs: 7000 },
    );
  } else if (windowed.softWarn) {
    toast(
      selectionSoftWarnMessage(windowed.originalWords, windowed.windowWords),
      "info",
      { ttlMs: 5000 },
    );
  }

  const bibleStore = useBibleStore.getState();
  const bibleFmt = sparkBibleFormat("sensory", windowed.originalWords);
  const toolCtx = selectionToolContextFromActiveEditor({
    selectionText: windowed.text,
    from: source?.from,
    to: source?.to,
    formatBible: (contextText) =>
      bibleStore.formatForPromptDetailed(undefined, {
        ...bibleFmt,
        contextText,
      }),
  });
  const bibleFormatted = toolCtx.bibleFormatted;
  const lookedAtChiclets = toolCtx.lookedAtChiclets;

  return runGeneration({
    tool: "sensory",
    label: "Sensory Rewrite",
    userPrompt: withSelectionPromptPrefix(
      toolCtx.promptPrefix,
      buildSensoryUserPrompt(windowed.text, windowed.truncated),
    ),
    useBible: true,
    bibleContext: bibleFormatted.block,
    lookedAtChiclets,
    temperature: 0.75,
    maxTokens: rewriteClassMaxTokens(
      windowed.windowWords,
      SENSORY_MAX_TOKENS_FLOOR,
    ),
    beforeSnippet,
    sourceFrom,
    sourceTo,
    sourceTruncated: windowed.truncated,
    system: sparkSystemPrompt("sensory"),
  });
}

export async function runQuickEdit(instruction: string): Promise<string> {
  ensureSparkPendingSource();
  const source = resolveToolSource({
    pending: useSparkSettings.getState().pendingSource,
    allowCursorExpand: true,
  });
  if (source?.text?.trim()) {
    useSparkSettings.getState().setPendingSource(source);
  }
  const fullText = source?.text.trim() || selectionOrRecent();
  const { windowed, beforeSnippet, sourceFrom, sourceTo } =
    resolveStoryToolWindowRange({
      text: fullText,
      from: source?.from,
      to: source?.to,
    });
  if (windowed.truncated) {
    toast(
      selectionTruncatedMessage(windowed.originalWords, windowed.windowWords),
      "info",
      { ttlMs: 7000 },
    );
  }
  const toolCtx = selectionToolContextFromActiveEditor({
    selectionText: windowed.text,
    from: source?.from,
    to: source?.to,
    formatBible: (contextText) =>
      useBibleStore.getState().formatForPromptDetailed(undefined, {
        mode: "slim",
        maxWords: 700,
        contextText,
      }),
  });
  return runGeneration({
    tool: "quickEdit",
    label: "Quick Edit",
    userPrompt: withSelectionPromptPrefix(
      toolCtx.promptPrefix,
      `Apply this edit instruction exactly:\n${instruction}\n\nOriginal:\n"""\n${windowed.text}\n"""\n\nOutput only the edited text.`,
    ),
    useBible: true,
    bibleContext: toolCtx.bibleFormatted.block,
    lookedAtChiclets: toolCtx.lookedAtChiclets,
    temperature: 0.55,
    maxTokens: rewriteClassMaxTokens(
      windowed.windowWords,
      QUICK_EDIT_MAX_TOKENS_FLOOR,
    ),
    beforeSnippet,
    sourceFrom,
    sourceTo,
    sourceTruncated: windowed.truncated,
  });
}

/**
 * Full-chapter generation maxTokens from a raw scene/extra word estimate.
 * Floor 4000 / hard cap 6000 (Wave B); tokens ≈ 2× words upper bound.
 */
export function fullChapterMaxTokens(rawWordEstimate: number): number {
  return Math.min(6000, Math.max(4000, Math.round(rawWordEstimate * 2)));
}

/**
 * Rough word estimate for chapter generation (UI preflight).
 * Capped to what fullChapterMaxTokens can actually produce (honest vs budget).
 */
export function estimateChapterWords(sceneCount: number, extraLen: number): number {
  const base = Math.max(1, sceneCount) * 700;
  const bonus = Math.min(800, Math.round(extraLen / 4));
  const raw = Math.min(6000, base + bonus);
  // tokens ≈ 2× words → budget words = maxTokens / 2 (≤ 3000 at cap)
  const budgetWords = Math.floor(fullChapterMaxTokens(raw) / 2);
  return Math.min(raw, budgetWords);
}

/** Pure preflight snapshot for Draft Generate tab chips (P2-10). */
export function planFullChapterPreflight(input: {
  sceneCount: number;
  extraLen: number;
  bibleEnabled: boolean;
  activeOutlineChapterId?: string | null;
  outlineChapters?: Array<{
    id: string;
    title: string;
    summary: string;
    pov: string;
    tense: string;
    documentId?: string;
  }> | null;
  documents?: Array<{
    id: string;
    title: string;
    body: string;
    kind?: string;
    deletedAt?: string | null;
    excludeFromAi?: boolean;
  }>;
}): {
  sceneCount: number;
  bibleOn: boolean;
  wordEstimate: number;
  maxTokens: number;
  continuitySourceCount: number;
  activeChapterTitle: string | null;
} {
  const rawBase =
    Math.max(1, input.sceneCount) * 700 +
    Math.min(800, Math.round(input.extraLen / 4));
  const raw = Math.min(6000, rawBase);
  const wordEstimate = estimateChapterWords(input.sceneCount, input.extraLen);
  const maxTokens = fullChapterMaxTokens(raw);
  const outline = input.outlineChapters ?? [];
  // Same resolution as Generate Scenes picker: sticky if valid, else first chapter.
  const chapter = resolveOutlineChapterForScenes(
    outline,
    input.activeOutlineChapterId,
  );
  const continuity = assembleChapterContinuity({
    activeDocId: chapter?.documentId ?? null,
    activeOutlineChapterId: chapter?.id ?? null,
    outlineChapters: outline.map((c) => ({
      id: c.id,
      title: c.title,
      summary: c.summary ?? "",
      documentId: c.documentId,
      pov: c.pov ?? "",
      tense: c.tense ?? "Past",
    })),
    documents: input.documents ?? [],
  });
  return {
    sceneCount: input.sceneCount,
    bibleOn: input.bibleEnabled,
    wordEstimate,
    maxTokens,
    continuitySourceCount: continuity.sources.length,
    activeChapterTitle: chapter?.title?.trim() || null,
  };
}

/** Proposed scene rows from AI JSON (no ids yet). */
export type ProposedDraftScene = {
  title: string;
  pov: string;
  tense: string;
  location: string;
  beat: string;
};

export type SceneApplyMode = "replace" | "append";

/** Non-empty draft scenes require explicit Replace all / Append / Cancel. */
export function sceneApplyNeedsConfirm(existingSceneCount: number): boolean {
  return existingSceneCount > 0;
}

/**
 * Resolve how proposed scenes apply to the draft list.
 * - empty draft + auto → replace (fill OK)
 * - non-empty + auto → needs-confirm (no silent mutate)
 * - explicit replace/append → that mode
 */
export function resolveSceneApplyMode(
  existingSceneCount: number,
  mode: SceneApplyMode | "auto" = "auto",
): SceneApplyMode | "needs-confirm" {
  if (mode === "replace" || mode === "append") return mode;
  if (existingSceneCount === 0) return "replace";
  return "needs-confirm";
}

/** History card from Generate Scenes (tool draft + label). */
export function isDraftGenerateScenesCard(card: {
  tool: string;
  label?: string;
}): boolean {
  return (
    card.tool === "draft" &&
    typeof card.label === "string" &&
    /generate scenes/i.test(card.label)
  );
}

/**
 * Apply Generate Scenes JSON from a History card to the draft list.
 * Trust: explicit replace/append only (caller confirms when non-empty).
 */
export function applyDraftScenesFromCard(
  content: string,
  mode: SceneApplyMode,
): { ok: boolean; error?: string; count: number } {
  const projectId = useProjectStore.getState().activeProjectId;
  if (!projectId) return { ok: false, error: "Open a project", count: 0 };
  const scenes = parseDraftScenesFromContent(content);
  if (scenes.length === 0) {
    return { ok: false, error: "Could not parse scenes", count: 0 };
  }
  const draft = useDraftStore.getState();
  if (mode === "append") {
    draft.appendScenes(projectId, scenes);
  } else {
    draft.quickStartFromBible(projectId, scenes);
  }
  draft.setPanelOpen(true);
  draft.setTab("scenes");
  return { ok: true, count: scenes.length };
}

/** Parse History/AI JSON into scene proposals. Pure — no store writes. */
export function parseDraftScenesFromContent(
  content: string,
  defaults?: { pov?: string; tense?: string },
): ProposedDraftScene[] {
  try {
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return [];
    const parsed = JSON.parse(jsonMatch[0]) as {
      scenes?: Array<{
        title?: string;
        pov?: string;
        tense?: string;
        location?: string;
        beat?: string;
      }>;
    };
    return (parsed.scenes ?? [])
      .filter((s) => s.title?.trim())
      .map((s) => ({
        title: s.title!.trim(),
        pov: (s.pov ?? defaults?.pov ?? "").trim(),
        tense: (s.tense ?? defaults?.tense ?? "Past").trim() || "Past",
        location: (s.location ?? "").trim(),
        beat: (s.beat ?? "").trim(),
      }));
  } catch {
    return [];
  }
}

/** Apply proposed scenes: replace list or append. */
export function applyProposedDraftScenes(
  projectId: string,
  scenes: ProposedDraftScene[],
  mode: SceneApplyMode,
): void {
  if (scenes.length === 0) return;
  const store = useDraftStore.getState();
  if (mode === "replace") {
    store.quickStartFromBible(projectId, scenes);
  } else {
    store.appendScenes(projectId, scenes);
  }
}

/** Minimal Bible plot shape for Quick Start / Fill First Chapter seeding. */
export type BiblePlotSeedInput = {
  scenes?: Array<{
    title?: string;
    pov?: string;
    tense?: string;
    location?: string;
    beat?: string;
  }>;
  beats?: Array<{ title?: string }>;
  characters?: Array<{ name?: string }>;
  locations?: Array<{ name?: string }>;
  braindump?: string;
};

/**
 * Build draft scene proposals from Story Bible plot (pure — no store writes).
 * Prefer plot.scenes; else beats; else empty fallback.
 * - `emptyFallback: "opening"` (default) — single Opening (Fill First Chapter)
 * - `emptyFallback: "triple"` — Opening / Complication / Turn (Draft Quick Start)
 * - `maxScenes` — optional positive cap (Draft Quick Start uses 5). When omitted,
 *   preserve all titled scenes/beats (Fill First Chapter must not silently drop).
 * Trust: callers must use planDraftSceneSeedApply when draft may be non-empty.
 */
export function buildQuickStartScenesFromBible(
  input: BiblePlotSeedInput,
  options?: { maxScenes?: number; emptyFallback?: "opening" | "triple" },
): ProposedDraftScene[] {
  // Only cap when caller asks; default unlimited so Fill First Chapter keeps Bible.
  const max =
    typeof options?.maxScenes === "number" && options.maxScenes > 0
      ? options.maxScenes
      : undefined;
  const emptyFallback = options?.emptyFallback ?? "opening";
  const defaultPov = (input.characters?.[0]?.name ?? "").trim();
  const defaultLoc = (input.locations?.[0]?.name ?? "").trim();
  const take = <T,>(rows: T[]): T[] =>
    max != null ? rows.slice(0, max) : rows;
  const plotScenes = take(
    (input.scenes ?? []).filter((s) => (s.title ?? "").trim()),
  ).map((s) => ({
    title: (s.title ?? "Scene").trim() || "Scene",
    pov: (s.pov ?? defaultPov).trim(),
    tense: (s.tense ?? "Past").trim() || "Past",
    location: (s.location ?? defaultLoc).trim(),
    beat: (s.beat ?? "").trim(),
  }));
  if (plotScenes.length > 0) return plotScenes;

  const beats = take(
    (input.beats ?? []).filter((b) => (b.title ?? "").trim()),
  ).map((b) => ({
    title: (b.title ?? "Beat").trim() || "Beat",
    pov: defaultPov,
    tense: "Past",
    location: defaultLoc,
    beat: (b.title ?? "").trim(),
  }));
  if (beats.length > 0) return beats;

  if (emptyFallback === "triple") {
    return [
      {
        title: "Opening",
        pov: defaultPov,
        tense: "Past",
        location: defaultLoc,
        beat: "Establish world and want",
      },
      {
        title: "Complication",
        pov: defaultPov,
        tense: "Past",
        location: defaultLoc,
        beat: "Obstacle appears",
      },
      {
        title: "Turn",
        pov: defaultPov,
        tense: "Past",
        location: defaultLoc,
        beat: "Choice with cost",
      },
    ];
  }

  return [
    {
      title: "Opening",
      pov: defaultPov,
      tense: "Past",
      location: defaultLoc,
      beat:
        (input.braindump ?? "").trim().slice(0, 80) ||
        "Establish world and want",
    },
  ];
}

/**
 * Plan applying a Bible/Quick Start seed to the draft list.
 * Empty draft → replace (fill OK). Non-empty + auto → needs-confirm (no silent mutate).
 */
export function planDraftSceneSeedApply(
  existingSceneCount: number,
  scenes: ProposedDraftScene[],
  mode: SceneApplyMode | "auto" = "auto",
): {
  scenes: ProposedDraftScene[];
  needsConfirm: boolean;
  applyMode: SceneApplyMode | null;
} {
  if (scenes.length === 0) {
    return { scenes: [], needsConfirm: false, applyMode: null };
  }
  const resolved = resolveSceneApplyMode(existingSceneCount, mode);
  if (resolved === "needs-confirm") {
    return { scenes, needsConfirm: true, applyMode: null };
  }
  return { scenes, needsConfirm: false, applyMode: resolved };
}

/** Fill empty POV/location from Story Bible when possible. */
export function quickFixDraftScenes(projectId: string): number {
  const bible = useBibleStore.getState().data;
  const draft = useDraftStore.getState().getDraft(projectId);
  const protag =
    bible.characters.find((c) => /protagonist/i.test(c.role))?.name ||
    bible.characters[0]?.name ||
    "";
  const loc = bible.world.locations[0]?.name || "";
  let fixed = 0;
  const next = draft.scenes.map((s) => {
    const patch = { ...s };
    if (!patch.pov.trim() && protag) {
      patch.pov = protag;
      fixed++;
    }
    if (!patch.location.trim() && loc) {
      patch.location = loc;
      fixed++;
    }
    if (!patch.tense.trim()) {
      patch.tense = "Past";
      fixed++;
    }
    return patch;
  });
  if (fixed > 0) {
    useDraftStore.getState().replaceDraftScenes(projectId, next);
  }
  return fixed;
}

export type GenerateScenesResult = {
  cardId: string;
  scenes: ProposedDraftScene[];
  applied: boolean;
  needsConfirm: boolean;
  applyMode: SceneApplyMode | null;
};

/** Minimal outline chapter shape for scene generation (matches Bible OutlineChapter). */
export type OutlineChapterForScenes = {
  id: string;
  title: string;
  summary: string;
  pov: string;
  tense: string;
  /** Optional linked manuscript (soft bind / Full Chapter continuity). */
  documentId?: string;
};

/**
 * Default chapter for Generate Scenes UI: first outline chapter id, or null if empty.
 * When only one chapter exists, that id is the default.
 */
export function defaultGenerateScenesChapterId(
  chapters: OutlineChapterForScenes[] | undefined | null,
): string | null {
  const list = chapters ?? [];
  return list[0]?.id ?? null;
}

/**
 * Resolve which outline chapter Generate Scenes should use.
 * - Valid chapterId → that chapter
 * - Missing/invalid id → first chapter
 * - Empty outline → undefined (caller falls back to synopsis/beats)
 */
export function resolveOutlineChapterForScenes(
  chapters: OutlineChapterForScenes[] | undefined | null,
  chapterId?: string | null,
): OutlineChapterForScenes | undefined {
  const list = chapters ?? [];
  if (list.length === 0) return undefined;
  if (chapterId) {
    const found = list.find((c) => c.id === chapterId);
    if (found) return found;
  }
  return list[0];
}

/**
 * Build the outline context string injected into the Generate Scenes prompt.
 * Chapter wins when present; otherwise synopsis + beat titles.
 */
export function buildOutlineHintForScenes(options: {
  chapter?: OutlineChapterForScenes | null;
  synopsis?: string;
  beats?: Array<{ title: string }>;
}): string {
  const chapter = options.chapter;
  if (chapter) {
    return `Chapter: ${chapter.title}\nSummary: ${chapter.summary || "(none)"}\nPOV: ${chapter.pov || "—"}\nTense: ${chapter.tense || "Past"}`;
  }
  return `Synopsis: ${options.synopsis || "(empty)"}\nBeats: ${(options.beats ?? []).map((b) => b.title).join("; ") || "(none)"}`;
}

/**
 * Pure planner: chapterId → resolved chapter + prompt hint + source kind.
 * Used by generateScenesFromOutline and unit tests for the picker → chapterId path.
 */
export function planGenerateScenesOutlineContext(input: {
  outlineChapters?: OutlineChapterForScenes[] | null;
  chapterId?: string | null;
  synopsis?: string;
  beats?: Array<{ title: string }>;
}): {
  chapter: OutlineChapterForScenes | undefined;
  outlineHint: string;
  source: "chapter" | "synopsis";
  resolvedChapterId: string | null;
} {
  const chapter = resolveOutlineChapterForScenes(
    input.outlineChapters,
    input.chapterId,
  );
  const outlineHint = buildOutlineHintForScenes({
    chapter,
    synopsis: input.synopsis,
    beats: input.beats,
  });
  return {
    chapter,
    outlineHint,
    source: chapter ? "chapter" : "synopsis",
    resolvedChapterId: chapter?.id ?? null,
  };
}

/**
 * AI: generate Draft scenes from outline chapter or plot synopsis/beats.
 * Empty draft may auto-fill. Non-empty draft never silent-replaces (Q3):
 * History always; apply only with explicit replace/append or empty fill.
 */
export async function generateScenesFromOutline(options?: {
  chapterId?: string;
  /** Default `auto`: fill when empty; when scenes exist, History-only + needsConfirm. */
  applyMode?: SceneApplyMode | "auto";
}): Promise<GenerateScenesResult> {
  const projectId = useProjectStore.getState().activeProjectId;
  if (!projectId) throw new Error("Open a project first.");
  const bible = useBibleStore.getState().data;
  const planned = planGenerateScenesOutlineContext({
    outlineChapters: bible.plot.outlineChapters,
    chapterId: options?.chapterId,
    synopsis: bible.plot.synopsis,
    beats: bible.plot.beats,
  });
  const { chapter, outlineHint } = planned;

  const cardLabel =
    chapter != null
      ? `Draft • Generate Scenes • ${chapter.title}`
      : "Draft • Generate Scenes";

  const cardId = await runGeneration({
    tool: "draft",
    label: cardLabel,
    userPrompt: `Propose 3–6 ordered scenes for a novel chapter from this outline context.\n\n${outlineHint}\n\nOutput JSON only:\n{"scenes":[{"title":"","pov":"","tense":"Past","location":"","beat":""}]}`,
    useBible: true,
    temperature: 0.55,
    maxTokens: 900,
    system:
      "You plan fiction scenes. Output valid JSON only. Use Story Bible names when known.",
  });

  const content =
    useHistoryStore.getState().cards.find((c) => c.id === cardId)?.content ??
    "";
  const scenes = parseDraftScenesFromContent(content, {
    pov: chapter?.pov,
    tense: chapter?.tense,
  });

  if (scenes.length === 0) {
    return {
      cardId,
      scenes: [],
      applied: false,
      needsConfirm: false,
      applyMode: null,
    };
  }

  const existingCount =
    useDraftStore.getState().getDraft(projectId).scenes.length;
  const resolved = resolveSceneApplyMode(
    existingCount,
    options?.applyMode ?? "auto",
  );

  if (resolved === "needs-confirm") {
    return {
      cardId,
      scenes,
      applied: false,
      needsConfirm: true,
      applyMode: null,
    };
  }

  applyProposedDraftScenes(projectId, scenes, resolved);
  return {
    cardId,
    scenes,
    applied: true,
    needsConfirm: false,
    applyMode: resolved,
  };
}

/**
 * Generate a full chapter from Draft scenes → History (default).
 * Opt-in: also create a new chapter document (Q2).
 * Soft bind (P2-09): continuity scoped to activeOutlineChapterId;
 * new doc links outline documentId when empty.
 */
export async function generateFullChapter(options?: {
  /** When true, create a new manuscript doc and fill body. Default false. */
  alsoCreateDocument?: boolean;
}): Promise<string> {
  const alsoCreateDocument = options?.alsoCreateDocument === true;
  const projectId = useProjectStore.getState().activeProjectId;
  if (!projectId) throw new Error("Open a project first.");
  const draft = useDraftStore.getState().getDraft(projectId);
  if (draft.scenes.length === 0) {
    throw new Error("Add at least one scene before generating.");
  }

  const sceneBlock = draft.scenes
    .map(
      (s, i) =>
        `${i + 1}. ${s.title}\n   POV: ${s.pov || "—"}\n   Tense: ${s.tense}\n   Location: ${s.location || "—"}\n   Beat: ${s.beat || "—"}`,
    )
    .join("\n\n");

  // Soft-bound chapter: same resolution as Generate Scenes picker (sticky → first).
  // Pass linked doc id when present so continuity is prior to this chapter only.
  const project = useProjectStore.getState();
  const bibleData = useBibleStore.getState().data;
  const outlineChapters = bibleData.plot.outlineChapters ?? [];
  const boundChapter = resolveOutlineChapterForScenes(
    outlineChapters,
    draft.activeOutlineChapterId,
  );
  const continuity = assembleChapterContinuity({
    activeDocId: boundChapter?.documentId ?? null,
    activeOutlineChapterId: boundChapter?.id ?? null,
    outlineChapters,
    documents: project.documents,
  });

  const chapterLabel = boundChapter
    ? `Draft • Full Chapter • ${boundChapter.title}`
    : "Draft • Full Chapter";

  const prompt = [
    `Write a full chapter following these scenes in order.`,
    proseModeInstruction(draft.proseMode),
    draft.extraInstructions.trim()
      ? `Extra instructions:\n${draft.extraInstructions.trim()}`
      : "",
    continuity.block.trim() || "",
    `Scenes:\n${sceneBlock}`,
    "Match Story Bible style, cast, and world. Output only the chapter prose with scene breaks as needed. No outline preamble.",
  ]
    .filter(Boolean)
    .join("\n\n");

  // Budget toward preflight estimate so mid-chapter truncation is rarer.
  // Tokens ≈ 2× words rough upper bound; floor 4000, hard cap 6000.
  const rawEstimate = Math.min(
    6000,
    Math.max(1, draft.scenes.length) * 700 +
      Math.min(800, Math.round(draft.extraInstructions.length / 4)),
  );
  const maxTokens = fullChapterMaxTokens(rawEstimate);

  const controller = new AbortController();
  useHistoryStore.getState().setAbort(controller);

  try {
    const cardId = await runGeneration({
      tool: "draft",
      label: chapterLabel,
      userPrompt: prompt,
      useBible: true,
      extraChiclets: continuity.chiclets,
      temperature: 0.75,
      maxTokens,
      signal: controller.signal,
      manageAbort: false,
      system:
        "You are a novel drafting engine. Write vivid, continuous chapter prose consistent with Story Bible, scene list, and prior Chapter Continuity when provided.",
    });

    const content =
      useHistoryStore.getState().cards.find((c) => c.id === cardId)?.content ??
      "";

    if (alsoCreateDocument && content.trim()) {
      const titleBase =
        boundChapter?.title?.trim() ||
        draft.scenes[0]?.title ||
        "Draft";
      await useProjectStore
        .getState()
        .createDocument(`Chapter — ${titleBase}`, "document");
      const doc = useProjectStore.getState().activeDocument();
      if (doc) {
        const html = content
          .split(/\n{2,}/)
          .map((p) => `<p>${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
          .join("");
        // Local first (the mounted editor reloads it; text kept even if the
        // write fails), then persist.
        useProjectStore.getState().setDocumentBodyLocal(doc.id, html);
        await useProjectStore.getState().persistDocumentBody(doc.id, html);

        // Soft bind: link outline chapter documentId when empty (never overwrite).
        if (boundChapter?.id && !boundChapter.documentId) {
          const data = useBibleStore.getState().data;
          const chapters = data.plot.outlineChapters ?? [];
          const idx = chapters.findIndex((c) => c.id === boundChapter.id);
          if (idx >= 0 && !chapters[idx]!.documentId) {
            const next = chapters.map((c, i) =>
              i === idx ? { ...c, documentId: doc.id } : c,
            );
            useBibleStore.getState().setData({
              ...data,
              plot: { ...data.plot, outlineChapters: next },
            });
          }
        }
      }
    }

    return cardId;
  } finally {
    useHistoryStore.getState().setAbort(null);
  }
}

export type GenerateOutlineResult = {
  cardId: string;
  chapters: ProposedOutlineChapter[];
  /** Always false — outline writeback is Confirm-only (never silent). */
  applied: boolean;
  needsConfirm: boolean;
};

/**
 * AI: propose outline chapters from Canvas cards → History only.
 * Never writes plot.outlineChapters; Apply from History opens Confirm.
 */
export async function generateOutlineFromCanvas(): Promise<GenerateOutlineResult> {
  const projectId = useProjectStore.getState().activeProjectId;
  if (!projectId) throw new Error("Open a project first.");
  const cards = [...useCanvasStore.getState().getCards(projectId)].sort(
    (a, b) => a.y - b.y || a.x - b.x,
  );
  if (cards.length === 0) throw new Error("Add canvas cards first.");

  const nearHint = cards
    .map((c) => {
      const neighbors = cards.filter(
        (o) =>
          o.id !== c.id &&
          Math.hypot(o.x - c.x, o.y - c.y) < 280,
      );
      const near =
        neighbors.length > 0
          ? ` (near: ${neighbors.map((n) => n.title).join(", ")})`
          : "";
      return `- [${c.kind}] ${c.title}${near}: ${c.body || "(empty)"} @(${Math.round(c.x)},${Math.round(c.y)})`;
    })
    .join("\n");

  const cardId = await runGeneration({
    tool: "canvas",
    label: "Canvas • Outline",
    userPrompt: `Propose an ordered multi-chapter story outline from these canvas cards. Treat nearby cards as related.\n\nCards:\n${nearHint}\n\nOutput JSON only:\n{"chapters":[{"title":"","summary":"","pov":"","tense":"Past"}]}\nUse 4–12 chapters when the material supports it. POV/tense optional (default Past). No manuscript prose.`,
    useBible: true,
    temperature: 0.7,
    maxTokens: 1200,
    system:
      "You plan fiction outlines. Output valid JSON only with a chapters array. Prefer Story Bible names when known.",
  });

  const content =
    useHistoryStore.getState().cards.find((c) => c.id === cardId)?.content ??
    "";
  const chapters = parseOutlineChaptersFromContent(content);
  const existingCount =
    useBibleStore.getState().data.plot.outlineChapters?.length ?? 0;
  const planned = planOutlineChapterApply(existingCount, chapters, "auto");

  // Trust: never apply here — even when outline is empty.
  return {
    cardId,
    chapters: planned.chapters,
    applied: false,
    needsConfirm: planned.needsConfirm,
  };
}

/** History-only — user applies to board via History “Apply to board”. */
export async function generateCanvasTwist(): Promise<string> {
  const projectId = useProjectStore.getState().activeProjectId;
  if (!projectId) throw new Error("Open a project first.");
  const cards = useCanvasStore.getState().getCards(projectId);
  const summary = cards
    .map((c) => `${c.title}: ${c.body}`)
    .join("\n")
    .slice(0, 2000);

  return runGeneration({
    tool: "canvas",
    label: "Canvas • Twist",
    userPrompt: `Suggest one surprising plot twist that fits this board.\n\n${summary || "(empty board — invent from Bible)"}`,
    useBible: true,
    temperature: 0.95,
    maxTokens: 400,
  });
}

/** Apply a completed Canvas • Twist History card onto the board as a beat. */
export function applyCanvasTwistToBoard(
  projectId: string,
  body: string,
): string {
  const text = body.trim();
  if (!text) throw new Error("Nothing to add to the board.");
  return useCanvasStore.getState().addCard(projectId, "beat", {
    title: "Twist",
    body: text.slice(0, 500),
  });
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
