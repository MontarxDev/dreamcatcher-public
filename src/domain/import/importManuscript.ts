import { manuscriptAiRoute, manuscriptAiRouteReady } from "@/ai/manuscriptAiRoute";
import { cloudProviderLabel } from "@/ai/connectionStatus";
import { countPlainWords, htmlToProsePlain } from "@/domain/analyze/htmlToPlain";
import { QUICK_CHUNK_WORDS } from "@/domain/analyze/types";
import { bibleScanEngine } from "@/domain/bibleScan/engine";
import { scanStateApi } from "@/domain/bibleScan/scanState";
import { requestConfirm } from "@/stores/confirmStore";
import { getAiSettings, setAiSettings } from "@/ai/router";
import { applySelectedProposal } from "@/domain/analyze/applySelectedProposal";
import { selectImportAutoApplyRows } from "@/domain/analyze/mergeBibleProposal";
import { runAnalyzeStory } from "@/domain/analyze/runAnalyzeStory";
import { bibleFillRunning, runBibleFillJob } from "@/stores/bibleFillJobStore";
import { parseManuscriptFile } from "@/domain/import/parseManuscript";
import { smartSplitWithAi } from "@/domain/import/smartSplitWithAi";
import type { ManuscriptImportResult } from "@/domain/import/types";
import { projectsApi } from "@/domain/projects/api";
import { useProjectStore } from "@/stores/projectStore";
import { useBibleStore } from "@/stores/bibleStore";
import { buildProfileFromSamples } from "@/domain/style/fromSamples";
import { newStyleSample } from "@/domain/style/profile";
import { useSettingsStore } from "@/stores/settingsStore";
import { openEditorWithHistory } from "@/lib/navigationHistory";

export type ImportManuscriptStage =
  | "reading"
  | "ocr"
  | "detecting"
  | "ai-split"
  | "creating"
  | "asking"
  | "analyzing"
  | "applying-bible"
  | "done";

export type ImportManuscriptOptions = {
  signal?: AbortSignal;
  /** Default true: cheap AI chaptering when heuristic confidence is unclear. */
  useAiSplit?: boolean;
  /**
   * Default true: after chapters exist, auto-run Analyze (bible + writing style)
   * and apply Story Bible + style/tone rows when AI is available.
   * Canvas / Draft / World Map are never auto-applied.
   * Flag name kept for call-site stability; covers bible + style.
   */
  autoAnalyzeBible?: boolean;
  /**
   * Cloud AI is only used after the user says yes. Default: a confirm dialog with an
   * honest request estimate. Tests / callers may supply their own answer.
   */
  confirmCloudAnalyze?: (info: CloudAnalyzeInfo) => Promise<boolean>;
  onStage?: (stage: ImportManuscriptStage, detail?: string) => void;
};

export type CloudAnalyzeInfo = {
  chapters: number;
  words: number;
  /** Estimated cloud requests: one per ~1,800-word chunk + style/overview + a possible extra. */
  requests: number;
  /** Display name of the cloud provider the text goes to. */
  providerLabel?: string;
  model: string;
};

/** Estimated request count for the quick Analyze the import would run. */
export function estimateImportAnalyze(chapters: { html: string }[]): CloudAnalyzeInfo {
  let words = 0;
  let chunks = 0;
  for (const ch of chapters) {
    const w = countPlainWords(htmlToProsePlain(ch.html));
    words += w;
    if (w > 0) chunks += Math.max(1, Math.ceil(w / QUICK_CHUNK_WORDS));
  }
  const route = manuscriptAiRoute();
  return {
    chapters: chapters.length,
    words,
    requests: chunks + 2,
    model: route.kind === "cloud" ? route.model : "grok-3-mini",
    providerLabel: cloudProviderLabel(
      route.kind === "cloud" ? route.provider : useSettingsStore.getState().cloudProvider,
    ),
  };
}

