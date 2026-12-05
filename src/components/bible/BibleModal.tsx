import { BackgroundSyncPanel } from "@/components/bible/BackgroundSyncPanel";
import type { OutlineChapter } from "@/domain/bible/types";
import { PlotGrid } from "@/components/bible/PlotGrid";
import { toggleChapterPlotline } from "@/domain/bible/plotGrid";
import { ProgressionsEditor } from "@/components/bible/ProgressionsEditor";
import { HideUntilChapterSelect } from "@/components/bible/ChapterGateEditors";
import { useBibleScanStore } from "@/stores/bibleScanStore";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { OverlayDialog, useOverlayPresence } from "@/components/ui/OverlayDialog";
import { SwapFade, useKeyedDirection } from "@/components/ui/SwapFade";
import { SeriesAssignDialog } from "@/components/series/SeriesAssignDialog";
import { VoiceTextarea } from "@/components/voice/VoiceTextarea";
import { aiOfflineHint, useCanUseAi } from "@/ai/canUseAi";
import {
  softDeleteBeat,
  softDeleteLocation,
  softDeleteScene,
} from "@/domain/bible/bibleTrash";
import {
  isAiFieldHidden,
  newId,
  toggleAiHiddenField,
  type BibleLocation,
  type StoryBibleData,
} from "@/domain/bible/types";
import {
  applyProposedDraftScenes,
  buildQuickStartScenesFromBible,
  generateFullChapter,
  generateOutlineFromCanvas,
  planDraftSceneSeedApply,
} from "@/domain/tools/runStoryTools";
import {
  useBibleStore,
  type BibleTabId,
} from "@/stores/bibleStore";
import { useCanvasStore } from "@/stores/canvasStore";
import {
  requestConfirm,
  softDeleteCopy,
} from "@/stores/confirmStore";
import { useDraftStore } from "@/stores/draftStore";
import { useProjectStore } from "@/stores/projectStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { toast } from "@/stores/toastStore";
import { useWorldMapStore } from "@/stores/worldMapStore";
import { FileText, Map as MapIcon, Plus, Trash2, X } from "lucide-react";
import { CharactersTab } from "@/components/bible/CharactersTab";
import { FactionsTab } from "@/components/bible/FactionsTab";
import { ImagesTab } from "@/components/bible/ImagesTab";
import { SeriesCodexPanel } from "@/components/bible/SeriesCodexPanel";
import { SuggestFieldButton } from "@/components/bible/SuggestFieldButton";
import {
  acceptBibleFieldSuggestion,
  bibleSuggestAcceptLabel,
} from "@/domain/bible/suggestBibleField";
import {
  outlineSummaryOverwriteNeedsConfirm,
  updateOutlineSummaryFromChapter,
} from "@/domain/bible/updateOutlineSummaryFromChapter";
import { useHistoryStore } from "@/stores/historyStore";
import { AiFieldHideToggle } from "@/components/bible/AiFieldHideToggle";
import { ImageRefEditor } from "@/components/images/ImageRefEditor";
import { PickImageDialog } from "@/components/images/PickImageDialog";
import { RepoImageThumb } from "@/components/images/RepoImageThumb";
import { defaultLocationGenPrompt } from "@/domain/bible/characterRoles";
import { useSeriesStore } from "@/stores/seriesStore";
import { useBibleSyncStore } from "@/stores/bibleSyncStore";
import { BibleActionsMenu } from "@/components/bible/BibleActionsMenu";
import { BulkImportDialog } from "@/components/bible/BulkImportDialog";
import { ItemsLoreLists } from "@/components/bible/ItemsLoreLists";
import { StyleProfileSection } from "@/components/bible/StyleProfileSection";
import { FillBibleFromStoryButton } from "@/components/bible/FillBibleFromStoryButton";
import { BibleFillBanner } from "@/components/bible/BibleFillBanner";
import { AliasListInput } from "@/components/bible/AliasListInput";
import { BIBLE_SWITCH_LABEL, bibleSwitchDetail } from "@/domain/bible/bibleOnOffCopy";
import {
  BibleSyncReviewQueue,
  ReviewCountBadge,
  useBibleSyncReviewCount,
} from "@/components/bibleSync/BibleSyncReviewQueue";

const BIBLE_TAB_ORDER = [
  "overview",
  "characters",
  "world",
  "factions",
  "plot",
  "images",
  "series",
] as const;

