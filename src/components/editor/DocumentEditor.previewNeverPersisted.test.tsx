/** @vitest-environment happy-dom */
/**
 * A Preview's text never reaches the store body, the DB or the crash journal
 * on any path — autosave timer, Cmd/Ctrl+S, chapter switch, Home, quit flush,
 * crash recovery — because it is a decoration, not document content. Leaving
 * the chapter closes the Preview and tells its card.
 */
import { act, cleanup, render, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/editor/useIdleBibleSync", () => ({
  useIdleBibleSync: () => () => {},
}));

import { CenterEditor } from "@/components/editor/CenterEditor";
import { projectsApi } from "@/domain/projects/api";
import { editJournal } from "@/lib/editJournal";
import { getActiveEditor, isRewritePreviewActive, previewRewriteInEditor } from "@/lib/editorRegistry";
import { flushPendingSavesWithTimeout } from "@/lib/flushOnClose";
import { useMenuBridge } from "@/lib/useMenuBridge";
import { useBibleStore } from "@/stores/bibleStore";
import { useCloudKeyStatusStore } from "@/stores/cloudKeyStatusStore";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { useProjectStore } from "@/stores/projectStore";
import { useRewritePreviewStore } from "@/stores/rewritePreviewStore";
import { useToastStore } from "@/stores/toastStore";

const TARGET = "Mara Voss climbed the pier.";
const ORIGINAL = `<p>Lead line. ${TARGET} Tail line.</p>`;
const REWRITE = "PREVIEWTEXT gulls went quiet.";

async function flushMicro(times = 8) {
  for (let i = 0; i < times; i++) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

const wait = (ms: number) =>
  act(async () => {
    await new Promise((r) => setTimeout(r, ms));
  });

async function setupProject() {
  const project = await projectsApi.createProject("Preview persistence");
  const d1 = await projectsApi.createDocument(project.id, "One", "document", null);
  await projectsApi.updateDocumentBody(d1.id, ORIGINAL);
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
const storeBody = (id: string) => useProjectStore.getState().documents.find((d) => d.id === id)?.body;

function editor() {
  const ed = getActiveEditor();
  if (!ed) throw new Error("no active editor");
  return ed;
}

function showPreview() {
  const ed = editor();
  let r: { from: number; to: number } | null = null;
  ed.state.doc.descendants((n, p) => {
    if (!r && n.isText && n.text!.includes(TARGET)) {
      const i = n.text!.indexOf(TARGET);
      r = { from: p + i, to: p + i + TARGET.length };
    }
  });
  let ok = false;
  act(() => {
    ok = previewRewriteInEditor(r!.from, r!.to, TARGET, REWRITE, "card-A");
  });
  expect(ok).toBe(true);
  expect(ed.view.dom.textContent).toContain(REWRITE);
}

function typeAtEnd(text: string) {
  act(() => {
    editor().commands.focus("end");
    editor().commands.insertContent(text);
  });
}

const typed = (extra: string) => `<p>Lead line. ${TARGET} Tail line.${extra}</p>`;

let updateSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  localStorage.clear();
  updateSpy = vi.spyOn(projectsApi, "updateDocumentBody");
  useToastStore.setState({ toasts: [] });
  useRewritePreviewStore.setState({ ownerId: null, notice: null });
});

afterEach(async () => {
  cleanup();
  await flushMicro();
  vi.restoreAllMocks();
});