export function cloudAnalyzeConfirmText(
  i: CloudAnalyzeInfo,
  opts: { noLocalModel?: boolean } = {},
): { title: string; description: string } {
  return {
    title: "Fill the Story Bible with cloud AI?",
    description:
      (opts.noLocalModel
        ? `No local model is installed on this computer, so DreamCatcher can use your saved ${i.providerLabel ?? "cloud"} key to create chapters, fill the Story Bible and learn your writing style. ` +
          "Choosing “Use cloud AI” also lets writing tools use that key while no local model is installed (change it in Settings → AI). "
        : "") +
      `This sends your manuscript text (${i.words.toLocaleString()} words, ${i.chapters} chapter${i.chapters === 1 ? "" : "s"}) to ${i.providerLabel ?? "xAI"} (${i.model}) ` +
      `in about ${i.requests} requests, and uses your API credit. ` +
      `Choose “Not now” to skip it: nothing is sent to the cloud, your chapters stay as imported, ` +
      `names are still checked on this computer, and you can run Analyze Story or Allow AI checks in the Story Bible whenever you like.`,
  };
}

const IMPORT_AUTO_ANALYZE_SURFACES = {
  bible: true,
  style: true,
  canvas: false,
  draft: false,
  worldMap: false,
} as const;

/** Run with the selected cloud provider's cheap model (not Grok-only). */
function withCheapGrokSettings<T>(fn: () => Promise<T>): Promise<T> {
  useSettingsStore.getState().applyAiRuntime();
  const prev = getAiSettings();
  const route = manuscriptAiRoute({ allowCloudFallback: true });
  const provider = route.kind === "cloud" ? route.provider : prev.cloudProvider;
  const model = route.kind === "cloud" ? route.model : "";
  const modelKey =
    provider === "grok"
      ? "grokModel"
      : provider === "openai"
        ? "openaiModel"
        : provider === "anthropic"
          ? "anthropicModel"
          : provider === "gemini"
            ? "geminiModel"
            : "customModel";
  setAiSettings({
    mode: prev.mode === "local" ? "cloud" : prev.mode,
    cloudProvider: provider,
    ...(model ? { [modelKey]: model } : {}),
  });
  return fn().finally(() => {
    setAiSettings(prev);
  });
}

/**
 * Parse a prose file into a new project with one TipTap HTML document per chapter.
 * Unclear splits optionally use a cheap AI index-based chapterer when AI is available.
 * When AI is available, optionally auto-Analyze and apply Story Bible + writing style.
 */
/** Up to three evenly spaced chapters (≤2,000 words each) become style samples. */
export async function autoStyleProfileFromImport(
  projectId: string,
  chapters: { title?: string; html: string }[],
): Promise<boolean> {
  // Always load first and await it, so a load already in flight from
  // openProject cannot land after (and wipe) the profile we write.
  await useBibleStore.getState().loadForProject(projectId);
  const cur = useBibleStore.getState();
  if (cur.projectId !== projectId || cur.data.styleProfile?.samples.length) return false;
  const withText = chapters
    .map((c, i) => ({ i, title: c.title?.trim() || `Chapter ${i + 1}`, text: htmlToProsePlain(c.html) }))
    .filter((c) => countPlainWords(c.text) >= 40);
  if (!withText.length) return false;
  const picks =
    withText.length <= 3
      ? withText
      : [0, Math.floor(withText.length / 2), withText.length - 1].map((k) => withText[k]!);
  const samples = picks.map((c) =>
    newStyleSample({ title: c.title, text: c.text, source: "chapter" }),
  );
  const profile = buildProfileFromSamples(samples, null);
  const write = async () => {
    const now = useBibleStore.getState();
    if (now.projectId !== projectId) return;
    now.setData({ ...now.data, styleProfile: profile });
    await useBibleStore.getState().persist();
  };
  await write();
  // One re-check after the event loop turns: a late reload must not drop it.
  await new Promise((r) => setTimeout(r, 0));
  const after = useBibleStore.getState();
  if (after.projectId === projectId && !after.data.styleProfile?.samples.length) await write();
  return useBibleStore.getState().data.styleProfile?.samples.length ? true : false;
}