export function BibleModal() {
  const open = useBibleStore((s) => s.modalOpen);
  const bgSyncOpen = useBibleScanStore((s) => s.panelOpen);
  const setBgSyncOpen = useBibleScanStore((s) => s.setPanelOpen);
  // The Background sync section opens on request (chip / toggle) and closes with the modal.
  useEffect(() => {
    if (!open) setBgSyncOpen(false);
  }, [open, setBgSyncOpen]);
  // While Review is open, Background sync collapses to one row (review list
  // stays in view at 1024x640) until "Show details".
  const [bgSyncDetails, setBgSyncDetails] = useState(false);
  const modalTab = useBibleStore((s) => s.modalTab);
  const closeModal = useBibleStore((s) => s.closeModal);
  const enabled = useBibleStore((s) => s.enabled);
  const setEnabled = useBibleStore((s) => s.setEnabled);
  const data = useBibleStore((s) => s.data);
  const setData = useBibleStore((s) => s.setData);
  const exportJson = useBibleStore((s) => s.exportJson);
  const importJson = useBibleStore((s) => s.importJson);
  const [tab, setTab] = useState<BibleTabId>("overview");
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState<"outline" | "chapter" | null>(null);
  const [seriesDialogOpen, setSeriesDialogOpen] = useState(false);
  const [bulkImportOpen, setBulkImportOpen] = useState(false);
  const seriesDialogOpenRef = useRef(false);
  seriesDialogOpenRef.current = seriesDialogOpen;
  const canAi = useCanUseAi();
  const reviewCount = useBibleSyncReviewCount();
  const reviewOpen = useBibleSyncStore((s) => s.reviewPanelOpen);
  const setReviewOpen = useBibleSyncStore((s) => s.setReviewPanelOpen);
  useEffect(() => {
    if (reviewOpen || !open || !bgSyncOpen) setBgSyncDetails(false);
  }, [reviewOpen, open, bgSyncOpen]);
  const bgSyncCompact = reviewOpen && !bgSyncDetails;
  const projectId = useProjectStore((s) => s.activeProjectId);
  const projectName = useProjectStore((s) =>
    projectId
      ? (s.projects.find((p) => p.id === projectId)?.name ?? "")
      : "",
  );
  const seriesForProject = useSeriesStore((s) =>
    projectId ? s.getSeriesForProject(projectId) : null,
  );
  const setCanvasOpen = useCanvasStore((s) => s.setBoardOpen);
  const addCanvasCard = useCanvasStore((s) => s.addCard);
  const setDraftOpen = useDraftStore((s) => s.setPanelOpen);
  const setDraftTab = useDraftStore((s) => s.setTab);
  const presence = useOverlayPresence(open);
  const bibleDir = useKeyedDirection(tab, BIBLE_TAB_ORDER);
  const closeSeriesDialog = useCallback(() => setSeriesDialogOpen(false), []);
  const requestCloseBible = useCallback(() => {
    if (seriesDialogOpenRef.current) return;
    closeModal();
  }, [closeModal]);

  useEffect(() => {
    if (!open) {
      setSearch("");
      setSeriesDialogOpen(false);
      return;
    }
    setTab(modalTab);
  }, [open, modalTab]);

  if (!presence.mounted) return null;

  const patch = (next: StoryBibleData) => setData(next);

  const filteredCharacters = data.characters.filter((c) =>
    matchesSearch(search, c.name, c.role, c.personality, ...(c.aliases ?? [])),
  );
  const filteredLocations = data.world.locations.filter((l) =>
    matchesSearch(search, l.name, l.notes, ...(l.aliases ?? [])),
  );
  const filteredFactions = data.factions.filter((f) =>
    matchesSearch(search, f.name, f.type, f.description, f.goals, ...(f.aliases ?? [])),
  );

  const onGenerateOutline = async () => {
    if (!projectId) {
      toast("Open a project first", "error");
      return;
    }
    if (!canAi) {
      toast(aiOfflineHint(), "error", {
        action: {
          label: "Settings → AI",
          onClick: () => useSettingsStore.getState().openTo("ai"),
        },
      });
      return;
    }
    setBusy("outline");
    try {
      const braindump = data.overview.braindump.trim();
      if (braindump) {
        addCanvasCard(projectId, "note", {
          title: "Braindump",
          body: braindump.slice(0, 2000),
          x: 40,
          y: 40,
        });
      }
      for (const [i, beat] of data.plot.beats.slice(0, 8).entries()) {
        addCanvasCard(projectId, "beat", {
          title: beat.title || `Beat ${i + 1}`,
          body: "",
          x: 80 + (i % 4) * 200,
          y: 160 + Math.floor(i / 4) * 140,
        });
      }
      for (const [i, ch] of data.characters.slice(0, 6).entries()) {
        addCanvasCard(projectId, "character", {
          title: ch.name || `Character ${i + 1}`,
          body: [ch.role, ch.personality].filter(Boolean).join(" — ").slice(0, 400),
          x: 80 + (i % 3) * 220,
          y: 420 + Math.floor(i / 3) * 140,
        });
      }
      closeModal();
      setCanvasOpen(true);
      const result = await generateOutlineFromCanvas();
      toast(
        result.needsConfirm
          ? `Outline proposed in History (${result.chapters.length} chapter${result.chapters.length === 1 ? "" : "s"}) — Confirm Apply to fill Plot`
          : "Outline in History — could not parse chapters; try again or edit card",
        result.needsConfirm ? "success" : "info",
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : "Outline failed", "error");
    } finally {
      setBusy(null);
    }
  };

  const onFillFirstChapter = async () => {
    if (!projectId) {
      toast("Open a project first", "error");
      return;
    }
    if (!canAi) {
      toast(aiOfflineHint(), "error", {
        action: {
          label: "Settings → AI",
          onClick: () => useSettingsStore.getState().openTo("ai"),
        },
      });
      return;
    }

    const scenes = buildQuickStartScenesFromBible(
      {
        scenes: data.plot.scenes,
        beats: data.plot.beats,
        characters: data.characters,
        locations: data.world.locations,
        braindump: data.overview.braindump,
      },
      { emptyFallback: "opening" },
    );
    const existingCount =
      useDraftStore.getState().getDraft(projectId).scenes.length;
    const plan = planDraftSceneSeedApply(existingCount, scenes, "auto");

    // Non-empty draft: explicit confirm before replace (no silent overwrite).
    if (plan.needsConfirm) {
      const ok = await requestConfirm({
        title: "Replace existing draft scenes?",
        description: `Your Draft list already has ${existingCount} scene${
          existingCount === 1 ? "" : "s"
        }. Fill First Chapter will replace them with ${scenes.length} Bible-derived scene${
          scenes.length === 1 ? "" : "s"
        }, then generate prose into History. Cancel keeps your scenes.`,
        confirmLabel: "Replace and generate",
        mode: "generic",
      });
      if (!ok) return;
    }

    setBusy("chapter");
    try {
      const mode = plan.needsConfirm
        ? "replace"
        : (plan.applyMode ?? "replace");
      applyProposedDraftScenes(projectId, scenes, mode);
      closeModal();
      setDraftTab("generate");
      setDraftOpen(true);
      await generateFullChapter(); // History default (Q2); opt-in doc via Draft checkbox
      toast(
        "First chapter in History — Insert or enable document create in Draft",
        "success",
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : "Draft failed", "error");
    } finally {
      setBusy(null);
    }
  };

  const onExport = () => {
    const blob = new Blob([exportJson()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "dreamcatcher-story-bible.json";
    a.click();
    URL.revokeObjectURL(url);
  };

  const onImport = async (file: File) => {
    try {
      const text = await file.text();
      // A failed save already shows its own error (the import is kept and retried).
      if (await importJson(text)) {
        toast(`Imported Story Bible from “${file.name}”.`, "success");
      }
    } catch (err) {
      toast(
        err instanceof Error && /Story Bible export/.test(err.message)
          ? err.message
          : "Couldn't import that Story Bible file.",
        "error",
      );
    }
  };

  return (
    <>
    <OverlayDialog
      open={open}
      onClose={requestCloseBible}
      onExited={presence.onExited}
      titleId="dc-bible-title"
      zClass="z-[var(--dc-z-overlay)]"
      panelClassName="flex h-[90vh] max-h-[90vh] w-[min(92vw,140rem)] max-w-none flex-col overflow-hidden rounded-2xl bg-[var(--dc-panel-solid,#fff)] text-[var(--dc-ink)] shadow-2xl"
    >
        <div data-dialog-header="" className="flex shrink-0 items-start justify-between gap-4 border-b border-[var(--dc-border)] px-5 py-3">
          <div>
            <h2 id="dc-bible-title" className="dc-serif text-2xl text-[var(--dc-ink)]">Story Bible</h2>
            <p className="mt-0.5 text-sm text-[var(--dc-ink-muted)] [@media(max-height:760px)]:sr-only">
              Characters, world, factions, and plot you keep for this story.
            </p>
          </div>
          <button
            type="button"
            className="rounded-full p-2 text-[var(--dc-ink)] hover:bg-[var(--dc-hover-fill)]"
            aria-label="Close Story Bible"
            onClick={closeModal}
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-[var(--dc-border)] px-5 py-2">
          <div
            className="flex max-w-md items-center gap-2 text-sm font-medium text-[var(--dc-ink)]"
            title={bibleSwitchDetail(enabled)}
          >
            <span className="leading-snug">
              <span id="dc-bible-switch-label">{BIBLE_SWITCH_LABEL}</span>
              {/* On: the detail lives in the tooltip + screen-reader text. Off: show the warning. */}
              <span
                id="dc-bible-switch-detail"
                className={`mt-0.5 block text-xs font-normal text-[var(--dc-ink-muted)] ${
                  enabled ? "sr-only" : ""
                }`}
              >
                {bibleSwitchDetail(enabled)}
              </span>
            </span>
            <Switch
              checked={enabled}
              onChange={(v) => void setEnabled(v)}
              labelledBy="dc-bible-switch-label"
              describedBy="dc-bible-switch-detail"
            />
          </div>
          <input
            aria-label="Search Story Bible"
            className="min-w-[12rem] flex-1 rounded-lg border border-[var(--dc-border)] bg-transparent px-3 py-1.5 text-sm text-[var(--dc-ink)] outline-none placeholder:text-[var(--dc-placeholder)] focus:ring-2 focus:ring-[var(--dc-accent)]"
            placeholder="Search Bible…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {/* Updates: the two sync views, grouped. Each opens its panel below. */}
          <div
            role="group"
            aria-label="Bible updates"
            className="inline-flex items-center overflow-hidden rounded-lg border border-[var(--dc-border)]"
          >
            <button
              type="button"
              className={`inline-flex min-h-8 items-center gap-1.5 whitespace-nowrap px-3 py-1.5 text-sm text-[var(--dc-ink)] hover:bg-[var(--dc-hover-fill)] ${
                bgSyncOpen ? "bg-[var(--dc-surface)] font-medium" : ""
              }`}
              aria-expanded={bgSyncOpen}
              aria-controls="dc-bible-bg-sync"
              title="Background sync: whole-project name check, part by part"
              data-testid="bible-bg-sync-toggle"
              onClick={() => setBgSyncOpen(!bgSyncOpen)}
            >
              Background sync
            </button>
            <span aria-hidden className="h-5 w-px bg-[var(--dc-border)]" />
            <button
              type="button"
              className={`inline-flex min-h-8 items-center gap-1.5 whitespace-nowrap px-3 py-1.5 text-sm text-[var(--dc-ink)] hover:bg-[var(--dc-hover-fill)] ${
                reviewOpen ? "bg-[var(--dc-surface)] font-medium" : ""
              }`}
              aria-expanded={reviewOpen}
              aria-controls="dc-bible-review"
              title="Chapter-update suggestions waiting for your decision"
              onClick={() => setReviewOpen(!reviewOpen)}
            >
              Review
              <ReviewCountBadge count={reviewCount} />
            </button>
          </div>
          <FillBibleFromStoryButton />
          <BibleActionsMenu
            onExport={onExport}
            onPickImport={() => importInputRef.current?.click()}
            onBulkImport={() => setBulkImportOpen(true)}
          />
          <input
            ref={importInputRef}
            type="file"
            accept="application/json,.json"
            className="hidden"
            aria-label="Import Story Bible file"
            tabIndex={-1}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void onImport(file);
              e.target.value = "";
            }}
          />
        </div>

        <BibleFillBanner />

        {/*
          Scrollable middle: review queue, key details, tabs and tab content.
          It absorbs every height squeeze (min-h-0 + overflow-y-auto) so the
          pinned header/toolbar/footer never overflow the max-h panel and
          Done can't be clipped by overflow-hidden (1280x720 / 1024x640).
        */}
        <div
          data-dc-dialog-body=""
          data-dc-cue="below"
          className="flex min-h-0 flex-1 flex-col overflow-y-auto"
        >
          {bgSyncOpen && (
            <section
              id="dc-bible-bg-sync"
              aria-label="Background sync"
              data-compact={bgSyncCompact ? "true" : "false"}
              className={
                bgSyncCompact
                  ? "shrink-0 border-b border-[var(--dc-border)] bg-[var(--dc-surface)] px-5 py-2"
                  : `${reviewOpen ? "max-h-[min(10rem,24vh)]" : "max-h-[min(20rem,48vh)]"} shrink-0 overflow-auto border-b border-[var(--dc-border)] bg-[var(--dc-surface)] px-5 py-3`
              }
            >
              {bgSyncCompact ? (
                <BackgroundSyncPanel compact onExpand={() => setBgSyncDetails(true)} />
              ) : (
                <>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--dc-ink-muted)]">
                    Background sync
                  </h3>
                  <BackgroundSyncPanel />
                </>
              )}
            </section>
          )}
          {reviewOpen && (
            <section
              id="dc-bible-review"
              aria-label="Bible updates to review"
              className="max-h-[min(16rem,38vh)] min-h-[min(6rem,16vh)] overflow-auto border-b border-[var(--dc-border)] bg-[var(--dc-surface)] px-5 py-3"
            >
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--dc-ink-muted)]">
                Needs review{reviewCount > 0 ? ` (${reviewCount})` : ""}
              </h3>
              <BibleSyncReviewQueue />
            </section>
          )}

          {/* Tabs stay in view while the (single) body scrolls. */}
          <div className="sticky top-0 z-10 shrink-0 border-b border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] px-5 pt-2">
            <div className="flex flex-wrap gap-1">
              {(
                [
                  ["overview", "Overview"],
                  ["characters", "Characters"],
                  ["world", "World"],
                  ["factions", "Factions"],
                  ["plot", "Plot"],
                  ["images", "Images"],
                  ["series", "Series"],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`rounded-t-lg px-3 py-2 text-sm ${
                    tab === id
                      ? "bg-[var(--dc-surface)] font-medium text-[var(--dc-ink)]"
                      : "text-[var(--dc-ink-muted)] hover:bg-[var(--dc-hover-fill)]"
                  }`}
                >
                  {label}
                  {id === "series" && seriesForProject
                    ? ` · ${seriesForProject.name}`
                    : ""}
                </button>
              ))}
            </div>
          </div>

          {/* overflow-x only: an overflow-hidden flex child shrinks to the body and
              CLIPS the tab (Overview's Match My Style was unreachable) instead of
              letting the body scroll to it. */}
          <div data-bible-tab-body="" className="min-h-[8rem] flex-1 shrink-0 overflow-x-clip bg-[var(--dc-surface)]">
            <SwapFade viewKey={tab} direction={bibleDir} className="p-5">
            {tab === "overview" && (
              <OverviewTab
                data={data}
                onChange={patch}
                busy={busy}
                canAi={canAi}
                onGenerateOutline={() => void onGenerateOutline()}
                onFillFirstChapter={() => void onFillFirstChapter()}
                keyDetails={data.keyDetails}
                onKeyDetails={(v) => patch({ ...data, keyDetails: v })}
              />
            )}
            {tab === "characters" && (
              <CharactersTab
                characters={filteredCharacters}
                all={data}
                onChange={patch}
              />
            )}
            {tab === "world" && (
              <WorldTab
                data={data}
                locations={filteredLocations}
                onChange={patch}
              />
            )}
            {tab === "factions" && (
              <FactionsTab
                factions={filteredFactions}
                all={data}
                onChange={patch}
              />
            )}
            {tab === "plot" && <PlotTab data={data} onChange={patch} />}
            {tab === "images" && <ImagesTab />}
            {tab === "series" &&
              (seriesForProject ? (
                <SeriesCodexPanel
                  series={seriesForProject}
                  projectId={projectId}
                  onChangeSeries={() => setSeriesDialogOpen(true)}
                />
              ) : (
                <SeriesNotLinkedHint
                  projectId={projectId}
                  onCreateJoin={() => setSeriesDialogOpen(true)}
                />
              ))}
            </SwapFade>
          </div>
        </div>

        <div data-dialog-footer="" className="flex shrink-0 justify-end gap-2 border-t border-[var(--dc-border)] px-5 py-3">
          <Button type="button" onClick={closeModal} title="Edits save as you type">
            Done
          </Button>
        </div>
    </OverlayDialog>
    <SeriesAssignDialog
      open={seriesDialogOpen}
      onClose={closeSeriesDialog}
      projectId={projectId}
      projectName={projectName}
    />
    <BulkImportDialog open={bulkImportOpen} onClose={() => setBulkImportOpen(false)} />
    </>
  );
}

