import { callAI, getLastRouteMeta, routeInfoOf } from "@/ai/router";
import type { VisualizeKind } from "@/ai/types";
import type { BibleChiclet } from "@/domain/bible/types";
import type { FormatBibleOptions } from "@/domain/prompt/formatBibleForPrompt";
import { useBibleStore } from "@/stores/bibleStore";
import { useHistoryStore } from "@/stores/historyStore";
import { useProjectStore } from "@/stores/projectStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { usePromptLogStore } from "@/stores/promptLogStore";
import { runLocalCanonCheck } from "@/domain/canon/localCanonCheck";

export type RunGenerationInput = {
  tool: string;
  label: string;
  userPrompt: string;
  /** When true, prepend Story Bible context if bible store enabled (and not overridden) */
  useBible?: boolean;
  /** Extra chiclet exclude ids for this generation */
  excludeIds?: string[];
  /**
   * Prebuilt Story Bible block for multi-card batches (avoids N× reformat +
   * identical token payloads when only the variant line changes).
   * When set, skips formatForPrompt; pass matching `lookedAtChiclets`.
   */
  bibleContext?: string;
  /**
   * Chiclets for entities actually present in `bibleContext` (from
   * formatForPromptDetailed). Required for honest History when prebuilding.
   * When omitted with bibleContext, Bible chiclets are empty (no full-cast lie).
   */
  lookedAtChiclets?: BibleChiclet[];
  /** Formatting mode when building bible (ignored if bibleContext is set). */
  bibleFormat?: Pick<FormatBibleOptions, "mode" | "maxWords" | "contextText">;
  /**
   * Extra Looked-at chiclets (e.g. Chapter Continuity sources). Merged after
   * Bible chiclets; filtered by excludeIds.
   */
  extraChiclets?: BibleChiclet[];
  system?: string;
  temperature?: number;
  maxTokens?: number;
  /** Shared abort for multi-card batches */
  signal?: AbortSignal;
  /** Skip registering a new AbortController (batch already set one) */
  manageAbort?: boolean;
  beforeSnippet?: string;
  sourceFrom?: number;
  sourceTo?: number;
  /** Model only saw a windowed head of a longer selection. */
  sourceTruncated?: boolean;
  brainstormCategory?: string;
  /** Tool preset id stored on the card (e.g. "related-words"). */
  presetId?: string;
  visualizeKind?: VisualizeKind;
  /** Expect image result (Visualize) */
  expectImage?: boolean;
  /**
   * Reuse this History card instead of adding another. Used for the single
   * rhythm retry so the writer still sees one draft.
   */
  intoCardId?: string;
};

/** Highlight-rewrite cards name the model that actually answered. */
export function rewriteCardLabel(base: string, model: string): string {
  const name = model.trim();
  if (!name) return base;
  const suffix = ` · ${name}`;
  return base.endsWith(suffix) ? base : `${base}${suffix}`;
}

/**
 * Shared generation pipeline: History pending card → stream → complete/error.
 */