export async function importManuscriptFile(
  file: File,
  options: ImportManuscriptOptions = {},
): Promise<ManuscriptImportResult> {
  const useAiSplit = options.useAiSplit !== false;
  let result_style = false;
  const autoAnalyzeBible = options.autoAnalyzeBible !== false;
  const onStage = options.onStage;

  onStage?.("reading");
  const parsed = await parseManuscriptFile(file, {
    signal: options.signal,
    language: useSettingsStore.getState().manuscriptLanguage,
    onOcr: (label) => onStage?.("ocr", label),
  });
  if (parsed.chapters.length === 0) {
    throw new Error("No chapters found in that file.");
  }

  let chapters = parsed.chapters;
  let usedAiSplit = false;
  const route = await manuscriptAiRouteReady({ allowCloudFallback: true });
  onStage?.(
    "detecting",
    parsed.confidence === "clear"
      ? `Found ${chapters.length} clear chapter markers`
      : "No clear chapter markers",
  );

  // Local mode with no runnable local model fell back to the saved key: ask
  // once, before anything (split or Analyze) is sent to the cloud.
  let fallbackConsent: boolean | null = null;
  const askCloud = (i: CloudAnalyzeInfo) =>
    (
      options.confirmCloudAnalyze ??
      ((x: CloudAnalyzeInfo) =>
        requestConfirm({
          ...cloudAnalyzeConfirmText(x, { noLocalModel: route.kind === "cloud" && route.fallback === true }),
          confirmLabel: "Use cloud AI",
          cancelLabel: "Not now",
          neutral: true,
        }))
    )(i).catch(() => false);
  if (route.kind === "cloud" && route.fallback) {
    onStage?.("asking", "Waiting for your OK to use cloud AI…");
    fallbackConsent = await askCloud(estimateImportAnalyze(parsed.chapters));
    // Explicit opt-in: the writer agreed to use the key while no local model runs.
    if (fallbackConsent) useSettingsStore.getState().setAllowCloudFallback(true);
  }

  // Heuristics first: any explicit chapter heading (markdown `## Chapter N`,
  // "Chapter N" lines) is the author's structure — never AI-split over it.
  // Local mode uses Ollama. Cloud / Hybrid-with-key keeps the cheap Grok pass.
  if (
    useAiSplit &&
    parsed.confidence === "unclear" &&
    parsed.explicitChapterHeadings === 0 &&
    route.kind !== "unavailable" &&
    fallbackConsent !== false &&
    parsed.plainText.trim().length > 200
  ) {
    try {
      const runSplit = () =>
        smartSplitWithAi(parsed.plainText, {
          defaultTitle: parsed.projectName,
          markdown: parsed.format === "md",
          forceProvider: route.kind === "local" ? "ollama" : route.kind === "cloud" ? route.provider : "grok",
          maxTokens: 450,
          temperature: 0.2,
          signal: options.signal,
        });
      let smart;
      if (route.kind === "local") {
        onStage?.("ai-split", `Splitting chapters on this computer with ${route.model}…`);
        useSettingsStore.getState().applyAiRuntime();
        smart = await runSplit();
      } else {
        onStage?.("ai-split", "Asking AI for chapter breaks (cheap pass)…");
        smart = await withCheapGrokSettings(runSplit);
      }
      if (smart.chapters.length >= 2) {
        chapters = smart.chapters;
        usedAiSplit = true;
        onStage?.(
          "ai-split",
          `AI proposed ${chapters.length} chapters (~${smart.promptChars} prompt chars)`,
        );
      } else {
        onStage?.("ai-split", "AI returned no usable split — keeping single chapter");
      }
    } catch {
      onStage?.("ai-split", "AI split skipped — using single chapter");
    }
  }

  onStage?.("creating", `Creating project with ${chapters.length} chapters`);
  const project = await projectsApi.createProject(parsed.projectName);

  const existing = await projectsApi.listDocuments(project.id);
  for (const doc of existing) {
    // The empty bootstrap doc this import just created: bin it, then drop it (only binned rows can be purged).
    await projectsApi.deleteDocument(doc.id);
    await projectsApi.purgeDocument(doc.id);
  }

  for (const chapter of chapters) {
    if (options.signal?.aborted) {
      throw new DOMException("Import cancelled", "AbortError");
    }
    const created = await projectsApi.createDocument(
      project.id,
      chapter.title,
      "document",
      null,
    );
    if (chapter.html.trim()) {
      await projectsApi.updateDocumentBody(created.id, chapter.html);
    }
  }

  // Cloud AI never starts by itself after an import: hold the background sync's AI tier
  // (the local name check still runs) until the user agrees below or in the Story Bible.
  // Set before the project opens so the sync engine reads it.
  const cloudAvailable = route.kind === "cloud";
  if (cloudAvailable) {
    try {
      await scanStateApi().prefsSet(project.id, { paused: false, aiHold: true });
    } catch {
      /* best effort: the confirm below still gates the Analyze */
    }
  }

  await useProjectStore.getState().openProject(project.id);
  openEditorWithHistory(project.id);

  // Match My Style: measure the imported prose on this computer (no AI, no
  // network) so the style brief is ready from the first Rewrite/Expand.
  try {
    result_style = await autoStyleProfileFromImport(project.id, chapters);
  } catch {
    result_style = false;
  }

  const result: ManuscriptImportResult = {
    kind: "manuscript",
    projectName: project.name,
    chapterCount: chapters.length,
    usedAiSplit,
    splitConfidence: parsed.confidence,
    styleProfileBuilt: result_style,
  };

  let consent = false;
  if (autoAnalyzeBible && route.kind === "local") {
    consent = true;
    onStage?.(
      "analyzing",
      `Filling the Story Bible and writing style on this computer with ${route.model}…`,
    );
  } else if (autoAnalyzeBible && cloudAvailable) {
    if (fallbackConsent != null) {
      consent = fallbackConsent;
    } else {
      onStage?.("asking", "Waiting for your OK to use cloud AI…");
      consent = await askCloud(estimateImportAnalyze(chapters));
    }
    if (consent) {
      await bibleScanEngine.allowAi(project.id);
    } else {
      result.analyzeDeclined = true;
    }
  }

  if (consent) {
    // Single-flight with "Fill from my story" and the cleanup follow-up, and
    // the same live progress shows in the Story Bible window.
    await runBibleFillJob(project.id, async (report) => {
      const stage = onStage;
      const onStageAndReport = (st: ImportManuscriptStage, label?: string) => {
        stage?.(st, label);
        if (label) report(label);
      };
      onStageAndReport("analyzing", "Analyzing story for Story Bible & writing style…");
      try {
        if (options.signal?.aborted) {
          throw new DOMException("Analyze cancelled", "AbortError");
        }
        const runAnalyze = () =>
          runAnalyzeStory({
            scope: "project",
            depth: "quick",
            surfaces: { ...IMPORT_AUTO_ANALYZE_SURFACES },
            signal: options.signal,
            onProgress: (label) => onStageAndReport("analyzing", label),
            // Domain auto-apply: no History Loading card / no review modal.
            silent: true,
            forceProvider: route.kind === "local" ? "ollama" : undefined,
          });
        if (route.kind === "local") useSettingsStore.getState().applyAiRuntime();
        const analyzeResult =
          route.kind === "local" ? await runAnalyze() : await withCheapGrokSettings(runAnalyze);
        result.analyzeRan = true;

        onStageAndReport("applying-bible", "Applying Story Bible & writing style…");
        const autoRows = selectImportAutoApplyRows(analyzeResult.proposal.rows);
        try {
          const applied = applySelectedProposal(
            project.id,
            analyzeResult.proposal,
            autoRows,
          );
          result.bibleEntriesApplied = applied.bibleRows;
          result.styleEntriesApplied = applied.toneRows;
          const styleBit =
            applied.toneRows > 0
              ? ` + ${applied.toneRows} writing-style tone${applied.toneRows === 1 ? "" : "s"}`
              : "";
          onStageAndReport(
            "applying-bible",
            `Applied ${applied.bibleRows} Story Bible entries${styleBit}`,
          );
        } catch (applyErr) {
          // Best-effort: bible/style merge may have landed before a later surface failed.
          const msg =
            applyErr instanceof Error ? applyErr.message : String(applyErr);
          result.analyzeError = `Bible/style apply incomplete: ${msg}`;
          result.bibleEntriesApplied = result.bibleEntriesApplied ?? 0;
          result.styleEntriesApplied = result.styleEntriesApplied ?? 0;
        }
      } catch (err) {
        result.analyzeRan = true;
        if (err instanceof DOMException && err.name === "AbortError") {
          result.analyzeError =
            "Analyze cancelled — Story Bible & writing style not fully updated";
          result.bibleEntriesApplied = result.bibleEntriesApplied ?? 0;
          result.styleEntriesApplied = result.styleEntriesApplied ?? 0;
        } else {
          result.analyzeError =
            err instanceof Error ? err.message : String(err);
        }
      }
    });
  }

  onStage?.("done");
  return result;
}