function SeriesNotLinkedHint({
  projectId,
  onCreateJoin,
}: {
  projectId: string | null;
  onCreateJoin: () => void;
}) {
  return (
    <div className="rounded-xl border border-dashed border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] p-6 text-sm">
      <h3 className="dc-serif text-lg">Not in a series yet</h3>
      <p className="mt-2 text-[var(--dc-ink-muted)]">
        Create or join a series here to share Characters, World rules, timeline,
        and prior-book synopses on the series Codex. You can also set Series from
        a project card in your library.
      </p>
      <Button
        type="button"
        className="mt-4"
        disabled={!projectId}
        aria-haspopup="dialog"
        onClick={onCreateJoin}
      >
        Create / join series
      </Button>
    </div>
  );
}

function Switch({
  checked,
  onChange,
  labelledBy,
  describedBy,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  labelledBy?: string;
  describedBy?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      onClick={() => onChange(!checked)}
      className={`dc-switch ${
        checked ? "bg-[var(--dc-accent)]" : "bg-[var(--dc-border)]"
      }`}
    >
      <span />
    </button>
  );
}

function OverviewTab({
  data,
  onChange,
  busy,
  canAi,
  onGenerateOutline,
  onFillFirstChapter,
  keyDetails,
  onKeyDetails,
}: {
  data: StoryBibleData;
  onChange: (data: StoryBibleData) => void;
  busy: "outline" | "chapter" | null;
  canAi: boolean;
  onGenerateOutline: () => void;
  onFillFirstChapter: () => void;
  keyDetails: string;
  onKeyDetails: (v: string) => void;
}) {
  const actionsLocked = busy != null || !canAi;
  return (
    <div className="space-y-4 rounded-xl bg-[var(--dc-panel-solid,#fff)] p-4 shadow-sm">
      {/* Used to be pinned above the tabs on every screen; here it no longer costs every tab ~130px of height. */}
      <Field label="Key Details">
        <VoiceTextarea
          fieldId="bible-key-details"
          className="min-h-[4rem] w-full rounded-lg border border-[var(--dc-border)] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[var(--dc-accent)]"
          placeholder="Injected into every prompt…"
          value={keyDetails}
          onValueChange={onKeyDetails}
        />
      </Field>
      <Field label="Braindump / Premise">
        <VoiceTextarea
          fieldId="bible-braindump"
          className="min-h-[8rem] w-full rounded-lg border border-[var(--dc-border)] px-3 py-2 text-sm"
          value={data.overview.braindump}
          onValueChange={(v) =>
            onChange({
              ...data,
              overview: { ...data.overview, braindump: v },
            })
          }
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Genre">
          <input
            className="w-full rounded-lg border border-[var(--dc-border)] px-3 py-2 text-sm"
            value={data.overview.genre}
            onChange={(e) =>
              onChange({
                ...data,
                overview: { ...data.overview, genre: e.target.value },
              })
            }
          />
        </Field>
        <Field label="Subgenre">
          <input
            className="w-full rounded-lg border border-[var(--dc-border)] px-3 py-2 text-sm"
            value={data.overview.subgenre}
            onChange={(e) =>
              onChange({
                ...data,
                overview: { ...data.overview, subgenre: e.target.value },
              })
            }
          />
        </Field>
      </div>
      <Field
        label="Style / Voice"
        hint={
          <SuggestFieldButton
            target={{ kind: "styleSample" }}
            emptyOnly
            isEmpty={!data.overview.styleSample.trim()}
            label="Match My Style"
          />
        }
      >
        <VoiceTextarea
          fieldId="bible-style-sample"
          className="min-h-[6rem] w-full rounded-lg border border-[var(--dc-border)] px-3 py-2 text-sm"
          aria-label="Style prompt"
          placeholder="Paste a Style prompt here — or Match My Style from your chapter prose"
          value={data.overview.styleSample}
          onValueChange={(v) =>
            onChange({
              ...data,
              overview: { ...data.overview, styleSample: v },
            })
          }
        />
      </Field>
      <StyleProfileSection data={data} onChange={onChange} />
      <details className="group rounded-lg border border-dashed border-[var(--dc-border)]/70 bg-transparent open:bg-[var(--dc-surface)]/40">
        <summary className="cursor-pointer list-none px-2 py-1.5 text-xs text-[var(--dc-ink-muted)] marker:content-none [&::-webkit-details-marker]:hidden hover:text-[var(--dc-ink)]">
          <span className="inline-flex items-center gap-1.5">
            <span className="text-[var(--dc-ink-muted)] group-open:rotate-90 transition-transform">▸</span>
            Story tools
            <span className="font-normal text-[var(--dc-ink-muted)]">— outline / fill chapter (History)</span>
          </span>
        </summary>
        <div className="space-y-2 border-t border-[var(--dc-border)]/60 px-2 pb-2 pt-2">
          <p className="text-xs leading-relaxed text-[var(--dc-ink-muted)]">
            Optional. Outline and Fill propose into History — Confirm Apply / insert
            yourself. Neither writes the manuscript.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs text-[var(--dc-ink-muted)]"
              disabled={actionsLocked}
              title={!canAi ? aiOfflineHint() : "Propose outline chapters into History"}
              onClick={onGenerateOutline}
            >
              {busy === "outline" ? "Generating…" : "Outline from braindump"}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs text-[var(--dc-ink-muted)]"
              disabled={actionsLocked}
              title={!canAi ? aiOfflineHint() : "Seed Draft scenes, then propose prose in History"}
              onClick={onFillFirstChapter}
            >
              {busy === "chapter" ? "Drafting…" : "Fill first chapter"}
            </Button>
          </div>
        </div>
      </details>
    </div>
  );
}


