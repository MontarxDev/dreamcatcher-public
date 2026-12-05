import { callAI } from "@/ai/router";
import type { AiProviderId, CallAiInput } from "@/ai/types";
import { seriesNameSourceForProject } from "@/domain/bibleSync/knownNames";
import {
  ANALYZE_LOG_PATH_HINT,
  analyzeAppendLog,
} from "@/domain/analyze/analyzeLog";
import {
  countProposalByKind,
  countWords,
  formatDurationMs,
  formatMemoryCounts,
  formatMemoryDelta,
  formatProposalCounts,
  memoryCounts,
  snippetRaw,
} from "@/domain/analyze/analyzeLogMetrics";
import {
  buildPassAPrompt,
  buildPassBPrompt,
  buildPassCPrompt,
  CHUNK_SCHEMA_HINT,
  PACK_SCHEMA_HINT,
  SYNTH_SCHEMA_HINT,
} from "@/domain/analyze/buildAnalyzePrompt";
import { dropUnevidencedGenre } from "@/domain/analyze/genreEvidence";
import { buildProposalFromMemory } from "@/domain/analyze/buildProposalFromMemory";
import {
  chunkCorpus,
  shouldUseHierarchical,
} from "@/domain/analyze/chunkText";
import {
  collectSourceText,
  type CollectSourceInput,
} from "@/domain/analyze/collectSourceText";
import {
  collectStyleExcerpts,
  formatStyleExcerpts,
} from "@/domain/analyze/collectStyleExcerpts";
import {
  applyPackagingToMemory,
  applySynthesisToMemory,
  formatDigestBrief,
  formatEntityBrief,
  mergeChunkIntoMemory,
  seedMemoryFromBible,
  type EntityMemory,
} from "@/domain/analyze/entityMemory";
import {
  parseChunkExtract,
  parseJsonLoose,
  parsePackagingExtract,
  parseSynthesisExtract,
} from "@/domain/analyze/parseExtractJson";
import { dropTitleOnlyNames } from "@/domain/analyze/titleGrounding";
import {
  DEEP_CHUNK_WORDS,
  isLargeAnalyzeJob,
  largeAnalyzeWarningMessage,
  QUICK_CHUNK_WORDS,
  type AnalyzeDepth,
  type AnalyzeSurfaces,
  type ProjectAnalyzeProposal,
  type TextChunk,
} from "@/domain/analyze/types";
import { useBibleStore } from "@/stores/bibleStore";
import { useCanvasStore } from "@/stores/canvasStore";
import { useDraftStore } from "@/stores/draftStore";
import { useHistoryStore } from "@/stores/historyStore";
import { useProjectStore } from "@/stores/projectStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { toast } from "@/stores/toastStore";
import { useWorldMapStore } from "@/stores/worldMapStore";

export type RunAnalyzeOptions = {
  scope: CollectSourceInput["scope"];
  depth: AnalyzeDepth;
  surfaces: AnalyzeSurfaces;
  documentIds?: string[];
  selectionText?: string;
  liveEditorText?: string | null;
  chunkWords?: number;
  signal?: AbortSignal;
  onProgress?: (label: string) => void;
  /**
   * Domain auto-apply paths (import / cleanup Bible refresh).
   * Skips History pending card + sidebar focus so UI is not left on
   * Loading/Generating; callers apply the proposal themselves.
   * Manual Analyze via analyzeStore must leave this false (default) so
   * finishCard stays deferred until after the Analyze popover unmounts.
   */
  silent?: boolean;
  /**
   * Pin the provider. Import / cleanup in Local mode pass "ollama" so a saved
   * cloud key cannot route the manuscript to a cloud host.
   */
  forceProvider?: AiProviderId;
};

function callAnalyze(input: CallAiInput, forceProvider?: AiProviderId) {
  if (!forceProvider) return callAI(input);
  return callAI({
    ...input,
    options: { ...input.options, forceProvider },
  });
}

export type RunAnalyzeResult = {
  proposal: ProjectAnalyzeProposal;
  historyCardId: string;
  summary: string;
  chunkCount: number;
  logPath: string | null;
};

