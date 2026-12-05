import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/EmptyState";
import { OverlayDialog } from "@/components/ui/OverlayDialog";
import { VoiceTextarea } from "@/components/voice/VoiceTextarea";
import { describeProseModeBackend } from "@/domain/prompt/proseModeBackend";
import {
  PROSE_MODE_CRAFT_SUFFIX,
  PROSE_MODE_HONESTY_LEAD,
  PROSE_MODE_WILL_RUN_PREFIX,
} from "@/domain/prompt/proseModeHints";
import {
  applyProposedDraftScenes,
  buildQuickStartScenesFromBible,
  defaultGenerateScenesChapterId,
  generateFullChapter,
  generateScenesFromOutline,
  planDraftSceneSeedApply,
  planFullChapterPreflight,
  quickFixDraftScenes,
  resolveOutlineChapterForScenes,
  type ProposedDraftScene,
  type SceneApplyMode,
} from "@/domain/tools/runStoryTools";
import { BibleEntityUnderlineInput } from "@/components/tools/draft/BibleEntityUnderlineInput";
import { collectBibleEntityNames } from "@/domain/bible/bibleEntityMentions";
import { cn } from "@/lib/utils";
import { useBibleStore } from "@/stores/bibleStore";
import {
  requestConfirm,
  softDeleteCopy,
} from "@/stores/confirmStore";
import { useSelectedCloudKeyPresent } from "@/stores/cloudKeyStatusStore";
import { useDraftStore } from "@/stores/draftStore";
import { aiOfflineHint, useCanUseAi } from "@/ai/canUseAi";
import { useHistoryStore } from "@/stores/historyStore";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { useProjectStore } from "@/stores/projectStore";
import { useRecycleStore } from "@/stores/recycleStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { toast } from "@/stores/toastStore";
import { PROSE_MODES, type ProseModeId } from "@/stores/writeSettings";
import { ArrowDown, ArrowUp, Clapperboard, Plus, Trash2, X } from "lucide-react";

