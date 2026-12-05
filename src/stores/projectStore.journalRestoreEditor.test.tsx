/** @vitest-environment happy-dom */
/**
 * I1: choosing "Restore" for held crash-journal text while that chapter is
 * open (with an unsaved edit) goes in as an undoable editor edit, so the
 * editor's autosave can't write the old text back over it.
 */
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/editor/useIdleBibleSync", () => ({
  useIdleBibleSync: () => () => {},
}));

import { CenterEditor } from "@/components/editor/CenterEditor";
import { projectsApi } from "@/domain/projects/api";
import { editJournal } from "@/lib/editJournal";
import { getActiveEditor } from "@/lib/editorRegistry";
import { flushAllPendingSaves } from "@/lib/flushPendingSaves";
import { useProjectStore } from "@/stores/projectStore";
import { useToastStore } from "@/stores/toastStore";

async function flushMicro(times = 12) {
  for (let i = 0; i < times; i++) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

function editor() {
  const ed = getActiveEditor();
  if (!ed) throw new Error("no active editor");
  return ed;
}

beforeEach(() => {
  vi.useRealTimers();
  localStorage.clear();
  useToastStore.setState({ toasts: [] });
});
afterEach(async () => {
  cleanup();
  await flushMicro();
  vi.restoreAllMocks();
});

describe("Restore of held journal text into the open chapter (I1)", () => {
  it("is an editor edit: autosave keeps it and Cmd+Z brings the typing back", async () => {
    const project = await projectsApi.createProject("Restore editor");
    const a = await projectsApi.createDocument(project.id, "Alpha", "document", null);
    await projectsApi.updateDocumentBody(a.id, "<p>db text</p>");
    await editJournal.hold(
      {
        v: 1,
        projectId: project.id,
        docId: a.id,
        rev: 3,
        writtenAt: Date.parse("2000-01-01T00:00:00Z"),
        baseHash: "",
        body: "<p>recovered text</p>",
      },
      { dropMain: false },
    );
    useProjectStore.setState({
      projects: [project],
      unsavedBodies: {},
      localRevisions: {},
      savedRevisions: {},
      savingCounts: {},
    });
    await act(async () => {
      await useProjectStore.getState().openProject(project.id);
    });
    useProjectStore.setState({ activeDocumentId: a.id });
    render(<CenterEditor />);
    await flushMicro();

    // Unsaved typing in the open chapter.
    act(() => {
      const ed = editor();
      ed.chain().insertContentAt(ed.state.doc.content.size - 1, " typed").run();
    });

    const t = useToastStore.getState().toasts.find((x) => x.action?.label === "Restore");
    expect(t).toBeTruthy();
    await act(async () => {
      t!.action!.onClick();
    });
    await vi.waitFor(async () =>
      expect((await projectsApi.getDocument(a.id)).body).toBe("<p>recovered text</p>"),
    );
    // Any pending autosave runs; the restored text must stay.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 700));
      await flushAllPendingSaves();
    });
    expect((await projectsApi.getDocument(a.id)).body).toBe("<p>recovered text</p>");
    expect(editor().getText()).toBe("recovered text");
    await vi.waitFor(async () => expect(await editJournal.list(project.id)).toEqual([]));

    // Undoable: the typing comes back.
    act(() => {
      editor().commands.undo();
    });
    expect(editor().getText()).toContain("typed");
  });
});