function WorldTab({
  data,
  locations,
  onChange,
}: {
  data: StoryBibleData;
  locations: BibleLocation[];
  onChange: (data: StoryBibleData) => void;
}) {
  const [pickFor, setPickFor] = useState<string | null>(null);
  const setWorldMapOpen = useWorldMapStore((s) => s.setPanelOpen);

  const addLocation = () => {
    onChange({
      ...data,
      world: {
        ...data.world,
        locations: [
          ...data.world.locations,
          { id: newId("loc"), name: "New Location", notes: "" },
        ],
      },
    });
  };

  const patchLocation = (
    id: string,
    patch: Partial<BibleLocation>,
  ) => {
    onChange({
      ...data,
      world: {
        ...data.world,
        locations: data.world.locations.map((l) => {
          if (l.id !== id) return l;
          const next = { ...l, ...patch };
          if ("referenceImageId" in patch && patch.referenceImageId == null) {
            delete next.referenceImageId;
          }
          if ("aliases" in patch && !patch.aliases?.length) {
            delete next.aliases;
          }
          return next;
        }),
      },
    });
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-[var(--dc-panel-solid,#fff)] p-4 shadow-sm">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-medium">Settings / Locations</h3>
          <div className="flex flex-wrap gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="gap-1"
              onClick={() => setWorldMapOpen(true)}
            >
              <MapIcon className="size-3.5" />
              Open on Map
            </Button>
            <Button type="button" size="sm" onClick={addLocation} className="gap-1">
              <Plus className="size-3.5" />
              Add
            </Button>
          </div>
        </div>
        <div className="space-y-3">
          {locations.map((loc) => (
            <details
              key={loc.id}
              className="rounded-lg border border-[var(--dc-border)] p-3"
            >
              <summary className="flex cursor-pointer list-none items-center gap-2 [&::-webkit-details-marker]:hidden">
                {loc.referenceImageId ? (
                  <RepoImageThumb
                    imageId={loc.referenceImageId}
                    alt=""
                    className="pointer-events-none"
                    imgClassName="size-7 rounded object-cover"
                    enableLightbox={false}
                  />
                ) : null}
                <span className="min-w-0 flex-1 truncate text-sm font-medium">
                  {loc.name || "Unnamed location"}
                </span>
                <button
                  type="button"
                  aria-label="Move location to Recycling Bin"
                  className="dc-icon-btn-sm"
                  onClick={(e) => {
                    e.preventDefault();
                    void (async () => {
                      const name = loc.name.trim() || "Unnamed location";
                      const ok = await requestConfirm(softDeleteCopy(name));
                      if (!ok) return;
                      onChange(softDeleteLocation(data, loc.id));
                      toast(`Moved “${name}” to Recycling Bin`, "success");
                    })();
                  }}
                >
                  <Trash2 className="size-4 text-[var(--dc-danger-fg)]" />
                </button>
              </summary>
              <div className="mt-3 space-y-3">
                <input
                  className="w-full rounded-lg border border-[var(--dc-border)] px-3 py-2 text-sm"
                  aria-label="Location name"
                  value={loc.name}
                  onChange={(e) =>
                    patchLocation(loc.id, { name: e.target.value })
                  }
                />
                <AliasListInput
                  className="w-full rounded-lg border border-[var(--dc-border)] px-3 py-2 text-sm"
                  aria-label={`Aliases for ${loc.name || "location"}`}
                  placeholder="Aliases (comma-separated, e.g. the Docks)"
                  value={loc.aliases ?? []}
                  onChange={(aliases) =>
                    patchLocation(loc.id, aliases.length ? { aliases } : { aliases: undefined })
                  }
                />
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1 text-xs font-medium text-[var(--dc-ink-muted)]">
                    <span>Notes</span>
                    <AiFieldHideToggle
                      fieldLabel="notes"
                      hidden={isAiFieldHidden(loc.aiHiddenFields, "notes")}
                      onToggle={() =>
                        patchLocation(loc.id, {
                          aiHiddenFields: toggleAiHiddenField(
                            loc.aiHiddenFields,
                            "notes",
                          ),
                        })
                      }
                    />
                  </div>
                  <SuggestFieldButton
                    target={{ kind: "locationNotes", locationId: loc.id }}
                    isEmpty={!loc.notes.trim()}
                    label={loc.notes.trim() ? "Suggest more" : "Suggest"}
                  />
                </div>
                <VoiceTextarea
                  fieldId={`bible-location-notes-${loc.id}`}
                  aria-label="Location notes"
                  className="min-h-[3rem] w-full rounded-lg border border-[var(--dc-border)] px-3 py-2 text-sm"
                  placeholder="Notes"
                  value={loc.notes}
                  onValueChange={(v) =>
                    patchLocation(loc.id, { notes: v })
                  }
                />
                <ProgressionsEditor
                  value={loc.progressions}
                  entryLabel={loc.name || "Location"}
                  onChange={(progressions) => patchLocation(loc.id, { progressions })}
                />
                <HideUntilChapterSelect
                  value={loc.hiddenUntilDocumentId}
                  entryLabel={loc.name || "Location"}
                  onChange={(hiddenUntilDocumentId) => patchLocation(loc.id, { hiddenUntilDocumentId })}
                />
                <div className="rounded-lg border border-[var(--dc-border)] bg-[var(--dc-surface)] p-3">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--dc-ink-muted)]">
                    Reference image
                  </p>
                  <ImageRefEditor
                    imageId={loc.referenceImageId}
                    title={`${loc.name || "Location"} reference`}
                    source="location"
                    defaultPrompt={defaultLocationGenPrompt(loc)}
                    refineExtras={{ name: loc.name }}
                    onAssign={(imageId) =>
                      patchLocation(loc.id, { referenceImageId: imageId })
                    }
                    onPickFromRepo={() => setPickFor(loc.id)}
                  />
                </div>
              </div>
            </details>
          ))}
        </div>
      </div>
      <ItemsLoreLists data={data} onChange={onChange} />
      <div className="rounded-xl bg-[var(--dc-panel-solid,#fff)] p-4 shadow-sm">
        <Field label="Magic / Rules / Technology">
          <VoiceTextarea
            fieldId="bible-magic-rules"
            className="min-h-[5rem] w-full rounded-lg border border-[var(--dc-border)] px-3 py-2 text-sm"
            value={data.world.magicRules}
            onValueChange={(v) =>
              onChange({
                ...data,
                world: { ...data.world, magicRules: v },
              })
            }
          />
        </Field>
        <Field
          label="Timeline / History"
          hint={
            <SuggestFieldButton
              target={{ kind: "timeline" }}
              isEmpty={!data.world.timeline.trim()}
              label={data.world.timeline.trim() ? "Suggest more" : "Suggest"}
            />
          }
        >
          <VoiceTextarea
            fieldId="bible-timeline"
            className="mt-3 min-h-[5rem] w-full rounded-lg border border-[var(--dc-border)] px-3 py-2 text-sm"
            value={data.world.timeline}
            onValueChange={(v) =>
              onChange({
                ...data,
                world: { ...data.world, timeline: v },
              })
            }
          />
        </Field>
      </div>

      <PickImageDialog
        open={pickFor != null}
        onClose={() => setPickFor(null)}
        onPick={(imageId) => {
          if (pickFor) patchLocation(pickFor, { referenceImageId: imageId });
        }}
        title="Pick location reference"
      />
    </div>
  );
}


