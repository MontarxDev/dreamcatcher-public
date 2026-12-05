import { navigateToHome } from "@/lib/navigationHistory";
import { useBibleStore } from "@/stores/bibleStore";
import {
  selectActiveSaveStatus,
  selectOtherUnsavedDocuments,
  useProjectStore,
} from "@/stores/projectStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useShellStore } from "@/stores/shellStore";
import { GoalsControl } from "@/components/shell/GoalsControl";
import {
  ArrowLeft,
  BookOpen,
  Check,
  CircleHelp,
  Keyboard,
  Settings,
} from "lucide-react";
import { formatSavedLabel, parseSavedAt } from "@/domain/saveStatusLabel";
import { useEffect, useState, type ReactNode } from "react";

type EditorTopBarProps = {
  /**
   * The AI tool pills. They live in the header's middle slot so the app has
   * one slim top bar instead of a header stacked on a separate pill row.
   */
  tools?: ReactNode;
};

export function EditorTopBar({ tools }: EditorTopBarProps = {}) {
  const project = useProjectStore((s) => s.activeProject());
  const renameProject = useProjectStore((s) => s.renameProject);
  // The open chapter's own status (R5/M7); other chapters' failed saves get a
  // separate hint so an error elsewhere is never hidden.
  const saveStatus = useProjectStore(selectActiveSaveStatus);
  const activeDocumentId = useProjectStore((s) => s.activeDocumentId);
  const updatedAt = useProjectStore(
    (s) => s.documents.find((d) => d.id === s.activeDocumentId)?.updatedAt,
  );
  const lastSavedAt = useProjectStore((s) =>
    activeDocumentId ? s.lastSavedAt[activeDocumentId] : undefined,
  );
  const saveError = useProjectStore((s) =>
    activeDocumentId ? s.saveErrors[activeDocumentId] : undefined,
  );
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const savedLabel =
    saveStatus === "saved"
      ? formatSavedLabel(lastSavedAt ?? parseSavedAt(updatedAt), now)
      : null;
  const otherUnsaved = useProjectStore((s) =>
    selectOtherUnsavedDocuments(s)
      .map((d) => d.title || "Untitled")
      .join(", "),
  );
  const liveWordCount = useProjectStore((s) => s.liveWordCount);
  const bibleEnabled = useBibleStore((s) => s.enabled);
  const openTo = useSettingsStore((s) => s.openTo);
  const setHelpOpen = useShellStore((s) => s.setHelpOpen);
  const showWordCount = useSettingsStore((s) => s.showWordCount);
  const openBible = useBibleStore((s) => s.openModal);

  return (
    <header
      className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[var(--dc-border)] bg-[var(--dc-surface)] px-3 py-1.5 text-[var(--dc-ink)]"
      data-testid="editor-header"
    >
      <div className="flex min-w-0 shrink items-center gap-2">
        <button
          type="button"
          onClick={() => navigateToHome()}
          className="dc-icon-btn"
          aria-label="Back to home"
        >
          <ArrowLeft className="size-4" />
        </button>
        {/*
          The one editable project name (the sidebar header used to repeat it).
          It reads as a title until hovered or focused.
        */}
        <input
          aria-label="Project name"
          className="dc-serif min-w-0 max-w-[16rem] truncate rounded-md bg-transparent px-1.5 py-0.5 text-lg text-ellipsis hover:bg-[var(--dc-hover-fill)] focus:bg-[var(--dc-panel-solid)]"
          style={{
            width: `${Math.min(24, Math.max(8, (project?.name ?? "Project").length + 2))}ch`,
          }}
          title={project?.name ?? "Project"}
          value={project?.name ?? "Project"}
          onChange={(e) => {
            if (project) void renameProject(project.id, e.target.value);
          }}
        />
        {bibleEnabled && (
          <button
            type="button"
            className="inline-flex items-center gap-1 rounded-full bg-[var(--dc-tool-bar)] px-2 py-0.5 text-sm text-[var(--dc-accent-text)]"
            title="Open Story Bible"
            aria-label="Open Story Bible"
            onClick={() => openBible()}
          >
            <BookOpen className="size-3.5" aria-hidden />
            <span className="max-xl:sr-only">Bible</span>
          </button>
        )}
      </div>

      {tools ? (
        <div
          // One row with title + actions from 1240px up; below that the pills
          // take their own line inside the same header instead of wrapping
          // mid-row and pushing the actions around.
          className="order-last flex min-w-0 basis-full items-center min-[1240px]:order-none min-[1240px]:flex-1 min-[1240px]:basis-0"
          data-testid="editor-header-tools"
        >
          {tools}
        </div>
      ) : (
        <div className="flex-1" />
      )}

      <div className="ml-auto flex shrink-0 items-center gap-1.5 text-sm text-[var(--dc-ink-muted)] min-[1240px]:ml-0">
        <span
          key={saveStatus === "saving" || saveStatus === "dirty" ? "saving" : saveStatus}
          className="dc-status-fade inline-flex items-center gap-1"
          data-testid="save-status"
        >
          {saveStatus === "saving" || saveStatus === "dirty" ? (
            "Saving…"
          ) : saveStatus === "error" ? (
            <span className="inline-flex items-center gap-1.5 text-[var(--dc-danger-fg)]">
              <span>Not saved</span>
              <span className="max-w-[12rem] truncate" title={saveError}>
                {saveError || "The last save didn't finish."}
              </span>
              <button
                type="button"
                className="underline"
                onClick={() => {
                  const st = useProjectStore.getState();
                  const id = st.activeDocumentId;
                  if (!id) return;
                  const body = st.unsavedBodies[id];
                  if (body === undefined) return;
                  void st.persistDocumentBody(id, body);
                }}
              >
                Retry
              </button>
            </span>
          ) : (
            <>
              <Check className="size-3.5 text-[var(--dc-success-fg)]" />
              {savedLabel ?? "Saved"}
            </>
          )}
        </span>
        {otherUnsaved && (
          <span
            className="text-[var(--dc-danger-fg)]"
            role="status"
            title={`Not saved yet (kept and retried on the next save): ${otherUnsaved}`}
          >
            Other chapter not saved
          </span>
        )}
        {showWordCount && <GoalsControl liveWordCount={liveWordCount} />}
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
  );
}
