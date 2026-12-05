/** @vitest-environment happy-dom */
/**
 * Autosave paths not covered elsewhere: tab hidden, Cmd/Ctrl+S, new chapter,
 * delete chapter (M12: no write to the trashed doc), and the crash-recovery
 * journal fed by real editor typing.
 */
import { act, cleanup, render, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/editor/useIdleBibleSync", () => ({
  useIdleBibleSync: () => () => {},
}));

import { CenterEditor } from "@/components/editor/CenterEditor";
import { projectsApi } from "@/domain/projects/api";
import { editJournal } from "@/lib/editJournal";
import { getActiveEditor } from "@/lib/editorRegistry";
import { flushAllPendingSaves } from "@/lib/flushPendingSaves";
import { useMenuBridge } from "@/lib/useMenuBridge";
import { useBibleStore } from "@/stores/bibleStore";
import { useCloudKeyStatusStore } from "@/stores/cloudKeyStatusStore";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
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
  const project = await projectsApi.createProject("Autosave gaps");
  const d1 = await projectsApi.createDocument(project.id, "One", "document", null);
  await projectsApi.updateDocumentBody(d1.id, "<p>Original one.</p>");
  const d2 = await projectsApi.createDocument(project.id, "Two", "document", null);
  await projectsApi.updateDocumentBody(d2.id, "<p>Original two.</p>");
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
  return { project, d1: d1.id, d2: d2.id };
}

const dbBody = async (id: string) => (await projectsApi.getDocument(id)).body;

function editor() {
  const ed = getActiveEditor();
  if (!ed) throw new Error("no active editor");
  return ed;
}

function type(text: string) {
  act(() => {
    editor().commands.focus("end");
    editor().commands.insertContent(text);
  });
}

let updateSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  localStorage.clear();
  updateSpy = vi.spyOn(projectsApi, "updateDocumentBody");
  useToastStore.setState({ toasts: [] });
});

afterEach(async () => {
  cleanup();
  await flushMicro();
  vi.restoreAllMocks();
});

describe("autosave gaps", () => {
  it("tab/window hidden (visibilitychange) saves an edit before the debounce", async () => {
    const { d1 } = await setupProject();
    render(<CenterEditor />);
    await flushMicro();
    type(" Hidden now.");
    const vis = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await flushMicro();
    vis.mockRestore();
    expect(await dbBody(d1)).toBe("<p>Original one. Hidden now.</p>");
  });

  it("Cmd/Ctrl+S saves immediately", async () => {
    const { d1 } = await setupProject();
    useOllamaStatusStore.setState({ refresh: vi.fn(async () => undefined) } as never);
    useCloudKeyStatusStore.setState({ refresh: vi.fn(async () => undefined) } as never);
    useProjectStore.setState({ loadProjects: vi.fn(async () => undefined) } as never);
    renderHook(() => useMenuBridge());
    render(<CenterEditor />);
    await flushMicro();
    type(" Saved by shortcut.");
    const ev = new KeyboardEvent("keydown", { key: "s", ctrlKey: true, cancelable: true });
    await act(async () => {
      window.dispatchEvent(ev);
    });
    await flushMicro();
    expect(ev.defaultPrevented).toBe(true);
    expect(await dbBody(d1)).toBe("<p>Original one. Saved by shortcut.</p>");
  });

  it("creating a new chapter saves the previous chapter's edit first", async () => {
    const { d1 } = await setupProject();
    render(<CenterEditor />);
    await flushMicro();
    type(" Before new chapter.");
    await act(async () => {
      await useProjectStore.getState().createDocument("Three");
    });
    await flushMicro();
    expect(await dbBody(d1)).toBe("<p>Original one. Before new chapter.</p>");
    const active = useProjectStore.getState().activeDocument();
    expect(active?.title).toBe("Three");
  });

  it("M12: deleting the open chapter never writes to it after it's trashed", async () => {
    const { d1, d2 } = await setupProject();
    const deleteSpy = vi.spyOn(projectsApi, "deleteDocument");
    render(<CenterEditor />);
    await flushMicro();
    updateSpy.mockClear();
    type(" Last words.");
    await act(async () => {
      await useProjectStore.getState().deleteDocument(d1);
    });
    await flushMicro();
    await act(async () => {
      await flushAllPendingSaves();
    });
    expect(useProjectStore.getState().activeDocumentId).not.toBe(d1);
    const deleteOrder = deleteSpy.mock.invocationCallOrder[0]!;
    const d1WriteOrders = updateSpy.mock.calls
      .map((c: unknown[], i: number) => ({ id: c[0], order: updateSpy.mock.invocationCallOrder[i]! }))
      .filter((w: { id: unknown }) => w.id === d1)
      .map((w: { order: number }) => w.order);
    // The pending edit is saved before the delete (kept in the Recycling Bin)…
    expect(d1WriteOrders.length).toBe(1);
    // …and nothing writes to it afterwards.
    expect(d1WriteOrders.every((o: number) => o < deleteOrder)).toBe(true);
    expect(await dbBody(d2)).toBe("<p>Original two.</p>");
  });

  it("M12: deleting an already-saved open chapter writes nothing at all", async () => {
    const { d1 } = await setupProject();
    render(<CenterEditor />);
    await flushMicro();
    type(" Saved.");
    await act(async () => {
      await flushAllPendingSaves();
    });
    updateSpy.mockClear();
    await act(async () => {
      await useProjectStore.getState().deleteDocument(d1);
    });
    await flushMicro();
    expect(updateSpy.mock.calls.filter((c: unknown[]) => c[0] === d1)).toEqual([]);
  });

  it("real typing is journaled (~300 ms) and the journal clears once saved", async () => {
    const { project } = await setupProject();
    render(<CenterEditor />);
    await flushMicro();
    type(" Journal me.");
    await act(async () => {
      await editJournal.flushWrites();
    });
    const entries = await editJournal.list(project.id);
    expect(entries.map((e) => e.body)).toEqual(["<p>Original one. Journal me.</p>"]);
    await act(async () => {
      await flushAllPendingSaves();
    });
    await act(async () => {
      await editJournal.flushWrites();
    });
    expect(await editJournal.list(project.id)).toEqual([]);
  });
});
