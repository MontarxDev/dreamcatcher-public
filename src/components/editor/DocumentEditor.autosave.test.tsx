/** @vitest-environment happy-dom */
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Keep the idle Bible sync out of these tests (no AI).
vi.mock("@/components/editor/useIdleBibleSync", () => ({
  useIdleBibleSync: () => () => {},
}));

import { CenterEditor } from "@/components/editor/CenterEditor";
import { projectsApi } from "@/domain/projects/api";
import { bibleApi } from "@/domain/bible/api";
import { getActiveEditor } from "@/lib/editorRegistry";
import { flushAllPendingSaves } from "@/lib/flushPendingSaves";
import { useBibleStore } from "@/stores/bibleStore";
import { useProjectStore } from "@/stores/projectStore";
import { useToastStore } from "@/stores/toastStore";

async function flushMicro(times = 8) {
  for (let i = 0; i < times; i++) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

async function setupProject() {
  const project = await projectsApi.createProject("Autosave test");
  const d1 = await projectsApi.createDocument(project.id, "One", "document", null);
  await projectsApi.updateDocumentBody(d1.id, "<p>Original one.</p>");
  const d2 = await projectsApi.createDocument(project.id, "Two", "document", null);
  await projectsApi.updateDocumentBody(d2.id, "<p>Original two.</p>");
  const documents = await projectsApi.listDocuments(project.id);
  useProjectStore.setState({
    projects: [project],
    activeProjectId: project.id,
    documents,
    activeDocumentId: d1.id,
  });
  await useBibleStore.getState().loadForProject(project.id);
  return { project, d1: d1.id, d2: d2.id };
}

async function dbBody(id: string) {
  return (await projectsApi.getDocument(id)).body;
}

function editor() {
  const ed = getActiveEditor();
  if (!ed) throw new Error("no active editor");
  return ed;
}

let updateSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  updateSpy = vi.spyOn(projectsApi, "updateDocumentBody");
  useToastStore.setState({ toasts: [] });
});

afterEach(async () => {
  cleanup();
  await flushMicro();
  vi.restoreAllMocks();
});