function UpdateOutlineSummaryButton({
  outlineChapterId,
  existingSummary,
}: {
  outlineChapterId: string;
  existingSummary: string;
}) {
  const canAi = useCanUseAi();
  const busy = useHistoryStore((s) => s.activeAbort != null);
  const [pending, setPending] = useState(false);

  return (
    <button
      type="button"
      className="inline-flex items-center gap-1 rounded-full border border-[var(--dc-border)] px-2 py-0.5 text-xs text-[var(--dc-muted)] hover:bg-[var(--dc-panel-solid,#fff)] disabled:opacity-40"
      disabled={!canAi || busy || pending}
      title={
        !canAi
          ? aiOfflineHint()
          : "Summarize linked chapter into this outline summary (review in History)"
      }
      onClick={() => {
        setPending(true);
        void updateOutlineSummaryFromChapter(outlineChapterId)
          .then((text) => {
            const target = {
              kind: "outlineChapterSummary" as const,
              outlineChapterId,
            };
            toast("Outline summary ready in History", "success", {
              ttlMs: 8000,
              action: {
                label: bibleSuggestAcceptLabel(target),
                onClick: () => {
                  void (async () => {
                    if (outlineSummaryOverwriteNeedsConfirm(existingSummary)) {
                      const ok = await requestConfirm({
                        title: "Replace outline summary?",
                        description:
                          "This outline row already has a summary. Replace it with the History suggestion? Manuscript is not changed.",
                        confirmLabel: "Replace summary",
                        mode: "generic",
                      });
                      if (!ok) return;
                    }
                    const applied = acceptBibleFieldSuggestion(target, text);
                    if (applied) {
                      toast("Outline summary updated", "success");
                    } else {
                      toast("Could not apply outline summary", "info");
                    }
                  })();
                },
              },
            });
          })
          .catch((err) =>
            toast(
              err instanceof Error ? err.message : "Outline summary failed",
              "error",
            ),
          )
          .finally(() => setPending(false));
      }}
    >
      <FileText className="size-3" />
      {pending ? "…" : "Update summary from chapter"}
    </button>
  );
}

