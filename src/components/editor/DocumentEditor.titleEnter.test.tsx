/** @vitest-environment happy-dom */
/**
 * Enter in the chapter title moves the caret into the body. Without it, Tab
 * from the title landed on the empty-chapter hint's "Import a manuscript"
 * button and the first typed space opened a native file dialog.
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/editor/useIdleBibleSync", () => ({
  useIdleBibleSync: () => () => {},
}));

import { CenterEditor } from "@/components/editor/CenterEditor";
import { projectsApi } from "@/domain/projects/api";
import { getActiveEditor } from "@/lib/editorRegistry";
import { useBibleStore } from "@/stores/bibleStore";
import { useProjectStore } from "@/stores/projectStore";

async function flushMicro(times = 8) {
  for (let i = 0; i < times; i++) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

afterEach(async () => {
  cleanup();
  await flushMicro();
});

describe("chapter title keyboard flow", () => {
  it("Enter in the title focuses the editor body", async () => {
    localStorage.clear();
    const project = await projectsApi.createProject("Title enter");
    const d1 = await projectsApi.createDocument(project.id, "Untitled", "document", null);
    useProjectStore.setState({
      projects: [project],
      activeProjectId: project.id,
      documents: await projectsApi.listDocuments(project.id),
      activeDocumentId: d1.id,
      unsavedBodies: {},
      localRevisions: {},
      savedRevisions: {},
      savingCounts: {},
    });
    await useBibleStore.getState().loadForProject(project.id);
    render(<CenterEditor />);
    await flushMicro();
    const title = screen.getByLabelText("Document title") as HTMLInputElement;
    expect(title.title).toBe(title.value);
    expect(title.title).toBe("Untitled");
    title.focus();
    const ed = getActiveEditor();
    if (!ed) throw new Error("no active editor");
    expect(document.activeElement).toBe(title);
    act(() => {
      fireEvent.keyDown(title, { key: "Enter" });
    });
    await waitFor(() => expect(ed.view.hasFocus()).toBe(true));
    expect(document.activeElement).not.toBe(title);
  });
});