describe("DocumentEditor autosave flush safety (C1/I4/I7)", () => {
  it("edit then switch chapters within 600ms persists the previous body", async () => {
    const { d1, d2 } = await setupProject();
    render(<CenterEditor />);
    await flushMicro();
    updateSpy.mockClear();

    act(() => {
      editor().commands.setContent("<p>Typed right before switching.</p>", {
        emitUpdate: true,
      });
    });
    await act(async () => {
      await useProjectStore.getState().selectDocument(d2);
    });
    await flushMicro();

    expect(await dbBody(d1)).toBe("<p>Typed right before switching.</p>");
    // One write for d1 (no double write from unmount flush).
    const d1Writes = updateSpy.mock.calls.filter((c: unknown[]) => c[0] === d1);
    expect(d1Writes).toHaveLength(1);
    expect(useProjectStore.getState().activeDocumentId).toBe(d2);
  });

  it("blur without an edit writes nothing (manuscript or Bible)", async () => {
    await setupProject();
    const bibleSpy = vi.spyOn(bibleApi, "saveStoryBible");
    render(<CenterEditor />);
    await flushMicro();
    updateSpy.mockClear();
    bibleSpy.mockClear();

    await act(async () => {
      window.dispatchEvent(new Event("blur"));
    });
    await flushMicro();
    await act(async () => {
      await flushAllPendingSaves();
    });

    expect(updateSpy).not.toHaveBeenCalled();
    expect(bibleSpy).not.toHaveBeenCalled();
  });

  it("Bible flush only writes when the Bible is dirty", async () => {
    await setupProject();
    const bibleSpy = vi.spyOn(bibleApi, "saveStoryBible");
    bibleSpy.mockClear();
    const data = useBibleStore.getState().data;
    useBibleStore.getState().setData({
      ...data,
      overview: { ...data.overview, genre: "Noir" },
    });
    await act(async () => {
      await flushAllPendingSaves();
    });
    expect(bibleSpy).toHaveBeenCalledTimes(1);
    await act(async () => {
      await flushAllPendingSaves();
    });
    expect(bibleSpy).toHaveBeenCalledTimes(1);
  });

  it("Draft 'also create document': drafted body survives blur and switch", async () => {
    const { d1 } = await setupProject();
    render(<CenterEditor />);
    await flushMicro();

    // Mirrors runStoryTools.ts alsoCreateDocument path.
    await act(async () => {
      await useProjectStore.getState().createDocument("Chapter — Draft", "document");
    });
    await flushMicro();
    const doc = useProjectStore.getState().activeDocument()!;
    const html = "<p>Drafted prose paragraph.</p>";
    await act(async () => {
      await useProjectStore.getState().persistDocumentBody(doc.id, html);
      useProjectStore.getState().setDocumentBodyLocal(doc.id, html);
    });
    await flushMicro();

    // The mounted editor reloads the externally-written body.
    expect(editor().getHTML()).toBe(html);

    await act(async () => {
      window.dispatchEvent(new Event("blur"));
    });
    await flushMicro();
    await act(async () => {
      await useProjectStore.getState().selectDocument(d1);
    });
    await flushMicro();

    expect(await dbBody(doc.id)).toBe(html);
  });

  it("First-time Cleanup rewrite of the open chapter survives blur and switch", async () => {
    const { project, d1, d2 } = await setupProject();
    render(<CenterEditor />);
    await flushMicro();

    const cleaned = "<p>Cleaned one.</p>";
    // Mirrors firstTimeCleanupStore.finishReview.
    await act(async () => {
      const doc = await projectsApi.updateDocumentBody(d1, cleaned);
      useProjectStore.getState().applyExternalDocument(doc);
      useProjectStore
        .getState()
        .setDocumentsFromDb(await projectsApi.listDocuments(project.id));
    });
    await flushMicro();
    expect(editor().getHTML()).toBe(cleaned);

    await act(async () => {
      window.dispatchEvent(new Event("blur"));
    });
    await flushMicro();
    await act(async () => {
      await useProjectStore.getState().selectDocument(d2);
    });
    await flushMicro();

    expect(await dbBody(d1)).toBe(cleaned);
  });

  it("save failure surfaces an error, does not block navigation, keeps and retries the text", async () => {
    const { d1, d2 } = await setupProject();
    render(<CenterEditor />);
    await flushMicro();

    updateSpy.mockRejectedValueOnce(new Error("disk full"));
    act(() => {
      editor().commands.setContent("<p>Unsaved words.</p>", { emitUpdate: true });
    });

    await act(async () => {
      await expect(
        useProjectStore.getState().selectDocument(d2),
      ).resolves.toBeUndefined();
    });
    await flushMicro();

    const st = useProjectStore.getState();
    expect(st.activeDocumentId).toBe(d2);
    expect(st.saveStatusFor(d1)).toBe("error");
    expect(
      useToastStore.getState().toasts.some((t) => t.kind === "error"),
    ).toBe(true);
    // Text kept in memory.
    expect(st.documents.find((d) => d.id === d1)?.body).toBe(
      "<p>Unsaved words.</p>",
    );
    expect(await dbBody(d1)).toBe("<p>Original one.</p>");

    // Next flush retries the failed body.
    await act(async () => {
      await flushAllPendingSaves();
    });
    expect(await dbBody(d1)).toBe("<p>Unsaved words.</p>");
  });

  it("a failed Bible save does not reject navigation", async () => {
    const { d2 } = await setupProject();
    render(<CenterEditor />);
    await flushMicro();
    vi.spyOn(bibleApi, "saveStoryBible").mockRejectedValueOnce(new Error("db"));
    const data = useBibleStore.getState().data;
    useBibleStore.getState().setData({
      ...data,
      overview: { ...data.overview, genre: "Changed" },
    });

    await act(async () => {
      await expect(
        useProjectStore.getState().selectDocument(d2),
      ).resolves.toBeUndefined();
    });
    expect(useProjectStore.getState().activeDocumentId).toBe(d2);
    expect(
      useToastStore.getState().toasts.some((t) => t.kind === "error"),
    ).toBe(true);
  });

  it("an external body change while the editor has an unsaved edit keeps the user's text", async () => {
    const { d1, d2 } = await setupProject();
    render(<CenterEditor />);
    await flushMicro();
    act(() => {
      editor().commands.setContent("<p>User is typing.</p>", { emitUpdate: true });
    });
    // Some other code replaces the store body with an older DB copy.
    act(() => {
      useProjectStore.setState((s) => ({
        documents: s.documents.map((d) =>
          d.id === d1 ? { ...d, body: "<p>Original one.</p>" } : d,
        ),
      }));
    });
    expect(editor().getHTML()).toBe("<p>User is typing.</p>");
    await act(async () => {
      await useProjectStore.getState().selectDocument(d2);
    });
    await flushMicro();
    expect(await dbBody(d1)).toBe("<p>User is typing.</p>");
  });

  it("a title rename keeps an unsaved local body", async () => {
    const { d1 } = await setupProject();
    useProjectStore.getState().setDocumentBodyLocal(d1, "<p>Local only.</p>");
    await useProjectStore.getState().renameDocument(d1, "Renamed");
    const doc = useProjectStore.getState().documents.find((d) => d.id === d1)!;
    expect(doc.title).toBe("Renamed");
    expect(doc.body).toBe("<p>Local only.</p>");
  });

  it("a save finishing after newer typing keeps the newer local body", async () => {
    const { d1 } = await setupProject();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const real = projectsApi.updateDocumentBody.bind(projectsApi);
    updateSpy.mockImplementationOnce(async (id: string, body: string) => {
      await gate;
      return real(id, body);
    });
    useProjectStore.getState().setDocumentBodyLocal(d1, "<p>v1</p>");
    const p = useProjectStore.getState().persistDocumentBody(d1, "<p>v1</p>");
    useProjectStore.getState().setDocumentBodyLocal(d1, "<p>v2 newer</p>");
    release();
    await p;
    expect(
      useProjectStore.getState().documents.find((d) => d.id === d1)?.body,
    ).toBe("<p>v2 newer</p>");
  });

  it("save fails -> reorder -> retry succeeds -> next keystroke saves the newest text (R1)", async () => {
    const { d1, d2 } = await setupProject();
    render(<CenterEditor />);
    await flushMicro();

    updateSpy.mockRejectedValueOnce(new Error("disk full"));
    act(() => {
      editor().commands.setContent("<p>Typed while saves fail.</p>", {
        emitUpdate: true,
      });
    });
    await act(async () => {
      await flushAllPendingSaves();
    });
    expect(useProjectStore.getState().saveStatusFor(d1)).toBe("error");

    await act(async () => {
      await useProjectStore.getState().reorderDocuments([d2, d1]);
    });
    await flushMicro();
    expect(editor().getHTML()).toBe("<p>Typed while saves fail.</p>");

    await act(async () => {
      await flushAllPendingSaves();
    });
    expect(await dbBody(d1)).toBe("<p>Typed while saves fail.</p>");

    act(() => {
      editor().commands.focus("end");
      editor().commands.insertContent(" More.");
    });
    await act(async () => {
      await flushAllPendingSaves();
    });
    const saved = await dbBody(d1);
    expect(saved).toContain("Typed while saves fail.");
    expect(saved).toContain("More.");
    expect(saved).not.toContain("Original one.");
  });

  it("an external reload is not undoable (R2)", async () => {
    const { d1 } = await setupProject();
    render(<CenterEditor />);
    await flushMicro();
    // A user edit, saved, gives the undo stack something to resurrect.
    act(() => {
      editor().commands.focus("end");
      editor().commands.insertContent(" Edited.");
    });
    await act(async () => {
      await flushAllPendingSaves();
    });
    const external = "<p>Rewritten by Cleanup.</p>";
    await act(async () => {
      const doc = await projectsApi.updateDocumentBody(d1, external);
      useProjectStore.getState().applyExternalDocument(doc);
    });
    await flushMicro();
    expect(editor().getHTML()).toBe(external);

    act(() => {
      editor().commands.undo();
      editor().commands.undo();
    });
    expect(editor().getHTML()).toBe(external);
    await act(async () => {
      await flushAllPendingSaves();
    });
    expect(await dbBody(d1)).toBe(external);
  });
});