export type FillBibleOutcome =
  | { status: "applied"; bibleRows: number; toneRows: number }
  /** A fill for this project is already running (import or an earlier click). */
  | { status: "busy" }
  | { status: "declined" }
  | { status: "unavailable"; message: string };

/** Honest copy when nothing can fill the Bible. */
export const FILL_BIBLE_UNAVAILABLE =
  "No AI is available to fill the Story Bible. Add a cloud API key in Settings → AI, or install a local model.";

/**
 * Manual "Fill Story Bible from my story": the same Analyze + auto-apply the
 * import runs, for a project that is already open. Local model when one can
 * run; otherwise the saved cloud key (asks first, like import).
 */
export async function fillStoryBibleFromManuscript(
  projectId: string,
  options: {
    signal?: AbortSignal;
    confirmCloudAnalyze?: (info: CloudAnalyzeInfo) => Promise<boolean>;
    onProgress?: (label: string) => void;
  } = {},
): Promise<FillBibleOutcome> {
  if (bibleFillRunning(projectId)) return { status: "busy" };
  const route = await manuscriptAiRouteReady({ allowCloudFallback: true });
  if (route.kind === "unavailable") {
    return { status: "unavailable", message: FILL_BIBLE_UNAVAILABLE };
  }
  const docs = useProjectStore
    .getState()
    .documents.filter(
      (d) => d.projectId === projectId && d.kind === "document" && !d.deletedAt && !d.excludeFromAi,
    );
  if (route.kind === "cloud") {
    const info = estimateImportAnalyze(docs.map((d) => ({ html: d.body ?? "" })));
    const ask =
      options.confirmCloudAnalyze ??
      ((i: CloudAnalyzeInfo) =>
        requestConfirm({
          ...cloudAnalyzeConfirmText(i, { noLocalModel: route.fallback === true }),
          confirmLabel: "Use cloud AI",
          cancelLabel: "Not now",
          neutral: true,
        }));
    const ok = await ask(info).catch(() => false);
    if (!ok) return { status: "declined" };
    await bibleScanEngine.allowAi(projectId);
  }
  const out = await runBibleFillJob(projectId, async (report) => {
    const runAnalyze = () =>
      runAnalyzeStory({
        scope: "project",
        depth: "quick",
        surfaces: { ...IMPORT_AUTO_ANALYZE_SURFACES },
        signal: options.signal,
        onProgress: (label) => {
          report(label);
          options.onProgress?.(label);
        },
        silent: true,
        forceProvider: route.kind === "local" ? "ollama" : undefined,
      });
    if (route.kind === "local") useSettingsStore.getState().applyAiRuntime();
    const analyzeResult =
      route.kind === "local" ? await runAnalyze() : await withCheapGrokSettings(runAnalyze);
    report("Applying Story Bible & writing style…");
    const autoRows = selectImportAutoApplyRows(analyzeResult.proposal.rows);
    return applySelectedProposal(projectId, analyzeResult.proposal, autoRows);
  });
  if (out.busy) return { status: "busy" };
  return { status: "applied", bibleRows: out.value.bibleRows, toneRows: out.value.toneRows };
}
