import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import logo from "@/assets/logo.svg";
import { NewProjectHost } from "@/components/homepage/NewProjectDialog";
import { SeriesAssignDialog } from "@/components/series/SeriesAssignDialog";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/EmptyState";
import { useAiConnectionChrome } from "@/ai/canUseAi";
import { AiStatusPill } from "@/components/shell/AiStatusPill";
import { projectsApi } from "@/domain/projects/api";
import type { Project } from "@/domain/projects/types";
import { projectExcerpt } from "@/lib/projectExcerpt";
import { IMPORT_FILE_ACCEPT } from "@/domain/import/accept";
import { useAutoOpenTutorial } from "@/components/onboarding/useAutoOpenTutorial";
import { manuscriptNeedsCleanup } from "@/domain/cleanup/detectCleanupSignals";
import { useFirstTimeCleanupStore } from "@/stores/firstTimeCleanupStore";
import {
  requestConfirm,
  softDeleteCopy,
} from "@/stores/confirmStore";
import { useAnalyzeStore } from "@/stores/analyzeStore";
import { useStoryToolsStore } from "@/stores/storyToolsStore";
import { useProjectStore } from "@/stores/projectStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useShellStore } from "@/stores/shellStore";
import { openEditorWithHistory } from "@/lib/navigationHistory";
import { useSeriesStore } from "@/stores/seriesStore";
import { importProgressFraction } from "@/domain/import/importProgress";
import { toast } from "@/stores/toastStore";
import { staggerDelayMs } from "@/lib/motion";

const HomeBackdrop = lazy(() =>
  import("@/components/homepage/HomeBackdrop").then((m) => ({ default: m.HomeBackdrop })),
);
import {
  CircleHelp,
  FilePlus2,
  Keyboard,
  Library,
  Search,
  Settings,
  Trash2,
  Upload,
} from "lucide-react";

type ProjectRow = { id: string; name: string };

/**
 * After a manuscript import: save the numbered working copy and reassure the
 * writer their original was not touched (tester round, item 17).
 */
async function saveImportWorkingCopy(sourceName: string, sourcePath?: string): Promise<void> {
  const wc = await import("@/domain/import/workingCopy");
  const { activeProjectId, documents, activeProject } = useProjectStore.getState();
  const project = activeProject();
  if (!activeProjectId || !project) return;
  const changeLocation = {
    label: "Change location",
    onClick: () =>
      void wc.chooseWorkingCopyFolder().then((dir) => {
        if (!dir) return;
        wc.useWorkingCopySettings.getState().setFolder(dir);
        toast(`Future working copies go to ${dir}`, "success");
      }),
  };
  try {
    const path = await wc.saveWorkingCopy({
      sourcePath,
      sourceName,
      markdown: wc.workingCopyMarkdown(project.name, documents, activeProjectId),
    });
    toast(
      path
        ? `Your original file was not changed. A separate working copy was saved: ${path}`
        : "Your original file was not changed — DreamCatcher works on its own copy.",
      "info",
      { ttlMs: 14000, action: path ? changeLocation : undefined },
    );
  } catch (err) {
    toast(
      `Your original file was not changed. The working copy could not be saved (${err instanceof Error ? err.message : String(err)}).`,
      "info",
      { ttlMs: 14000, action: changeLocation },
    );
  }
}