export async function runGeneration(input: RunGenerationInput): Promise<string> {
  const projectId = useProjectStore.getState().activeProjectId;
  const bible = useBibleStore.getState();
  const useBible =
    input.useBible === undefined
      ? bible.enabled
      : Boolean(input.useBible) && bible.enabled;
  const excludeIds = input.excludeIds ?? [];

  let bibleBlock = "";
  let bibleChiclets: BibleChiclet[] = [];
  if (useBible) {
    if (input.bibleContext != null) {
      bibleBlock = input.bibleContext;
      // Prefer caller-supplied inject-set chiclets; never invent full-cast list.
      bibleChiclets = (input.lookedAtChiclets ?? []).filter(
        (c) => !excludeIds.includes(c.id),
      );
    } else {
      const detailed = bible.formatForPromptDetailed(
        excludeIds,
        input.bibleFormat,
      );
      bibleBlock = detailed.block;
      bibleChiclets = detailed.chiclets.filter(
        (c) => !excludeIds.includes(c.id),
      );
    }
  } else if (input.lookedAtChiclets?.length) {
    // Bible already embedded in userPrompt (story tools {{bible}}, visualize
    // story context) — still surface honest Looked-at chips without a second prepend.
    bibleChiclets = input.lookedAtChiclets.filter(
      (c) => !excludeIds.includes(c.id),
    );
  }

  const extraChiclets = (input.extraChiclets ?? []).filter(
    (c) => !excludeIds.includes(c.id),
  );
  const chiclets = [...bibleChiclets, ...extraChiclets];

  const fullPrompt = bibleBlock
    ? `${bibleBlock}\n\nUser request: ${input.userPrompt}`
    : input.userPrompt;

  // Only reinforce continuity when the caller did not supply a custom system
  // (tools often already embed bible/continuity instructions — avoid double tokens).
  const continuityHint =
    useBible && !input.system
      ? " Honor Story Bible style, characters, relationships, and world rules. Stay consistent with established facts; do not invent contradictions."
      : "";
  const system =
    (input.system ??
      "You are a fiction writing assistant. Write vivid, coherent prose.") +
    continuityHint;

  const history = useHistoryStore.getState();
  const hasRange =
    input.sourceFrom != null &&
    input.sourceTo != null &&
    input.sourceTo > input.sourceFrom;
  const activeDocId = useProjectStore.getState().activeDocumentId;

  const reuse =
    input.intoCardId != null &&
    history.cards.some((card) => card.id === input.intoCardId);
  const cardId = reuse
    ? input.intoCardId!
    : history.addPending({
        projectId,
        tool: input.tool,
        label: input.label,
        promptSummary: input.userPrompt.slice(0, 160),
        chiclets,
        beforeSnippet: input.beforeSnippet,
        sourceFrom: hasRange ? input.sourceFrom : undefined,
        sourceTo: hasRange ? input.sourceTo : undefined,
        sourceTruncated: input.sourceTruncated === true,
        sourceDocumentId: activeDocId,
        brainstormCategory: input.brainstormCategory,
        presetId: input.presetId,
        kind: input.expectImage ? "image" : "text",
        visualizeKind: input.visualizeKind,
        imagePrompt: input.expectImage ? fullPrompt : undefined,
      });
  if (reuse) {
    history.updateCard(cardId, { status: "pending", error: undefined });
  }

  const manageAbort = input.manageAbort !== false;
  let controller: AbortController | null = null;
  if (manageAbort) {
    controller = new AbortController();
    history.setAbort(controller);
  }

  const signal = input.signal ?? controller?.signal;
  const settings = useSettingsStore.getState();

  const stampRouteMeta = (result: unknown) => {
    const meta = getLastRouteMeta();
    const info = routeInfoOf(result);
    const model = info?.model?.trim() ?? "";
    useHistoryStore.getState().updateCard(cardId, {
      providerUsed: info?.provider ?? meta?.provider,
      providerFallback: info?.retried ?? meta?.fallback,
      ...(input.tool === "rewrite" && model
        ? { label: rewriteCardLabel(input.label, model) }
        : {}),
    });
  };

  // "Why did the AI write this?": keep exactly what was sent (session only).
  usePromptLogStore.getState().record(cardId, {
    system,
    prompt: fullPrompt,
    bibleBlock,
    request: input.userPrompt,
  });

  try {
    const result = await callAI({
      tool: input.tool,
      prompt: fullPrompt,
      system,
      options: {
        stream: !input.expectImage,
        signal,
        temperature: input.temperature ?? settings.defaultTemperature,
        maxTokens: input.maxTokens ?? settings.defaultMaxTokens,
        visualizeKind: input.visualizeKind,
        onToken: (full) => {
          useHistoryStore.getState().updateCard(cardId, { content: full });
        },
      },
    });

    stampRouteMeta(result);
    if (result.kind === "image") {
      useHistoryStore.getState().completeImageCard(
        cardId,
        result.urlOrPath,
        result.mime,
      );
    } else {
      useHistoryStore.getState().completeCard(cardId, result.text);
      // Optional free second canon check on the local model (off by default).
      if (settings.localCanonCheck && bibleBlock) {
        void runLocalCanonCheck({ cardId, tool: input.tool, canon: bibleBlock, output: result.text });
      }
    }
    if (manageAbort) useHistoryStore.getState().setAbort(null);
    return cardId;
  } catch (err) {
    if (reuse) {
      if (manageAbort) useHistoryStore.getState().setAbort(null);
      throw err;
    }
    const aborted =
      (err instanceof DOMException && err.name === "AbortError") ||
      (err instanceof Error && err.name === "AbortError");
    if (aborted) {
      useHistoryStore.getState().failCard(cardId, "Cancelled", "cancelled");
    } else {
      useHistoryStore.getState().failCard(
        cardId,
        err instanceof Error ? err.message : "Generation failed",
      );
    }
    if (manageAbort) useHistoryStore.getState().setAbort(null);
    throw err;
  }
}
