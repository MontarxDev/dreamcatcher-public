import { bibleApi } from "@/domain/bible/api";
import { openEditorWithHistory } from "@/lib/navigationHistory";
import { useBibleStore } from "@/stores/bibleStore";
import { useProjectStore } from "@/stores/projectStore";
import { useShellStore } from "@/stores/shellStore";
import { toast } from "@/stores/toastStore";
import { Button } from "@/components/ui/button";
import { OverlayDialog } from "@/components/ui/OverlayDialog";
import { useCallback, useEffect, useRef, useState } from "react";

type NewProjectExtras = { chapterTitle?: string; genre?: string };

/**
 * Optional fields from the New project dialog: name the first chapter and put the
 * Genre into the project's Story Bible Overview (also refreshed in the open Bible).
 */
async function applyNewProjectExtras(projectId: string, extras: NewProjectExtras): Promise<void> {
  const chapterTitle = extras.chapterTitle?.trim() ?? "";
  const genre = extras.genre?.trim() ?? "";
  if (chapterTitle) {
    try {
      const st = useProjectStore.getState();
      const first = st.documents.find((d) => d.kind === "document" && !d.deletedAt);
      if (first && st.activeProjectId === projectId) await st.renameDocument(first.id, chapterTitle);
    } catch {
      toast("Created the project, but couldn’t set the chapter title.", "error");
    }
  }
  if (genre) {
    try {
      const rec = await bibleApi.getStoryBible(projectId);
      const data = bibleApi.parse(rec);
      await bibleApi.saveStoryBible(projectId, rec.enabled, {
        ...data,
        overview: { ...data.overview, genre },
      });
      // The editor's own load of this new project may have read the Bible before the
      // save above; load again (the newest load wins) so Overview > Genre shows it.
      if (useProjectStore.getState().activeProjectId === projectId) {
        await useBibleStore.getState().loadForProject(projectId);
      }
    } catch {
      toast("Created the project, but couldn’t save the genre — set it in the Story Bible.", "error");
    }
  }
}

function NewProjectDialog({
  open,
  onClose,
  onCreate,
}: {
  open: boolean;
  onClose: () => void;
  onCreate: (name: string, extras: NewProjectExtras) => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [chapterTitle, setChapterTitle] = useState("");
  const [genre, setGenre] = useState("");
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setName("");
    setChapterTitle("");
    setGenre("");
    setBusy(false);
    const id = window.setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 0);
    return () => window.clearTimeout(id);
  }, [open]);

  const submit = async () => {
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    try {
      await onCreate(trimmed, { chapterTitle, genre });
    } catch {
      // Parent surfaces the error.
    } finally {
      setBusy(false);
    }
  };

  return (
    <OverlayDialog
      open={open}
      onClose={onClose}
      titleId="dc-new-project-title"
      zClass="z-[var(--dc-z-modal)]"
      panelClassName="w-full max-w-md rounded-2xl bg-[var(--dc-panel-solid,#fff)] p-6 shadow-xl"
    >
      <h2 id="dc-new-project-title" className="dc-serif text-xl text-[var(--dc-ink)]">
        New project
      </h2>
      <p className="mt-2 text-sm text-[var(--dc-ink-muted)]">
        Name the project before the editor opens. You can rename it later from the top bar.
      </p>
      <form
        className="mt-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label className="block text-sm font-medium" htmlFor="dc-new-project-name">
          Project name
        </label>
        <input
          ref={inputRef}
          id="dc-new-project-name"
          className="dc-field mt-1"
          value={name}
          placeholder="Project name"
          autoComplete="off"
          onChange={(e) => setName(e.target.value)}
        />
        <p className="mt-3 text-xs text-[var(--dc-ink-muted)]">
          Optional — you can set these later.
        </p>
        <label className="mt-1 block text-sm font-medium" htmlFor="dc-new-project-chapter">
          First chapter title <span className="font-normal text-[var(--dc-ink-muted)]">(optional)</span>
        </label>
        <input
          id="dc-new-project-chapter"
          className="dc-field mt-1"
          value={chapterTitle}
          placeholder="Untitled"
          autoComplete="off"
          onChange={(e) => setChapterTitle(e.target.value)}
        />
        <label className="mt-3 block text-sm font-medium" htmlFor="dc-new-project-genre">
          Genre <span className="font-normal text-[var(--dc-ink-muted)]">(optional)</span>
        </label>
        <input
          id="dc-new-project-genre"
          className="dc-field mt-1"
          value={genre}
          placeholder="e.g. Mystery, Fantasy, Romance"
          autoComplete="off"
          onChange={(e) => setGenre(e.target.value)}
        />
        <div className="mt-4 flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy || !name.trim()}>
            {busy ? "Creating…" : "Create"}
          </Button>
        </div>
      </form>
    </OverlayDialog>
  );
}

/** The Home “New” dialog, also opened by Ctrl+N and the command palette. */
export function NewProjectHost() {
  const open = useShellStore((s) => s.newProjectOpen);
  const setOpen = useShellStore((s) => s.setNewProjectOpen);
  const createProject = useProjectStore((s) => s.createProject);

  const onCreate = useCallback(
    async (name: string, extras: NewProjectExtras = {}) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      let project;
      try {
        project = await createProject(trimmed);
      } catch (err) {
        toast(
          err instanceof Error ? err.message : "Could not create project",
          "error",
        );
        throw err;
      }
      await applyNewProjectExtras(project.id, extras);
      setOpen(false);
      openEditorWithHistory(project.id);
      toast(`Created “${trimmed}”`, "success");
    },
    [createProject, setOpen],
  );

  return (
    <NewProjectDialog
      open={open}
      onClose={() => setOpen(false)}
      onCreate={onCreate}
    />
  );
}