export function Homepage() {
  const projects = useProjectStore((s) => s.projects);
  const hydrated = useProjectStore((s) => s.hydrated);
  const openProject = useProjectStore((s) => s.openProject);
  const deleteProject = useProjectStore((s) => s.deleteProject);
  const projectCardMeta = useProjectStore((s) => s.projectCardMeta);
  const openTo = useSettingsStore((s) => s.openTo);
  const homeAmbient = useSettingsStore((s) => s.homeAmbient);
  const setHelpOpen = useShellStore((s) => s.setHelpOpen);
  const setNewProjectOpen = useShellStore((s) => s.setNewProjectOpen);
  const setStoryToolsOpen = useStoryToolsStore((s) => s.setPanelOpen);
  const seriesById = useSeriesStore((s) => s.seriesById);
  const projectToSeriesId = useSeriesStore((s) => s.projectToSeriesId);
  const { refresh: refreshAiStatus } = useAiConnectionChrome();
  const fileRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [importing, setImporting] = useState(false);
  const [seriesTarget, setSeriesTarget] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const excerpts = useProjectExcerpts(projects);
  const closeSeries = useCallback(() => setSeriesTarget(null), []);

  useAutoOpenTutorial();

  useEffect(() => {
    // Local/hybrid need an Ollama probe; cloud/hybrid also kick cloud-key check
    // via useAiConnectionChrome. Calling refresh covers the active mode.
    refreshAiStatus();
  }, [refreshAiStatus]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter((p) => {
      if (p.name.toLowerCase().includes(q)) return true;
      const sid = projectToSeriesId[p.id];
      const seriesName = sid ? seriesById[sid]?.name : "";
      return Boolean(seriesName?.toLowerCase().includes(q));
    });
  }, [projects, query, projectToSeriesId, seriesById]);

  /** Series groups (reading order) then ungrouped standalone projects. */
  const groups = useMemo(() => {
    const used = new Set<string>();
    const seriesGroups: {
      kind: "series";
      seriesId: string;
      name: string;
      projects: ProjectRow[];
    }[] = [];

    const seriesList = Object.values(seriesById).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    for (const s of seriesList) {
      const members = s.memberProjectIds
        .map((id) => filtered.find((p) => p.id === id))
        .filter((p): p is (typeof filtered)[number] => Boolean(p));
      // Also include members that are in filtered but maybe not ordered
      for (const p of filtered) {
        if (projectToSeriesId[p.id] === s.id && !members.some((m) => m.id === p.id)) {
          members.push(p);
        }
      }
      if (members.length === 0) continue;
      for (const m of members) used.add(m.id);
      seriesGroups.push({
        kind: "series",
        seriesId: s.id,
        name: s.name,
        projects: members.map((p) => ({ id: p.id, name: p.name })),
      });
    }

    const standalone = filtered
      .filter((p) => !used.has(p.id))
      .map((p) => ({ id: p.id, name: p.name }));

    return { seriesGroups, standalone };
  }, [filtered, seriesById, projectToSeriesId]);

  const onOpen = async (id: string) => {
    try {
      await openProject(id);
    } catch (err) {
      const name = projects.find((p) => p.id === id)?.name ?? "project";
      toast(
        `Couldn't open “${name}”: ${err instanceof Error ? err.message : String(err)}`,
        "error",
      );
      return;
    }
    openEditorWithHistory(id);
  };

  const onImportClick = async () => {
    const { pickManuscriptWithPath } = await import("@/domain/import/workingCopy");
    try {
      const picked = await pickManuscriptWithPath();
      if (picked === "fallback") fileRef.current?.click();
      else if (picked) void onImport(picked.file, picked.path);
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "error");
    }
  };

  const onImport = async (file: File, sourcePath?: string) => {
    setImporting(true);
    const importAbort = new AbortController();
    // One toast for the whole import: progress steps update it in place and
    // it becomes the result (or error) toast — no stack over the editor.
    const toastId = `import-${crypto.randomUUID()}`;
    try {
      const { importAnyFile, importShouldOfferAnalyzeCta, importSuccessMessage } = await import(
        "@/domain/import/importAnyFile"
      );
      const result = await importAnyFile(file, {
        signal: importAbort.signal,
        onStage: (stage, detail) => {
          const label =
            stage === "reading"
              ? "Reading file…"
              : stage === "ocr"
                ? detail || "Reading scanned pages…"
              : stage === "asking"
                ? detail || "Waiting for your OK to use cloud AI…"
              : stage === "detecting"
                ? detail || "Detecting chapters…"
                : stage === "ai-split"
                  ? detail || "AI chapter split…"
                  : stage === "creating"
                    ? detail || "Creating project…"
                    : stage === "analyzing"
                      ? detail || "Analyzing story for Story Bible & writing style…"
                      : stage === "applying-bible"
                        ? detail || "Applying Story Bible & writing style…"
                        : "Finishing import…";
          if (stage !== "done") {
            const fraction = importProgressFraction(stage, detail);
            toast(label, "info", {
              // The Story Bible fill can take minutes: keep the bar up until the next step.
              ttlMs: 600000,
              id: toastId,
              progress: fraction ?? undefined,
              action:
                stage === "ocr"
                  ? { label: "Cancel", onClick: () => importAbort.abort() }
                  : undefined,
            });
          }
        },
      });
      const base = importSuccessMessage(result);
      const offerAnalyze = importShouldOfferAnalyzeCta(result);
      if (offerAnalyze) {
        toast(
          `${base}. Next: Analyze Story to fill Bible, characters, world & map from the prose (you review before apply).`,
          "success",
          {
            id: toastId,
            ttlMs: 12000,
            action: {
              label: "Analyze Story",
              onClick: () =>
                useAnalyzeStore.getState().openPanel({
                  scope: "project",
                  depth: "deep",
                }),
            },
          },
        );
      } else {
        toast(base, "success", { ttlMs: 10000, id: toastId });
      }
      if (result.kind === "manuscript") {
        void saveImportWorkingCopy(file.name, sourcePath);
      }
      if (result.kind === "manuscript") {
        const { activeProjectId: projectId, documents } =
          useProjectStore.getState();
        // Heuristics first: a clean file skips the offer. The pass itself is
        // offline (no model). It stays available from the command palette
        // ("Clean up manuscript…") even when Ollama is stopped and no key is saved.
        const needs = manuscriptNeedsCleanup(
          documents
            .filter((d) => d.kind === "document" && !d.deletedAt)
            .map((d) => d.body ?? ""),
        );
        if (projectId && needs.needed) {
          useFirstTimeCleanupStore.getState().offer(projectId);
        }
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        toast("Import cancelled.", "info", { id: toastId });
        return;
      }
      toast(err instanceof Error ? err.message : "Import failed", "error", {
        id: toastId,
      });
    } finally {
      setImporting(false);
    }
  };

  let homeCard = 0;
  const cardMotion = (index: number): { className?: string; style?: { animationDelay: string } } => {
    const delay = staggerDelayMs(index);
    if (delay == null) return {};
    return { className: "dc-home-card", style: { animationDelay: `${delay}ms` } };
  };

  return (
    <div
      className={`relative min-h-screen p-1.5 ${homeAmbient ? "" : "dc-gradient-bg"}`}
      data-testid="homepage-desk"
    >
      {homeAmbient && (
        <Suspense fallback={null}>
          <HomeBackdrop />
        </Suspense>
      )}
      <div
        className={`dc-sans relative flex min-h-[calc(100vh-0.75rem)] flex-col overflow-hidden rounded-xl text-[var(--dc-ink)] ${
          homeAmbient
            ? "bg-[color-mix(in_oklab,var(--dc-surface)_92%,transparent)]"
            : "bg-[var(--dc-surface)]"
        }`}
      >
        <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-[var(--dc-border)] px-4 py-2 min-[720px]:px-5">
          <div className="flex min-w-0 items-center gap-2">
            <img src={logo} alt="" className="size-7 shrink-0" />
            <span className="dc-serif truncate text-lg tracking-tight min-[720px]:text-xl">
              DreamCatcher
            </span>
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-1 text-[var(--dc-ink-muted)]">
            <AiStatusPill data-testid="homepage-ai-status" />
            <button
              type="button"
              className="rounded-full px-2.5 py-1 text-sm text-[var(--dc-ink-muted)] hover:bg-[var(--dc-hover-fill)] hover:text-[var(--dc-ink)]"
              onClick={() => setStoryToolsOpen(true)}
            >
              Story Tools
            </button>
            <button
              type="button"
              className="dc-icon-btn"
              aria-label="Search projects"
              onClick={() => {
                setSearchOpen((v) => !v);
                window.setTimeout(() => searchRef.current?.focus(), 10);
              }}
            >
              <Search className="size-4" />
            </button>
            <button
              type="button"
              className="dc-icon-btn"
              aria-label="Shortcuts"
              title="Shortcuts"
              onClick={() => openTo("shortcuts")}
            >
              <Keyboard className="size-4" />
            </button>
            <button
              type="button"
              className="dc-icon-btn"
              aria-label="Help"
              title="Help"
              onClick={() => setHelpOpen(true)}
            >
              <CircleHelp className="size-4" />
            </button>
            <button
              type="button"
              className="dc-icon-btn"
              aria-label="Settings"
              onClick={() => openTo("appearance")}
            >
              <Settings className="size-4" />
            </button>
          </div>
        </header>

        {searchOpen && (
          <div className="mx-auto w-full max-w-5xl px-5 pb-2 pt-2">
            <input
              ref={searchRef}
              aria-label="Filter projects or series"
              className="dc-field"
              placeholder="Filter projects or series by name…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        )}

        <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col items-stretch gap-6 px-5 pb-12 pt-6">
          {!hydrated && (
            <p className="text-sm text-[var(--dc-ink-muted)]">Loading projects…</p>
          )}
          {hydrated && projects.length === 0 && (
            <EmptyState
              className="mx-auto w-full max-w-md"
              icon={<FilePlus2 />}
              title="No projects yet"
              body="Start a blank project, or import a project .zip or a manuscript (.txt, .md, .docx, .pdf, .rtf, .odt)."
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    className="gap-1.5"
                    onClick={() => setNewProjectOpen(true)}
                  >
                    <FilePlus2 className="size-3.5" />
                    New
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={importing}
                    title="Import a project .zip or a manuscript (.txt, .md, .docx, .pdf, .rtf, or .odt)"
                    onClick={() => fileRef.current?.click()}
                  >
                    {importing ? "Importing…" : "Import"}
                  </Button>
                </div>
              }
            />
          )}
          {hydrated && projects.length > 0 && filtered.length === 0 && (
            <EmptyState
              className="w-full max-w-md"
              size="sm"
              icon={<Search />}
              title="No matching projects"
              body={`Nothing matches “${query.trim()}”. Try another name or clear the search.`}
            />
          )}

          {/*
            Content header: the title and count on the left, the two actions on
            the right (they used to hang off the far-left of the window header).
            The empty state owns its own New / Import pair (JRN-002), so the
            title is screen-reader-only there and the page still has its <h1>.
          */}
          {hydrated && (
            <div
              className={
                projects.length > 0
                  ? "flex flex-wrap items-end justify-between gap-x-4 gap-y-3"
                  : "sr-only"
              }
            >
              <div className="min-w-0">
                <h1 className="dc-serif text-xl text-[var(--dc-ink)]">Projects</h1>
                {projects.length > 0 && (
                  <p className="mt-0.5 text-xs text-[var(--dc-ink-muted)]">
                    {filtered.length} project{filtered.length === 1 ? "" : "s"}
                    <span aria-hidden> · </span>
                    <span id="dc-import-formats">
                      Import takes .txt, .md, .docx, .pdf, .rtf, .odt
                    </span>
                  </p>
                )}
              </div>
              {projects.length > 0 && (
                <div className="flex shrink-0 items-center gap-2">
                  <Button type="button" onClick={() => setNewProjectOpen(true)} className="gap-1.5">
                    <FilePlus2 className="size-4" />
                    New
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="gap-1.5 bg-[var(--dc-panel-solid)]"
                    disabled={importing}
                    aria-describedby="dc-import-formats"
                    title="Import a project .zip or a manuscript (.txt, .md, .docx, .pdf, .rtf, or .odt)"
                    onClick={() => void onImportClick()}
                  >
                    <Upload className="size-4" />
                    {importing ? "Importing…" : "Import"}
                  </Button>
                </div>
              )}
            </div>
          )}
          <input
            ref={fileRef}
            type="file"
            accept={IMPORT_FILE_ACCEPT}
            className="hidden"
            title="Supported: .txt, .md, .docx, .pdf, .rtf, .odt"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void onImport(file);
            }}
          />
          {groups.seriesGroups.map((g) => (
            <div key={g.seriesId}>
              <div className="mb-3 flex items-center gap-2">
                <Library className="size-4 text-[var(--dc-accent-text)]" aria-hidden />
                <h2 className="dc-serif text-lg text-[var(--dc-ink)]">
                  Series · {g.name}
                </h2>
                <span className="text-xs text-[var(--dc-ink-muted)]">
                  {g.projects.length} book{g.projects.length === 1 ? "" : "s"}
                </span>
              </div>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-4">
                {g.projects.map((project) => {
                  const full = projects.find((p) => p.id === project.id)!;
                  const meta = projectCardMeta(full);
                  const motion = cardMotion(homeCard++);
                  return (
                    <ProjectCard
                      key={project.id}
                      project={project}
                      meta={meta}
                      seriesName={g.name}
                      excerpt={excerpts[project.id]}
                      motionClass={motion.className}
                      motionStyle={motion.style}
                      onOpen={() => void onOpen(project.id)}
                      onSetSeries={() =>
                        setSeriesTarget({ id: project.id, name: project.name })
                      }
                      onDelete={async () => {
                        const ok = await requestConfirm(
                          softDeleteCopy(project.name),
                        );
                        if (!ok) return;
                        await deleteProject(project.id);
                        toast(
                          `Moved “${project.name}” to Recycling Bin`,
                          "success",
                        );
                      }}
                    />
                  );
                })}
              </div>
            </div>
          ))}

          {groups.standalone.length > 0 && (
            <div>
              {groups.seriesGroups.length > 0 && (
                <h2 className="dc-serif mb-3 text-lg text-[var(--dc-ink)]">
                  Standalone projects
                </h2>
              )}
              <div className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-4">
                {groups.standalone.map((project) => {
                  const full = projects.find((p) => p.id === project.id)!;
                  const meta = projectCardMeta(full);
                  const motion = cardMotion(homeCard++);
                  return (
                    <ProjectCard
                      key={project.id}
                      project={project}
                      meta={meta}
                      seriesName=""
                      excerpt={excerpts[project.id]}
                      motionClass={motion.className}
                      motionStyle={motion.style}
                      onOpen={() => void onOpen(project.id)}
                      onSetSeries={() =>
                        setSeriesTarget({ id: project.id, name: project.name })
                      }
                      onDelete={async () => {
                        const ok = await requestConfirm(
                          softDeleteCopy(project.name),
                        );
                        if (!ok) return;
                        await deleteProject(project.id);
                        toast(
                          `Moved “${project.name}” to Recycling Bin`,
                          "success",
                        );
                      }}
                    />
                  );
                })}
              </div>
            </div>
          )}
        </main>
        <NewProjectHost />
        <SeriesAssignDialog
          open={seriesTarget != null}
          onClose={closeSeries}
          projectId={seriesTarget?.id ?? null}
          projectName={seriesTarget?.name ?? ""}
        />
      </div>
    </div>
  );
}