export function DraftPanel() {
  const open = useDraftStore((s) => s.panelOpen);
  const setOpen = useDraftStore((s) => s.setPanelOpen);
  const tab = useDraftStore((s) => s.tab);
  const setTab = useDraftStore((s) => s.setTab);
  const projectId = useProjectStore((s) => s.activeProjectId);
  const byProject = useDraftStore((s) => s.byProject);
  const draft = useMemo(() => {
    if (!projectId) {
      return {
        scenes: [],
        extraInstructions: "",
        proseMode: "muse-1.5" as const,
        activeOutlineChapterId: null as string | null,
      };
    }
    const raw = byProject[projectId];
    return {
      scenes: raw?.scenes ?? [],
      extraInstructions: raw?.extraInstructions ?? "",
      proseMode: raw?.proseMode ?? ("muse-1.5" as const),
      activeOutlineChapterId: raw?.activeOutlineChapterId ?? null,
    };
  }, [projectId, byProject]);
  const addScene = useDraftStore((s) => s.addScene);
  const updateScene = useDraftStore((s) => s.updateScene);
  const softDeleteDraftScene = useRecycleStore((s) => s.softDeleteDraftScene);
  const reorderScenes = useDraftStore((s) => s.reorderScenes);
  const setExtra = useDraftStore((s) => s.setExtraInstructions);
  const setProseMode = useDraftStore((s) => s.setProseMode);
  const setActiveOutlineChapterId = useDraftStore(
    (s) => s.setActiveOutlineChapterId,
  );
  const bible = useBibleStore((s) => s.data);
  const bibleEnabled = useBibleStore((s) => s.enabled);
  const entityNames = useMemo(
    () => (bibleEnabled ? collectBibleEntityNames(bible) : []),
    [bible, bibleEnabled],
  );
  const outlineChapters = bible.plot.outlineChapters ?? [];
  const documents = useProjectStore((s) => s.documents) ?? [];
  const canAi = useCanUseAi();
  const busy = useHistoryStore((s) => s.activeAbort != null);
  const aiMode = useSettingsStore((s) => s.aiMode);
  const cloudProvider = useSettingsStore((s) => s.cloudProvider);
  const ollamaModel = useSettingsStore((s) => s.ollamaModel);
  const hybridToolSource = useSettingsStore((s) => s.hybridToolSource);
  const ollamaConnected = useOllamaStatusStore((s) => s.connected);
  const cloudKeyPresent = useSelectedCloudKeyPresent();
  const draftBackendLabel = describeProseModeBackend({
    mode: aiMode,
    cloudProvider,
    ollamaModel,
    hybridToolSource,
    tool: "draft",
    ollamaConnected,
    cloudKeyPresent,
  });
  const [error, setError] = useState<string | null>(null);
  /** Q2: History default; opt-in chapter document OFF by default. */
  const [alsoCreateDocument, setAlsoCreateDocument] = useState(false);
  /**
   * Q3 + trust residual: pending seed/AI scenes when draft already has scenes.
   * source distinguishes History-backed AI vs Bible Quick Start copy.
   */
  const [pendingScenes, setPendingScenes] = useState<ProposedDraftScene[] | null>(
    null,
  );
  const [pendingSceneSource, setPendingSceneSource] = useState<
    "ai" | "bible-seed"
  >("ai");
  /**
   * Soft-bound outline chapter (P2-09): sticky per project via draftStore.
   * Prefer persisted choice; fall back to first outline chapter.
   */
  const effectiveChapterId = useMemo(() => {
    const sticky = draft.activeOutlineChapterId;
    if (sticky && outlineChapters.some((c) => c.id === sticky)) {
      return sticky;
    }
    return defaultGenerateScenesChapterId(outlineChapters);
  }, [draft.activeOutlineChapterId, outlineChapters]);
  const selectedOutlineChapter = useMemo(
    () => resolveOutlineChapterForScenes(outlineChapters, effectiveChapterId),
    [outlineChapters, effectiveChapterId],
  );
  const preflight = useMemo(
    () =>
      planFullChapterPreflight({
        sceneCount: draft.scenes.length,
        extraLen: draft.extraInstructions.length,
        bibleEnabled,
        activeOutlineChapterId: effectiveChapterId,
        outlineChapters,
        documents,
      }),
    [
      draft.scenes.length,
      draft.extraInstructions.length,
      bibleEnabled,
      effectiveChapterId,
      outlineChapters,
      documents,
    ],
  );

  const onSelectChapter = (chapterId: string | null) => {
    if (!projectId) return;
    setActiveOutlineChapterId(projectId, chapterId);
  };

  if (!open) return null;

  const move = (id: string, dir: -1 | 1) => {
    if (!projectId) return;
    const ids = draft.scenes.map((s) => s.id);
    const idx = ids.indexOf(id);
    const next = idx + dir;
    if (idx < 0 || next < 0 || next >= ids.length) return;
    const copy = [...ids];
    [copy[idx], copy[next]] = [copy[next], copy[idx]];
    reorderScenes(projectId, copy);
  };

  const onGenerate = async () => {
    setError(null);
    if (!projectId) {
      setError("Open a project first.");
      return;
    }
    if (!canAi) {
      setError(aiOfflineHint());
      return;
    }
    try {
      if (effectiveChapterId) {
        setActiveOutlineChapterId(projectId, effectiveChapterId);
      }
      await generateFullChapter({ alsoCreateDocument });
      setOpen(false);
      toast(
        alsoCreateDocument
          ? "Full chapter in History and a new document"
          : "Full chapter in History — Insert when ready",
        "success",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Generate failed");
    }
  };

  const onGenerateScenes = async () => {
    setError(null);
    if (!projectId) {
      setError("Open a project first.");
      return;
    }
    if (!canAi) {
      setError(aiOfflineHint());
      return;
    }
    try {
      // Persist sticky chapter so Full Chapter continuity matches this run.
      if (effectiveChapterId) {
        setActiveOutlineChapterId(projectId, effectiveChapterId);
      }
      const result = await generateScenesFromOutline({
        applyMode: "auto",
        chapterId: effectiveChapterId ?? undefined,
      });
      setTab("scenes");
      if (result.needsConfirm && result.scenes.length > 0) {
        setPendingSceneSource("ai");
        setPendingScenes(result.scenes);
        toast("Scenes proposed in History — choose how to apply", "info");
        return;
      }
      if (result.applied) {
        toast(
          selectedOutlineChapter
            ? `Scenes from “${selectedOutlineChapter.title}” — review list, then Generate Chapter`
            : "Scenes generated from synopsis — review list, then Generate Chapter",
          "success",
        );
      } else if (result.scenes.length === 0) {
        toast(
          outlineChapters.length === 0
            ? "Could not parse scenes from synopsis/beats — check History card"
            : "Could not parse scenes — check History card",
          "info",
        );
      } else {
        toast("Scenes in History only — draft list unchanged", "info");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Scene generate failed");
    }
  };

  const onConfirmSceneApply = (mode: SceneApplyMode) => {
    if (!projectId || !pendingScenes) return;
    applyProposedDraftScenes(projectId, pendingScenes, mode);
    setPendingScenes(null);
    setTab("scenes");
    toast(
      mode === "replace"
        ? "Scenes replaced — review list, then Generate Chapter"
        : "Scenes appended — review list, then Generate Chapter",
      "success",
    );
  };

  const onCancelSceneApply = () => {
    setPendingScenes(null);
    toast("Kept existing scenes — proposal remains in History", "info");
  };

  const onQuickFix = () => {
    if (!projectId) return;
    const n = quickFixDraftScenes(projectId);
    toast(
      n > 0
        ? `Quick Fix filled ${n} empty field(s) from Story Bible`
        : "Nothing to fix — scenes look complete",
      n > 0 ? "success" : "info",
    );
  };

  const onQuickStart = () => {
    if (!projectId) return;
    const scenes = buildQuickStartScenesFromBible(
      {
        scenes: bible.plot.scenes,
        beats: bible.plot.beats,
        characters: bible.characters,
        locations: bible.world.locations,
        braindump: bible.overview.braindump,
      },
      { maxScenes: 5, emptyFallback: "triple" },
    );

    const plan = planDraftSceneSeedApply(draft.scenes.length, scenes, "auto");
    if (plan.needsConfirm) {
      setPendingSceneSource("bible-seed");
      setPendingScenes(plan.scenes);
      toast("Draft already has scenes — choose Replace, Append, or Cancel", "info");
      return;
    }
    if (plan.applyMode) {
      applyProposedDraftScenes(projectId, plan.scenes, plan.applyMode);
      toast("Scenes loaded from Story Bible", "success");
    }
  };

  return (
    <OverlayDialog
      open={open}
      onClose={() => setOpen(false)}
      titleId="dc-draft-title"
      zClass="z-[var(--dc-z-overlay)]"
      panelClassName="flex max-h-[min(90vh,42rem)] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-[var(--dc-panel-solid,#fff)] shadow-2xl"
    >
        <div data-dialog-header="" className="flex items-center justify-between border-b border-[var(--dc-border)] px-5 py-3">
          <h2 id="dc-draft-title" className="dc-serif text-xl">Draft</h2>
          <button
            type="button"
            className="rounded-full p-2 hover:bg-[var(--dc-hover-fill)]"
            onClick={() => setOpen(false)}
            aria-label="Close"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="flex border-b border-[var(--dc-border)] px-3">
          {(
            [
              ["scenes", "Scenes"],
              ["generate", "Generate Chapter"],
              ["settings", "Settings"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={cn(
                "px-3 py-2.5 text-sm",
                tab === id
                  ? "border-b-2 border-[var(--dc-accent)] font-medium"
                  : "text-[var(--dc-ink-muted)]",
              )}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-auto px-5 py-4">
          {!projectId && (
            <p className="text-sm text-[var(--dc-ink-muted)]">
              Open a project to manage scenes.
            </p>
          )}

          {projectId && tab === "scenes" && (
            <div className="space-y-3">
              {draft.scenes.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => addScene(projectId)}
                  >
                    <Plus className="size-3.5" />
                    Add Scene
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={onQuickStart}
                  >
                    Quick Start from Bible
                  </Button>
                </div>
              )}
              {draft.scenes.length === 0 && (
                <EmptyState
                  size="sm"
                  icon={<Clapperboard />}
                  title="No scenes yet"
                  body="A scene is one step of your draft: who is there, where it happens and the key beat. Quick Start pulls a scene list from your Story Bible plot, or add scenes yourself. Generate Chapter then writes from this list."
                  action={
                    <div className="flex flex-wrap justify-center gap-2">
                      <Button type="button" size="sm" onClick={onQuickStart}>
                        Quick Start from Bible
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => addScene(projectId)}
                      >
                        <Plus className="size-3.5" />
                        Add Scene
                      </Button>
                    </div>
                  }
                />
              )}
              {draft.scenes.map((scene, index) => (
                <div
                  key={scene.id}
                  className="rounded-xl border border-[var(--dc-border)] bg-[var(--dc-tool-bar)]/40 p-3"
                >
                  <div className="mb-2 flex items-center gap-2">
                    <span className="text-xs font-bold text-[var(--dc-ink-muted)]">
                      {index + 1}.
                    </span>
                    <BibleEntityUnderlineInput
                      className="min-w-0 flex-1 rounded-md border border-[var(--dc-border)] bg-transparent px-2 py-1 text-sm font-medium"
                      value={scene.title}
                      entityNames={entityNames}
                      aria-label={`Scene ${index + 1} title`}
                      onChange={(title) =>
                        updateScene(projectId, scene.id, { title })
                      }
                    />
                    <button
                      type="button"
                      className="dc-icon-btn-sm hover:bg-[var(--dc-panel)]"
                      onClick={() => move(scene.id, -1)}
                      aria-label="Move up"
                    >
                      <ArrowUp className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      className="dc-icon-btn-sm hover:bg-[var(--dc-panel)]"
                      onClick={() => move(scene.id, 1)}
                      aria-label="Move down"
                    >
                      <ArrowDown className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      className="dc-icon-btn-sm text-[var(--dc-danger-fg)] hover:bg-[var(--dc-panel)]"
                      onClick={() => {
                        void (async () => {
                          const name = scene.title.trim() || "Draft scene";
                          const ok = await requestConfirm(softDeleteCopy(name));
                          if (!ok) return;
                          softDeleteDraftScene(projectId, scene);
                          toast(
                            `Moved “${name}” to Recycling Bin`,
                            "success",
                          );
                        })();
                      }}
                      aria-label="Move scene to Recycling Bin"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <BibleEntityUnderlineInput
                      className="rounded-md border border-[var(--dc-border)] bg-transparent px-2 py-1"
                      placeholder="POV"
                      value={scene.pov}
                      entityNames={entityNames}
                      aria-label={`Scene ${index + 1} POV`}
                      onChange={(pov) =>
                        updateScene(projectId, scene.id, { pov })
                      }
                    />
                    <select
                      className="rounded-md border border-[var(--dc-border)] bg-transparent px-2 py-1"
                      value={scene.tense}
                      onChange={(e) =>
                        updateScene(projectId, scene.id, {
                          tense: e.target.value,
                        })
                      }
                    >
                      <option>Past</option>
                      <option>Present</option>
                      <option>Future</option>
                    </select>
                    <BibleEntityUnderlineInput
                      className="rounded-md border border-[var(--dc-border)] bg-transparent px-2 py-1"
                      placeholder="Location"
                      value={scene.location}
                      entityNames={entityNames}
                      aria-label={`Scene ${index + 1} location`}
                      list="bible-locations"
                      onChange={(location) =>
                        updateScene(projectId, scene.id, { location })
                      }
                    />
                    <BibleEntityUnderlineInput
                      className="rounded-md border border-[var(--dc-border)] bg-transparent px-2 py-1"
                      placeholder="Key beat"
                      value={scene.beat}
                      entityNames={entityNames}
                      aria-label={`Scene ${index + 1} beat`}
                      onChange={(beat) =>
                        updateScene(projectId, scene.id, { beat })
                      }
                    />
                  </div>
                </div>
              ))}
              <datalist id="bible-locations">
                {bible.world.locations.map((l) => (
                  <option key={l.id} value={l.name} />
                ))}
              </datalist>
            </div>
          )}

          {projectId && tab === "generate" && (
            <div className="space-y-4">
              <p className="text-sm leading-relaxed text-[var(--dc-ink-muted)]">
                Uses Story Bible and the scene list. The chapter lands in History
                unless you also create a document below.
              </p>
              <div className="space-y-2 rounded-lg border border-[var(--dc-border)] bg-[var(--dc-surface)] px-3 py-2.5">
                <label className="block text-sm">
                  <span className="mb-1 block font-medium">
                    Outline chapter for Generate Scenes
                  </span>
                  {outlineChapters.length === 0 ? (
                    <p className="text-xs leading-relaxed text-[var(--dc-ink-muted)]">
                      No outline chapters in Story Bible — Generate Scenes will
                      use synopsis and beats. Result still goes to History. Add
                      chapters under Story Bible → Plot for per-chapter scenes.
                    </p>
                  ) : (
                    <>
                      <select
                        className="w-full rounded-lg border border-[var(--dc-border)] bg-transparent px-3 py-2 text-sm"
                        value={effectiveChapterId ?? ""}
                        onChange={(e) =>
                          onSelectChapter(e.target.value || null)
                        }
                        aria-label="Outline chapter for Generate Scenes"
                        disabled={busy}
                      >
                        {outlineChapters.map((ch, i) => (
                          <option key={ch.id} value={ch.id}>
                            {ch.title.trim() || `Chapter ${i + 1}`}
                            {ch.summary?.trim()
                              ? ` — ${ch.summary.trim().slice(0, 48)}${
                                  ch.summary.trim().length > 48 ? "…" : ""
                                }`
                              : ""}
                          </option>
                        ))}
                      </select>
                      <span className="mt-1 block text-xs text-[var(--dc-ink-muted)]">
                        {selectedOutlineChapter
                          ? `Working on: ${selectedOutlineChapter.title.trim() || "Chapter"}. `
                          : ""}
                        {outlineChapters.length === 1
                          ? "Only one outline chapter — using it by default."
                          : "Sticky per project. Scenes are still one shared list — chapter scopes generation defaults and Full Chapter continuity."}
                      </span>
                    </>
                  )}
                </label>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={busy || !canAi}
                  onClick={() => void onGenerateScenes()}
                >
                  Generate Scenes from outline
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={draft.scenes.length === 0}
                  onClick={onQuickFix}
                >
                  Quick Fix empty fields
                </Button>
              </div>
              {/* P2-10 preflight chips */}
              <div
                className="flex flex-wrap gap-1.5"
                aria-label="Draft preflight"
              >
                <span className="inline-flex items-center rounded-full bg-[var(--dc-surface)] px-2.5 py-0.5 text-xs font-medium ring-1 ring-[var(--dc-border)]">
                  Bible {preflight.bibleOn ? "on" : "off"}
                </span>
                <span className="inline-flex items-center rounded-full bg-[var(--dc-surface)] px-2.5 py-0.5 text-xs font-medium ring-1 ring-[var(--dc-border)]">
                  {preflight.sceneCount} scene
                  {preflight.sceneCount === 1 ? "" : "s"}
                </span>
                <span className="inline-flex items-center rounded-full bg-[var(--dc-surface)] px-2.5 py-0.5 text-xs font-medium ring-1 ring-[var(--dc-border)]">
                  ~{preflight.wordEstimate} words
                </span>
                {preflight.continuitySourceCount > 0 && (
                  <span className="inline-flex items-center rounded-full bg-[var(--dc-surface)] px-2.5 py-0.5 text-xs font-medium ring-1 ring-[var(--dc-border)]">
                    {preflight.continuitySourceCount} continuity source
                    {preflight.continuitySourceCount === 1 ? "" : "s"}
                  </span>
                )}
              </div>
              <label className="block text-sm">
                <span className="mb-1 block font-medium">Extra instructions</span>
                <VoiceTextarea
                  fieldId="draft-extra-instructions"
                  className="min-h-[5rem] w-full rounded-lg border border-[var(--dc-border)] bg-transparent px-3 py-2"
                  value={draft.extraInstructions}
                  onValueChange={(v) => setExtra(projectId, v)}
                  placeholder="Tone, chapter goal, must-include moments…"
                />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block font-medium">
                  Prose mode{" "}
                  <span className="font-normal text-[var(--dc-ink-muted)]">
                    {PROSE_MODE_CRAFT_SUFFIX}
                  </span>
                </span>
                <select
                  className="w-full rounded-lg border border-[var(--dc-border)] bg-transparent px-3 py-2"
                  value={draft.proseMode}
                  onChange={(e) =>
                    setProseMode(projectId, e.target.value as ProseModeId)
                  }
                  aria-label="Prose mode craft profile"
                >
                  {PROSE_MODES.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.label}
                    </option>
                  ))}
                </select>
                <span className="mt-1 block text-xs text-[var(--dc-ink-muted)]">
                  {PROSE_MODE_HONESTY_LEAD} {PROSE_MODE_WILL_RUN_PREFIX}{" "}
                  <span className="font-medium text-[var(--dc-ink)]">
                    {draftBackendLabel}
                  </span>
                  .
                </span>
              </label>
              <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-[var(--dc-border)] bg-[var(--dc-surface)] px-3 py-2.5 text-sm">
                <input
                  type="checkbox"
                  className="mt-0.5"
                  checked={alsoCreateDocument}
                  onChange={(e) => setAlsoCreateDocument(e.target.checked)}
                />
                <span>
                  <span className="font-medium">Also create chapter document</span>
                  <span className="mt-0.5 block text-xs text-[var(--dc-ink-muted)]">
                    Off by default — prose lands in History only. Check to also
                    create a new manuscript document with the chapter body.
                  </span>
                </span>
              </label>
              <Button
                type="button"
                className="w-full"
                disabled={busy || !canAi || draft.scenes.length === 0}
                onClick={() => void onGenerate()}
              >
                {busy
                  ? "Generating…"
                  : alsoCreateDocument
                    ? "Generate Full Chapter (+ document)"
                    : "Generate Full Chapter"}
              </Button>
              {error && <p className="text-xs text-[var(--dc-danger-fg)]">{error}</p>}
              {!canAi && !error && (
                <p className="text-xs text-[var(--dc-warn-fg)]">{aiOfflineHint()}</p>
              )}
            </div>
          )}

          {projectId && tab === "settings" && (
            <div className="space-y-3 text-sm text-[var(--dc-ink-muted)]">
              <p>
                Scenes autosave per project. Prose mode and extra instructions
                are used on Generate Full Chapter.
              </p>
              <p>
                Outline chapter choice is sticky per project and scopes scene
                generation + Full Chapter continuity. Scene list is still shared
                until per-chapter lists land.
              </p>
              <p>
                Tip: fill Story Bible locations/characters first, then Quick
                Start from Bible.
              </p>
              <p>
                Generate Full Chapter defaults to History only. Enable “Also
                create chapter document” when you want a new tree document
                (links the sticky outline chapter when its document link is
                empty).
              </p>
            </div>
          )}
        </div>

      {pendingScenes && pendingScenes.length > 0 && (
        <div
          className="fixed inset-0 z-[var(--dc-z-overlay)] flex items-center justify-center bg-[var(--dc-scrim,rgb(0_0_0/0.68))] p-4"
          role="presentation"
          onClick={onCancelSceneApply}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="dc-scene-apply-title"
            aria-describedby="dc-scene-apply-desc"
            className="w-full max-w-md rounded-2xl bg-[var(--dc-panel-solid,#fff)] p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2
              id="dc-scene-apply-title"
              className="dc-serif text-xl text-[var(--dc-ink)]"
            >
              {pendingSceneSource === "bible-seed"
                ? "Apply Bible scenes?"
                : "Apply generated scenes?"}
            </h2>
            <p
              id="dc-scene-apply-desc"
              className="mt-2 text-sm leading-relaxed text-[var(--dc-ink-muted)]"
            >
              You already have {draft.scenes.length} scene
              {draft.scenes.length === 1 ? "" : "s"}.{" "}
              {pendingSceneSource === "bible-seed"
                ? `Quick Start proposes ${pendingScenes.length} scene${
                    pendingScenes.length === 1 ? "" : "s"
                  } from the Story Bible.`
                : `AI proposed ${pendingScenes.length} new scene${
                    pendingScenes.length === 1 ? "" : "s"
                  } (also in History).`}{" "}
              Choose Replace all, Append, or Cancel to keep your list.
            </p>
            <ul className="mt-3 max-h-32 list-inside list-disc overflow-auto text-xs text-[var(--dc-ink-muted)]">
              {pendingScenes.map((s, i) => (
                <li key={`${s.title}-${i}`}>{s.title}</li>
              ))}
            </ul>
            <div className="mt-6 flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={onCancelSceneApply}
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => onConfirmSceneApply("append")}
              >
                Append
              </Button>
              <Button
                type="button"
                onClick={() => onConfirmSceneApply("replace")}
              >
                Replace all
              </Button>
            </div>
          </div>
        </div>
      )}
    </OverlayDialog>
  );
}