function tryJsonOk(raw: string): { ok: boolean; error?: string } {
  try {
    parseJsonLoose(raw);
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

type ExtractChunkResult = {
  memory: EntityMemory;
  parseFailed: boolean;
};

async function extractChunk(
  chunk: TextChunk,
  memory: EntityMemory,
  depth: AnalyzeDepth,
  surfaces: AnalyzeSurfaces,
  signal: AbortSignal | undefined,
  log: (lines: string[]) => Promise<void>,
  /** 0-based index; late chunks use a tighter entity-brief budget. */
  chunkIndex = 0,
  forceProvider?: AiProviderId,
): Promise<ExtractChunkResult> {
  const before = memoryCounts(memory);
  const words = countWords(chunk.text);
  const t0 = performance.now();
  // Late chunks already carry a large memory graph — tighten brief tokens.
  const briefBudget = chunkIndex >= 5 ? 600 : 1000;
  // Full JSON schema on chunk 0 only; later chunks use abbreviated field roster.
  const schemaDetail = chunkIndex === 0 ? "full" : "abbrev";
  const { system, user } = buildPassAPrompt({
    depth,
    surfaces,
    entityBrief: formatEntityBrief(memory, briefBudget),
    digestBrief: formatDigestBrief(memory),
    chunkTitle: chunk.title,
    chunkText: chunk.text,
    schemaDetail,
  });
  // A real Grok reply for a ~300-word chapter is ~900-1100 tokens; 900 cut it off mid-JSON.
  const maxTokens = depth === "quick" ? 1600 : 2000;
  const result = await callAnalyze(
    {
      tool: "analyze",
      prompt: user,
      system,
      options: { temperature: 0.2, maxTokens, signal },
    },
    forceProvider,
  );
  let ms = performance.now() - t0;

  if (result.kind !== "text") {
    await log([
      `passA chunk="${chunk.title}" words=${words} ms=${formatDurationMs(ms)} result=non_text`,
    ]);
    return { memory, parseFailed: false };
  }

  let rawText = result.text;
  let json = tryJsonOk(rawText);
  let retried = false;

  // One repair pass when local models return non-JSON (silent drop was common).
  // Skip when the model returned empty — repair has nothing useful to re-send.
  // Always re-send full schema + chunk TEXT (user.slice alone can drop TEXT
  // for late chunks where entityBrief/schema consume the 4k prefix).
  if (!json.ok && rawText.trim()) {
    retried = true;
    const t1 = performance.now();
    const chunkTextForRepair =
      chunk.text.length > 12_000
        ? chunk.text.slice(0, 12_000) + "\n…[truncated]"
        : chunk.text;
    const repair = await callAnalyze(
      {
        tool: "analyze",
        prompt:
          "Your previous reply was not valid JSON. Reply again with ONLY a single JSON object matching this schema — no markdown fences, no commentary.\n\n" +
          `Schema:\n${CHUNK_SCHEMA_HINT}\n\n` +
          "Previous reply (truncated):\n" +
          rawText.slice(0, 1200) +
          "\n\nOriginal request context (truncated):\n" +
          user.slice(0, 2500) +
          `\n\nChapter/chunk: ${chunk.title}\n\nTEXT:\n${chunkTextForRepair}\n\nReturn JSON only.`,
        system:
          "You fix malformed JSON for story entity extraction. Output a single valid JSON object only.",
        options: { temperature: 0.1, maxTokens, signal },
      },
      forceProvider,
    );
    ms = performance.now() - t0;
    const repairMs = performance.now() - t1;
    if (repair.kind === "text") {
      rawText = repair.text;
      json = tryJsonOk(rawText);
      await log([
        `passA chunk="${chunk.title}" repair_retry ms=${formatDurationMs(repairMs)} parse=${json.ok ? "ok" : "fail"}`,
      ]);
    } else {
      await log([
        `passA chunk="${chunk.title}" repair_retry ms=${formatDurationMs(repairMs)} result=non_text`,
      ]);
    }
  }

  const grounded = dropTitleOnlyNames(parseChunkExtract(rawText), chunk.title, chunk.text);
  const extract = grounded.extract;
  const next = mergeChunkIntoMemory(memory, extract);
  const after = memoryCounts(next);
  const lines = [
    `passA chunk="${chunk.title}" words=${words} ms=${formatDurationMs(ms)} parse=${json.ok ? "ok" : "fail"}${retried ? " retried=1" : ""} delta=${formatMemoryDelta(before, after)} after=${formatMemoryCounts(after)}`,
  ];
  if (grounded.dropped.length) {
    lines.push(`passA title_only_names_dropped=${JSON.stringify(grounded.dropped)}`);
  }
  if (!json.ok) {
    lines.push(
      `passA parse_error=${json.error ?? "unknown"} snippet=${snippetRaw(rawText)}`,
    );
  }
  await log(lines);
  return { memory: next, parseFailed: !json.ok };
}

/**
 * Multi-pass Analyze Story orchestration → ProjectAnalyzeProposal.
 */
export async function runAnalyzeStory(
  options: RunAnalyzeOptions,
): Promise<RunAnalyzeResult> {
  const project = useProjectStore.getState();
  const projectId = project.activeProjectId;
  const documents = project.documents;
  const activeDocumentId = project.activeDocumentId;

  const corpus = collectSourceText({
    scope: options.scope,
    documents,
    activeDocumentId,
    documentIds: options.documentIds,
    selectionText: options.selectionText,
    liveEditorText: options.liveEditorText,
  });

  if (corpus.totalWords === 0 || corpus.chapters.length === 0) {
    throw new Error("No story text to analyze in the selected scope.");
  }

  const settings = useSettingsStore.getState();
  const chunkWords =
    options.chunkWords ||
    settings.analyzeChunkWords ||
    (options.depth === "quick" ? QUICK_CHUNK_WORDS : DEEP_CHUNK_WORDS);

  const chunks = chunkCorpus(corpus, {
    depth: options.depth,
    chunkWords,
  });

  const history = useHistoryStore.getState();
  const silent = options.silent === true;
  const controller = options.signal ? null : new AbortController();
  const signal = options.signal ?? controller?.signal;
  if (controller && !silent) history.setAbort(controller);

  const cardId = silent
    ? ""
    : history.addPending({
        projectId,
        tool: "analyze",
        label: "Analyze Story • starting…",
        promptSummary: `${options.depth} · ${corpus.chapters.length} chapter(s) · ${corpus.totalWords} words`,
      });

  const report = (label: string) => {
    options.onProgress?.(label);
    if (cardId) {
      history.updateCard(cardId, { label: `Analyze Story • ${label}` });
    }
  };

  let logPath: string | null = null;
  const log = async (lines: string[]) => {
    const path = await analyzeAppendLog(lines);
    if (path) logPath = path;
  };

  const runStart = performance.now();

  try {
    const hierarchical = shouldUseHierarchical(corpus);
    const largeJob = isLargeAnalyzeJob(chunks.length, corpus.totalWords);
    await log([
      "==== analyze session start ====",
      `projectId=${projectId ?? "none"} depth=${options.depth} scope=${options.scope}`,
      `words=${corpus.totalWords} chapters=${corpus.chapters.length} chunks=${chunks.length} chunkWords=${chunkWords} hierarchical=${hierarchical}`,
      `surfaces=${JSON.stringify(options.surfaces)}`,
      ...(largeJob
        ? [
            `large_project=1 warn="${largeAnalyzeWarningMessage(chunks.length)}"`,
          ]
        : []),
    ]);
    if (largeJob) {
      toast(largeAnalyzeWarningMessage(chunks.length), "info", { ttlMs: 10_000 });
    }

    let memory = seedMemoryFromBible(useBibleStore.getState().data);
    await log([`seed memory ${formatMemoryCounts(memoryCounts(memory))}`]);

    // Pass A — always process every chunk (hierarchical no longer drops mid-chapter).
    // Hierarchical flag still logs corpus size heuristics for metrics/debugging.
    await log([
      hierarchical && options.depth === "deep"
        ? `passA mode=hierarchical-full chunks=${chunks.length} (all chapter chunks; no first-chunk drop)`
        : `passA mode=full chunks=${chunks.length}`,
    ]);
    {
      let i = 0;
      let parseFails = 0;
      for (const chunk of chunks) {
        if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
        i++;
        report(`Pass A ${i}/${chunks.length} · ${chunk.title}`);
        const extracted = await extractChunk(
          chunk,
          memory,
          options.depth,
          options.surfaces,
          signal,
          log,
          i - 1,
          options.forceProvider,
        );
        memory = extracted.memory;
        if (extracted.parseFailed) parseFails += 1;
      }
      if (parseFails > 0) {
        await log([`passA parse_fail_count=${parseFails} of ${chunks.length}`]);
      }
    }

    // Pass B — style + overview
    if (options.surfaces.bible || options.surfaces.style) {
      report("Pass B · style & overview");
      const excerpts = collectStyleExcerpts(corpus);
      const t0 = performance.now();
      const { system, user } = buildPassBPrompt({
        entityBrief: formatEntityBrief(memory),
        styleNotes: memory.styleNotes,
        excerptsBlock: formatStyleExcerpts(excerpts),
        surfaces: options.surfaces,
      });
      const result = await callAnalyze(
        {
          tool: "analyze",
          prompt: user,
          system,
          options: { temperature: 0.3, maxTokens: 1200, signal },
        },
        options.forceProvider,
      );
      let ms = performance.now() - t0;
      if (result.kind === "text") {
        let rawText = result.text;
        let json = tryJsonOk(rawText);
        let retried = false;
        // One repair when Pass B returns non-JSON (style/overview would be lost).
        if (!json.ok && rawText.trim()) {
          retried = true;
          const t1 = performance.now();
          const repair = await callAnalyze(
            {
              tool: "analyze",
              prompt:
                "Your previous reply was not valid JSON. Reply again with ONLY a single JSON object matching this schema — no markdown fences, no commentary.\n\n" +
                `Schema:\n${SYNTH_SCHEMA_HINT}\n\n` +
                "Previous reply (truncated):\n" +
                rawText.slice(0, 1200) +
                "\n\nOriginal request context (truncated):\n" +
                user.slice(0, 3500) +
                "\n\nReturn JSON only.",
              system:
                "You fix malformed JSON for story bible synthesis. Output a single valid JSON object only.",
              options: { temperature: 0.1, maxTokens: 1200, signal },
            },
            options.forceProvider,
          );
          ms = performance.now() - t0;
          const repairMs = performance.now() - t1;
          if (repair.kind === "text") {
            rawText = repair.text;
            json = tryJsonOk(rawText);
            await log([
              `passB repair_retry ms=${formatDurationMs(repairMs)} parse=${json.ok ? "ok" : "fail"}`,
            ]);
          } else {
            await log([
              `passB repair_retry ms=${formatDurationMs(repairMs)} result=non_text`,
            ]);
          }
        }
        memory = applySynthesisToMemory(
          memory,
          parseSynthesisExtract(rawText),
        );
        const lines = [
          `passB ms=${formatDurationMs(ms)} excerpts=${excerpts.length} parse=${json.ok ? "ok" : "fail"}${retried ? " retried=1" : ""} memory=${formatMemoryCounts(memoryCounts(memory))}`,
        ];
        if (!json.ok) {
          lines.push(
            `passB parse_error=${json.error ?? "unknown"} snippet=${snippetRaw(rawText)}`,
          );
        }
        await log(lines);
      } else {
        await log([
          `passB ms=${formatDurationMs(ms)} result=non_text`,
        ]);
      }
    } else {
      await log(["passB skipped (surfaces off)"]);
    }

    // Pass C — deep packaging when themes/journeys sparse.
    // Gate on canvas OR worldMap (not canvas-only) so map-only deep runs get journeys.
    if (
      options.depth === "deep" &&
      (options.surfaces.canvas || options.surfaces.worldMap)
    ) {
      const sparseThemes =
        options.surfaces.canvas && memory.themes.length < 2;
      const sparseJourneys =
        options.surfaces.worldMap &&
        memory.packagingJourneys.length === 0 &&
        memory.journeyStops.length < 2;
      if (sparseThemes || sparseJourneys) {
        report("Pass C · themes & journeys");
        const t0 = performance.now();
        const { system, user } = buildPassCPrompt({
          entityBrief: formatEntityBrief(memory),
          existingThemes: memory.themes,
          locationNames: memory.locations.map((l) => l.name),
        });
        const result = await callAnalyze(
          {
            tool: "analyze",
            prompt: user,
            system,
            options: { temperature: 0.3, maxTokens: 900, signal },
          },
          options.forceProvider,
        );
        let ms = performance.now() - t0;
        if (result.kind === "text") {
          let rawText = result.text;
          let json = tryJsonOk(rawText);
          let retried = false;
          if (!json.ok && rawText.trim()) {
            retried = true;
            const t1 = performance.now();
            const repair = await callAnalyze(
              {
                tool: "analyze",
                prompt:
                  "Your previous reply was not valid JSON. Reply again with ONLY a single JSON object matching this schema — no markdown fences, no commentary.\n\n" +
                  `Schema:\n${PACK_SCHEMA_HINT}\n\n` +
                  "Previous reply (truncated):\n" +
                  rawText.slice(0, 1200) +
                  "\n\nOriginal request context (truncated):\n" +
                  user.slice(0, 3500) +
                  "\n\nReturn JSON only.",
                system:
                  "You fix malformed JSON for theme/journey packaging. Output a single valid JSON object only.",
                options: { temperature: 0.1, maxTokens: 900, signal },
              },
              options.forceProvider,
            );
            ms = performance.now() - t0;
            const repairMs = performance.now() - t1;
            if (repair.kind === "text") {
              rawText = repair.text;
              json = tryJsonOk(rawText);
              await log([
                `passC repair_retry ms=${formatDurationMs(repairMs)} parse=${json.ok ? "ok" : "fail"}`,
              ]);
            } else {
              await log([
                `passC repair_retry ms=${formatDurationMs(repairMs)} result=non_text`,
              ]);
            }
          }
          memory = applyPackagingToMemory(
            memory,
            parsePackagingExtract(rawText),
          );
          const lines = [
            `passC ms=${formatDurationMs(ms)} sparseThemes=${sparseThemes} sparseJourneys=${sparseJourneys} parse=${json.ok ? "ok" : "fail"}${retried ? " retried=1" : ""} themes=${memory.themes.length} journeys=${memory.packagingJourneys.length}`,
          ];
          if (!json.ok) {
            lines.push(
              `passC parse_error=${json.error ?? "unknown"} snippet=${snippetRaw(rawText)}`,
            );
          }
          await log(lines);
        } else {
          await log([`passC ms=${formatDurationMs(ms)} result=non_text`]);
        }
      } else {
        await log([
          `passC skipped (not sparse) themes=${memory.themes.length} journeys=${memory.packagingJourneys.length} stops=${memory.journeyStops.length}`,
        ]);
      }
    } else {
      await log(["passC skipped (depth/surfaces)"]);
    }

    const bible = useBibleStore.getState().data;
    const canvasCards = useCanvasStore.getState().getCards(projectId);
    const draft = useDraftStore.getState().getDraft(projectId);
    const worldMap = projectId
      ? useWorldMapStore.getState().getMap(projectId)
      : undefined;

    // Genre only with evidence in the analysed text (never guess "Fantasy").
    const corpusText = corpus.chapters.map((c) => c.text).join("\n");
    memory = dropUnevidencedGenre(memory, corpusText);

    const proposal = buildProposalFromMemory({
      memory,
      bible,
      canvasCards,
      draftScenes: draft.scenes,
      draftExtra: draft.extraInstructions,
      depth: options.depth,
      surfaces: options.surfaces,
      worldMap,
      // Series Codex names: Analyze proposes them unselected (never duplicates).
      series: seriesNameSourceForProject(projectId)?.source ?? null,
    });

    const byKind = countProposalByKind(proposal);
    const elapsed = performance.now() - runStart;
    await log([
      `done total=${formatDurationMs(elapsed)} proposalRows=${proposal.rows.length} ${formatProposalCounts(byKind)}`,
      `log=${logPath ?? ANALYZE_LOG_PATH_HINT}`,
      "==== analyze session end ====",
    ]);

    const summary = [
      `Analyzed ${corpus.totalWords} words across ${corpus.chapters.length} chapter(s) (${chunks.length} chunks).`,
      `Proposal: ${proposal.rows.length} change(s).`,
      `Characters: ${proposal.rows.filter((r) => r.kind === "character").length}`,
      `Locations: ${proposal.rows.filter((r) => r.kind === "location").length}`,
      `Factions: ${proposal.rows.filter((r) => r.kind === "faction").length}`,
      `Canvas: ${proposal.rows.filter((r) => r.kind === "canvasCard").length}`,
      `Draft: ${proposal.rows.filter((r) => r.kind === "draftScene").length}`,
      `Map: ${proposal.rows.filter((r) => r.kind === "mapEdge" || r.kind === "mapJourney").length}`,
      "",
      "Open Analyze review to apply selected changes.",
      `Log: ${logPath ?? ANALYZE_LOG_PATH_HINT}`,
    ].join("\n");

    // Do not finishCard here for interactive runs — analyzeStore settles after
    // the Analyze popover unmounts so history + large proposal are not flushed
    // in the same turn. Silent domain paths never create a pending card.

    return {
      proposal,
      historyCardId: cardId,
      summary,
      chunkCount: chunks.length,
      logPath,
    };
  } catch (err) {
    const msg =
      err instanceof Error
        ? err.name === "AbortError"
          ? "Canceled"
          : err.message
        : "Analyze failed";
    const elapsed = performance.now() - runStart;
    await log([
      `error status=${msg} total=${formatDurationMs(elapsed)}`,
      `log=${logPath ?? ANALYZE_LOG_PATH_HINT}`,
      "==== analyze session end ====",
    ]);
    if (cardId) {
      history.failCard(cardId, msg, msg === "Canceled" ? "cancelled" : "error");
    }
    if (controller && !silent) history.setAbort(null);
    throw err;
  }
}