describe("a Preview is never persisted", () => {
  it("showing a Preview writes nothing: no store change, no save, no journal", async () => {
    const { project, d1 } = await setupProject();
    render(<CenterEditor />);
    await flushMicro();
    updateSpy.mockClear();
    showPreview();
    await wait(700);
    await act(async () => {
      await editJournal.flushWrites();
    });
    expect(updateSpy).not.toHaveBeenCalled();
    expect(storeBody(d1)).toBe(ORIGINAL);
    expect(await editJournal.list(project.id)).toEqual([]);
  });

  it("autosave timer while previewing saves the writer's typing and the original only", async () => {
    const { d1 } = await setupProject();
    render(<CenterEditor />);
    await flushMicro();
    showPreview();
    typeAtEnd(" More.");
    await wait(700);
    await flushMicro();
    expect(await dbBody(d1)).toBe(typed(" More."));
    expect(storeBody(d1)).toBe(typed(" More."));
    expect(isRewritePreviewActive()).toBe(true);
  });

  it("Cmd/Ctrl+S while previewing saves the original", async () => {
    const { d1 } = await setupProject();
    useOllamaStatusStore.setState({ refresh: vi.fn(async () => undefined) } as never);
    useCloudKeyStatusStore.setState({ refresh: vi.fn(async () => undefined) } as never);
    useProjectStore.setState({ loadProjects: vi.fn(async () => undefined) } as never);
    renderHook(() => useMenuBridge());
    render(<CenterEditor />);
    await flushMicro();
    showPreview();
    typeAtEnd(" Saved.");
    const ev = new KeyboardEvent("keydown", { key: "s", ctrlKey: true, cancelable: true });
    await act(async () => {
      window.dispatchEvent(ev);
    });
    await flushMicro();
    expect(ev.defaultPrevented).toBe(true);
    expect(await dbBody(d1)).toBe(typed(" Saved."));
  });

  it("crash journal writes while previewing hold the original", async () => {
    const { project } = await setupProject();
    render(<CenterEditor />);
    await flushMicro();
    showPreview();
    typeAtEnd(" Journal.");
    await act(async () => {
      await editJournal.flushWrites();
    });
    const bodies = (await editJournal.list(project.id)).map((e) => e.body);
    expect(bodies).toEqual([typed(" Journal.")]);
  });

  it("switching chapters while previewing: original on disk, card told, nothing left on return", async () => {
    const { d1, d2 } = await setupProject();
    render(<CenterEditor />);
    await flushMicro();
    showPreview();
    typeAtEnd(" Switch.");
    await act(async () => {
      await useProjectStore.getState().selectDocument(d2);
    });
    await flushMicro();
    expect(await dbBody(d1)).toBe(typed(" Switch."));
    const s = useRewritePreviewStore.getState();
    expect(s.ownerId).toBeNull();
    expect(s.notice).toMatchObject({ ownerId: "card-A" });
    expect(s.notice?.message).toMatch(/original kept/);
    await act(async () => {
      await useProjectStore.getState().selectDocument(d1);
    });
    await flushMicro();
    expect(editor().getHTML()).toBe(typed(" Switch."));
    expect(editor().view.dom.querySelector(".dc-rewrite-preview")).toBeNull();
    expect(isRewritePreviewActive()).toBe(false);
  });

  it("going Home (close project) while previewing saves the original and tells the card", async () => {
    const { d1 } = await setupProject();
    const view = render(<CenterEditor />);
    await flushMicro();
    showPreview();
    typeAtEnd(" Home.");
    await act(async () => {
      await useProjectStore.getState().closeProject();
    });
    view.unmount();
    await flushMicro();
    expect(await dbBody(d1)).toBe(typed(" Home."));
    // TipTap destroys the editor on a 1ms timer after unmount.
    await waitFor(() => {
      expect(useRewritePreviewStore.getState().notice?.ownerId).toBe("card-A");
    });
  });

  it("quit / window close flush while previewing saves the original; journal is clear", async () => {
    const { project, d1 } = await setupProject();
    render(<CenterEditor />);
    await flushMicro();
    showPreview();
    typeAtEnd(" Quit.");
    let result = "";
    await act(async () => {
      result = await flushPendingSavesWithTimeout();
    });
    await act(async () => {
      await editJournal.flushWrites();
    });
    expect(result).toBe("ok");
    expect(await dbBody(d1)).toBe(typed(" Quit."));
    expect(await editJournal.list(project.id)).toEqual([]);
  });

  it("crash recovery restores the writer's text and the original, never the Preview", async () => {
    const { project, d1 } = await setupProject();
    render(<CenterEditor />);
    await flushMicro();
    showPreview();
    // The DB write fails (the process "dies"): only the journal has the text.
    updateSpy.mockRejectedValue(new Error("disk gone"));
    typeAtEnd(" Crash.");
    await wait(700);
    await act(async () => {
      await editJournal.flushWrites();
    });
    cleanup();
    await flushMicro();
    expect(await dbBody(d1)).toBe(ORIGINAL);
    updateSpy.mockRestore();
    await act(async () => {
      await useProjectStore.getState().openProject(project.id);
    });
    await flushMicro();
    expect(await dbBody(d1)).toBe(typed(" Crash."));
    expect(await dbBody(d1)).not.toContain("PREVIEWTEXT");
  });
});