function PlotTab({
  data,
  onChange,
}: {
  data: StoryBibleData;
  onChange: (data: StoryBibleData) => void;
}) {
  const documents = useProjectStore((s) => s.documents);
  const chapters = data.plot.outlineChapters ?? [];
  const [view, setView] = useState<"list" | "grid">("list");
  const plotlines = data.plot.plotlines ?? [];
  const patchChapter = (id: string, patch: Partial<OutlineChapter>) =>
    onChange({
      ...data,
      plot: { ...data.plot, outlineChapters: chapters.map((c) => (c.id === id ? { ...c, ...patch } : c)) },
    });

  return (
    <div className="space-y-4 rounded-xl bg-[var(--dc-panel-solid,#fff)] p-4 shadow-sm">
      <Field label="Synopsis">
        <VoiceTextarea
          fieldId="bible-synopsis"
          className="min-h-[6rem] w-full rounded-lg border border-[var(--dc-border)] px-3 py-2 text-sm"
          value={data.plot.synopsis}
          onValueChange={(v) =>
            onChange({
              ...data,
              plot: { ...data.plot, synopsis: v },
            })
          }
        />
      </Field>

      <div className="flex items-center justify-between">
        <h3 className="font-medium">Outline chapters</h3>
        <div role="group" aria-label="Outline view" className="ml-auto mr-2 flex overflow-hidden rounded-full border border-[var(--dc-border)] text-xs">
          {(["list", "grid"] as const).map((v) => (
            <button key={v} type="button" aria-pressed={view === v} className={`px-2.5 py-1 ${view === v ? "bg-[var(--dc-accent)] text-[var(--dc-on-accent)]" : ""}`} onClick={() => setView(v)}>
              {v === "list" ? "List" : "Grid"}
            </button>
          ))}
        </div>
        <Button
          type="button"
          size="sm"
          onClick={() =>
            onChange({
              ...data,
              plot: {
                ...data.plot,
                outlineChapters: [
                  ...chapters,
                  {
                    id: newId("och"),
                    title: `Chapter ${chapters.length + 1}`,
                    summary: "",
                    pov: "",
                    tense: "Past",
                  },
                ],
              },
            })
          }
        >
          Add chapter
        </Button>
      </div>
      <p className="text-xs text-[var(--dc-ink-muted)]">
        Ordered chapter summaries (optional link to a manuscript document). Linked
        prior chapters feed Write / Draft Chapter Continuity (~20k words, up to 25
        docs). AI outline proposals land in History — Confirm Apply to fill these
        rows (never silent). Draft Generate Scenes uses the chapter picker below /
        first chapter or synopsis.
      </p>
      {view === "grid" ? <PlotGrid data={data} onChange={onChange} /> : (
      <ul className="space-y-3">
        {chapters.map((ch, index) => (
          <li
            key={ch.id}
            className="space-y-2 rounded-lg border border-[var(--dc-border)] p-3"
          >
            <div className="flex gap-2">
              <span className="pt-2 text-xs text-[var(--dc-ink-muted)]">
                {index + 1}.
              </span>
              <input
                className="flex-1 rounded-lg border border-[var(--dc-border)] px-3 py-2 text-sm"
                value={ch.title}
                aria-label="Chapter title"
                placeholder="Chapter title"
                onChange={(e) =>
                  onChange({
                    ...data,
                    plot: {
                      ...data.plot,
                      outlineChapters: chapters.map((c) =>
                        c.id === ch.id ? { ...c, title: e.target.value } : c,
                      ),
                    },
                  })
                }
              />
              <button
                type="button"
                className="text-xs text-[var(--dc-danger-fg)]"
                onClick={() =>
                  onChange({
                    ...data,
                    plot: {
                      ...data.plot,
                      outlineChapters: chapters.filter((c) => c.id !== ch.id),
                    },
                  })
                }
              >
                Remove
              </button>
            </div>
            <VoiceTextarea
              fieldId={`bible-outline-summary-${ch.id}`}
              className="min-h-[3rem] w-full rounded-lg border border-[var(--dc-border)] px-3 py-2 text-sm"
              aria-label="Chapter summary or beats"
              placeholder="Chapter summary / beats"
              value={ch.summary}
              onValueChange={(v) =>
                onChange({
                  ...data,
                  plot: {
                    ...data.plot,
                    outlineChapters: chapters.map((c) =>
                      c.id === ch.id ? { ...c, summary: v } : c,
                    ),
                  },
                })
              }
            />
            <div className="grid gap-2 sm:grid-cols-3">
              <input
                className="rounded-lg border border-[var(--dc-border)] px-2 py-1.5 text-sm"
                aria-label="Chapter POV"
                placeholder="POV"
                value={ch.pov}
                onChange={(e) =>
                  onChange({
                    ...data,
                    plot: {
                      ...data.plot,
                      outlineChapters: chapters.map((c) =>
                        c.id === ch.id ? { ...c, pov: e.target.value } : c,
                      ),
                    },
                  })
                }
              />
              <select
                className="rounded-lg border border-[var(--dc-border)] px-2 py-1.5 text-sm"
                value={ch.tense || "Past"}
                onChange={(e) =>
                  onChange({
                    ...data,
                    plot: {
                      ...data.plot,
                      outlineChapters: chapters.map((c) =>
                        c.id === ch.id ? { ...c, tense: e.target.value } : c,
                      ),
                    },
                  })
                }
              >
                <option>Past</option>
                <option>Present</option>
                <option>Future</option>
              </select>
              <select
                className="rounded-lg border border-[var(--dc-border)] px-2 py-1.5 text-sm"
                value={ch.documentId ?? ""}
                onChange={(e) =>
                  onChange({
                    ...data,
                    plot: {
                      ...data.plot,
                      outlineChapters: chapters.map((c) =>
                        c.id === ch.id
                          ? {
                              ...c,
                              documentId: e.target.value || undefined,
                            }
                          : c,
                      ),
                    },
                  })
                }
              >
                <option value="">No linked document</option>
                {documents
                  .filter((d) => d.kind === "document" && !d.deletedAt)
                  .map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.title || "Untitled"}
                    </option>
                  ))}
              </select>
            </div>
            {ch.documentId ? (
              <UpdateOutlineSummaryButton
                outlineChapterId={ch.id}
                existingSummary={ch.summary}
              />
            ) : null}
            <details className="text-sm" data-testid="chapter-details">
              <summary className="cursor-pointer text-xs text-[var(--dc-ink-muted)]">Details</summary>
              <div className="mt-2 grid gap-2 sm:grid-cols-3">
                <input aria-label="Chapter goal" placeholder="Goal" className="rounded-lg border border-[var(--dc-border)] px-2 py-1.5 text-sm" value={ch.goal ?? ""} onChange={(e) => patchChapter(ch.id, { goal: e.target.value || undefined })} />
                <input aria-label="Chapter conflict" placeholder="Conflict" className="rounded-lg border border-[var(--dc-border)] px-2 py-1.5 text-sm" value={ch.conflict ?? ""} onChange={(e) => patchChapter(ch.id, { conflict: e.target.value || undefined })} />
                <input aria-label="Chapter location" placeholder="Location" className="rounded-lg border border-[var(--dc-border)] px-2 py-1.5 text-sm" value={ch.location ?? ""} onChange={(e) => patchChapter(ch.id, { location: e.target.value || undefined })} />
              </div>
              {plotlines.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {plotlines.map((p) => {
                    const on = Boolean(ch.plotlines?.includes(p.id));
                    return (
                      <button key={p.id} type="button" aria-pressed={on} className="rounded-full border px-2 py-0.5 text-xs" style={on ? { background: p.color, borderColor: p.color, color: "#fff" } : undefined} onClick={() => onChange(toggleChapterPlotline(data, ch.id, p.id))}>
                        {p.name}
                      </button>
                    );
                  })}
                </div>
              )}
            </details>
          </li>
        ))}
      </ul>
      )}

      <div className="flex items-center justify-between">
        <h3 className="font-medium">Outline / Beats</h3>
        <Button
          type="button"
          size="sm"
          onClick={() =>
            onChange({
              ...data,
              plot: {
                ...data.plot,
                beats: [
                  ...data.plot.beats,
                  {
                    id: newId("beat"),
                    title: `Beat ${data.plot.beats.length + 1}`,
                    summary: "",
                  },
                ],
              },
            })
          }
        >
          Add beat
        </Button>
      </div>
      <ul className="space-y-2">
        {data.plot.beats.map((beat, index) => (
          <li key={beat.id} className="flex gap-2">
            <span className="pt-2 text-xs text-[var(--dc-ink-muted)]">{index + 1}.</span>
            <input
              className="flex-1 rounded-lg border border-[var(--dc-border)] px-3 py-2 text-sm"
              value={beat.title}
              onChange={(e) =>
                onChange({
                  ...data,
                  plot: {
                    ...data.plot,
                    beats: data.plot.beats.map((b) =>
                      b.id === beat.id ? { ...b, title: e.target.value } : b,
                    ),
                  },
                })
              }
            />
            <button
              type="button"
              aria-label="Move beat to Recycling Bin"
              onClick={() => {
                void (async () => {
                  const name = beat.title.trim() || "Untitled beat";
                  const ok = await requestConfirm(softDeleteCopy(name));
                  if (!ok) return;
                  onChange(softDeleteBeat(data, beat.id));
                  toast(`Moved “${name}” to Recycling Bin`, "success");
                })();
              }}
            >
              <Trash2 className="size-4 text-[var(--dc-danger-fg)]" />
            </button>
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-between pt-2">
        <h3 className="font-medium">Scenes</h3>
        <Button
          type="button"
          size="sm"
          onClick={() =>
            onChange({
              ...data,
              plot: {
                ...data.plot,
                scenes: [
                  ...data.plot.scenes,
                  {
                    id: newId("scene"),
                    title: "New Scene",
                    pov: "",
                    tense: "Past",
                    location: "",
                    beat: "",
                  },
                ],
              },
            })
          }
        >
          Add scene
        </Button>
      </div>
      <div className="space-y-3">
        {data.plot.scenes.map((scene) => (
          <div key={scene.id} className="grid gap-2 rounded-lg border border-[var(--dc-border)] p-3 sm:grid-cols-2">
            <input
              className="rounded-lg border border-[var(--dc-border)] px-3 py-2 text-sm sm:col-span-2"
              value={scene.title}
              onChange={(e) =>
                onChange({
                  ...data,
                  plot: {
                    ...data.plot,
                    scenes: data.plot.scenes.map((s) =>
                      s.id === scene.id ? { ...s, title: e.target.value } : s,
                    ),
                  },
                })
              }
            />
            <input
              className="rounded-lg border border-[var(--dc-border)] px-3 py-2 text-sm"
              aria-label="Scene POV"
              placeholder="POV"
              value={scene.pov}
              onChange={(e) =>
                onChange({
                  ...data,
                  plot: {
                    ...data.plot,
                    scenes: data.plot.scenes.map((s) =>
                      s.id === scene.id ? { ...s, pov: e.target.value } : s,
                    ),
                  },
                })
              }
            />
            <input
              className="rounded-lg border border-[var(--dc-border)] px-3 py-2 text-sm"
              placeholder="Location"
              value={scene.location}
              onChange={(e) =>
                onChange({
                  ...data,
                  plot: {
                    ...data.plot,
                    scenes: data.plot.scenes.map((s) =>
                      s.id === scene.id ? { ...s, location: e.target.value } : s,
                    ),
                  },
                })
              }
            />
            <button
              type="button"
              className="text-left text-sm text-[var(--dc-danger-fg)]"
              onClick={() => {
                void (async () => {
                  const name = scene.title.trim() || "Untitled scene";
                  const ok = await requestConfirm(softDeleteCopy(name));
                  if (!ok) return;
                  onChange(softDeleteScene(data, scene.id));
                  toast(`Moved “${name}” to Recycling Bin`, "success");
                })();
              }}
            >
              Move scene to Bin
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 flex items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wide text-[var(--dc-ink-muted)]">
        <span>{label}</span>
        {hint ? <span className="font-normal normal-case">{hint}</span> : null}
      </span>
      {children}
    </label>
  );
}

function matchesSearch(query: string, ...fields: string[]) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return fields.some((f) => f.toLowerCase().includes(q));
}