/**
 * Excerpts for the Home cards: the opening words of each project's manuscript.
 * Loaded lazily, one project at a time, and cached by id + updatedAt so a
 * card only re-reads after the project actually changed. A failed read leaves
 * that card without an excerpt (it never blocks the list).
 */
function useProjectExcerpts(projects: Project[]): Record<string, string> {
  const [excerpts, setExcerpts] = useState<Record<string, string>>({});
  const seen = useRef<Map<string, string>>(new Map());
  const signature = projects.map((p) => `${p.id}:${p.updatedAt}`).join("|");
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      for (const p of projects) {
        if (cancelled) return;
        if (seen.current.get(p.id) === p.updatedAt) continue;
        try {
          const docs = await projectsApi.listDocuments(p.id);
          if (cancelled) return;
          // Only remember it once the read landed: a run cancelled mid-flight
          // (the list changed) must retry this project, not skip it forever.
          seen.current.set(p.id, p.updatedAt);
          const text = projectExcerpt(docs);
          setExcerpts((prev) => (prev[p.id] === text ? prev : { ...prev, [p.id]: text }));
        } catch {
          // Leave the card without an excerpt.
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // `signature` captures every id/updatedAt pair the effect reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);
  return excerpts;
}

function ProjectCard({
  project,
  meta,
  seriesName,
  excerpt,
  motionClass,
  motionStyle,
  onOpen,
  onDelete,
  onSetSeries,
}: {
  project: { id: string; name: string };
  meta: { wordCount: number; updatedLabel: string };
  seriesName: string;
  /** Opening words of the manuscript; undefined while loading, "" when empty. */
  excerpt?: string;
  motionClass?: string;
  motionStyle?: { animationDelay: string };
  onOpen: () => void;
  onDelete: () => void;
  onSetSeries: () => void;
}) {
  return (
    <div
      data-testid="project-card"
      className={`group relative flex h-56 w-full flex-col rounded-2xl border border-[var(--dc-border)] bg-[var(--dc-panel-solid)] p-3.5 shadow-[var(--dc-shadow-sm)] transition-[transform,box-shadow] duration-150 ease-out hover:-translate-y-px hover:shadow-[var(--dc-shadow-md)] ${motionClass ?? ""}`}
      style={motionStyle}
    >
      <button
        type="button"
        onClick={onOpen}
        className="flex min-h-0 flex-1 flex-col overflow-hidden pr-7 text-left"
      >
        {seriesName ? (
          <span
            data-testid="project-card-series-chip"
            className="inline-flex max-w-full items-center gap-1 self-start rounded-full bg-[var(--dc-accent-soft,var(--dc-hover-fill))] px-2 py-0.5 text-xs font-semibold text-[var(--dc-accent-text)]"
            title={`Series: ${seriesName}`}
          >
            <Library className="size-3 shrink-0" aria-hidden />
            <span className="sr-only">Series: </span>
            <span className="truncate">{seriesName}</span>
          </span>
        ) : null}
        <div
          className={`dc-serif line-clamp-2 min-h-0 text-lg leading-snug ${seriesName ? "mt-2" : "mt-1"}`}
          title={project.name}
        >
          {project.name}
        </div>
        {excerpt ? (
          <p
            data-testid="project-card-excerpt"
            className="mt-1.5 line-clamp-4 text-xs leading-relaxed text-[var(--dc-ink-muted)]"
          >
            {excerpt}
          </p>
        ) : excerpt === "" ? (
          <p
            data-testid="project-card-excerpt-empty"
            className="mt-1.5 text-xs italic leading-relaxed text-[var(--dc-ink-muted)]"
          >
            No text yet
          </p>
        ) : null}
      </button>
      <div className="mt-2 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onOpen}
          className="min-w-0 flex-1 text-left text-xs leading-snug text-[var(--dc-ink-muted)]"
        >
          <span className="block">{meta.wordCount} words</span>
          <span className="block">Edited {meta.updatedLabel}</span>
        </button>
        <button
          type="button"
          className="inline-flex min-h-[var(--dc-control-min,1.5rem)] shrink-0 items-center gap-1 rounded-md px-1.5 py-1 text-xs font-medium text-[var(--dc-ink)] hover:bg-[var(--dc-hover-fill)]"
          aria-label={`Set series for ${project.name}`}
          aria-haspopup="dialog"
          title={seriesName ? `Change series (${seriesName})` : "Add to a series"}
          onClick={(e) => {
            e.stopPropagation();
            onSetSeries();
          }}
        >
          <Library className="size-3.5" aria-hidden />
          Series
        </button>
      </div>
      <button
        type="button"
        className="dc-icon-btn absolute right-2 top-2 text-[var(--dc-ink)] hover:bg-[var(--dc-hover-fill)] hover:text-[var(--dc-danger-fg)]"
        aria-label={`Delete ${project.name}`}
        title="Move to Recycling Bin"
        onClick={(e) => {
          e.stopPropagation();
          void onDelete();
        }}
      >
        <Trash2 className="size-4" />
      </button>
    </div>
  );
}

