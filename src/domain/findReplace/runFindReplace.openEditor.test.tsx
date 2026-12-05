/** @vitest-environment happy-dom */
/**
 * R4: Find & Replace applies to the open chapter through an editor
 * transaction, so typing that lands while F&R is saving composes with the
 * replacement instead of undoing it (or vanishing from the editor).
 */
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/editor/useIdleBibleSync", () => ({
  useIdleBibleSync: () => () => {},
}));

import { CenterEditor } from "@/components/editor/CenterEditor";
import { projectsApi } from "@/domain/projects/api";
import {
  applySelectedFindReplace,
  searchActiveProject,
} from "@/domain/findReplace/runFindReplace";
import { useBibleStore } from "@/stores/bibleStore";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { getActiveEditor, registerActiveEditor } from "@/lib/editorRegistry";
import { flushAllPendingSaves } from "@/lib/flushPendingSaves";
import { useProjectStore } from "@/stores/projectStore";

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

function typeAtEnd(text: string) {
  act(() => {
    const ed = editor();
    const end = ed.state.doc.content.size - 1;
    ed.chain().insertContentAt(end, text).run();
  });
}

async function setup(body = "<p>Alice met Bob at the gate.</p>") {
  const project = await projectsApi.createProject("FR open editor");
  const d1 = await projectsApi.createDocument(project.id, "One", "document", null);
  await projectsApi.updateDocumentBody(d1.id, body);
  const d2 = await projectsApi.createDocument(project.id, "Two", "document", null);
  await projectsApi.updateDocumentBody(d2.id, "<p>Bob waits in two.</p>");
  useProjectStore.setState({
    projects: [project],
    activeProjectId: project.id,
    documents: await projectsApi.listDocuments(project.id),
    activeDocumentId: d1.id,
  });
  await useBibleStore.getState().loadForProject(project.id);
  render(<CenterEditor />);
  await flushMicro();
  return { d1: d1.id, d2: d2.id };
}

const FIND = { query: "Bob", caseSensitive: true, wholeWord: true, useRegex: false };

function search() {
  return searchActiveProject({ ...FIND, includeBible: false, includeTitles: false })
    .matches;
}

async function dbBody(id: string) {
  return (await projectsApi.getDocument(id)).body;
}

/** Hold the next DB body write until `release()` is called. */
function gateNextWrite() {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const real = projectsApi.updateDocumentBody.bind(projectsApi);
  const spy = vi.spyOn(projectsApi, "updateDocumentBody");
  spy.mockImplementationOnce(async (id: string, body: string) => {
    await gate;
    return real(id, body);
  });
  return () => release();
}

beforeEach(() => {
  vi.useRealTimers();
});
afterEach(async () => {
  cleanup();
  await flushMicro();
  vi.restoreAllMocks();
});

describe("Find & Replace in the open chapter (R4)", () => {
  it("typing while F&R's save is in flight keeps both the replacement and the typing", async () => {
    const { d1, d2 } = await setup();
    const matches = search();
    expect(matches.length).toBe(2);

    const release = gateNextWrite();
    let applied!: Promise<unknown>;
    await act(async () => {
      applied = applySelectedFindReplace(matches, "Carol", FIND);
      await Promise.resolve();
    });
    await flushMicro();
    typeAtEnd(" Later.");
    release();
    await act(async () => {
      await applied;
    });
    await act(async () => {
      await flushAllPendingSaves();
    });
    await flushMicro();

    const text = editor().getText();
    expect(text).toContain("Alice met Carol at the gate.");
    expect(text).toContain("Later.");
    // Another keystroke must not resurrect or drop anything.
    typeAtEnd("!");
    await act(async () => {
      await flushAllPendingSaves();
    });
    const saved = await dbBody(d1);
    expect(saved).toContain("Carol");
    expect(saved).not.toContain("Bob");
    expect(saved).toContain("Later.!");
    expect(await dbBody(d2)).toBe("<p>Carol waits in two.</p>");
  });

  it("typing while F&R flushes an earlier edit cannot undo the replacement", async () => {
    const { d1 } = await setup();
    // An unsaved edit before F&R starts.
    typeAtEnd(" One.");
    const matches = search();
    const release = gateNextWrite(); // holds F&R's pre-flush of " One."
    let applied!: Promise<unknown>;
    await act(async () => {
      applied = applySelectedFindReplace(matches, "Carol", FIND);
      await Promise.resolve();
    });
    typeAtEnd(" Two.");
    release();
    await act(async () => {
      await applied;
    });
    // Let any pending autosave timer run.
    await act(async () => {
      await new Promise((r) => setTimeout(r, 700));
    });
    await act(async () => {
      await flushAllPendingSaves();
    });
    const saved = await dbBody(d1);
    expect(saved).toContain("Alice met Carol at the gate.");
    expect(saved).toContain("One.");
    expect(saved).toContain("Two.");
    expect(editor().getText()).toContain("Carol");
    expect(editor().getText()).toContain("Two.");
  });

  it("the replacement is a normal edit: cursor outside the changed text is kept", async () => {
    await setup("<p>First Bob here.</p><p>Second paragraph stays.</p>");
    act(() => {
      editor().commands.setTextSelection(editor().state.doc.content.size - 3);
    });
    const before = editor().state.selection.from;
    await act(async () => {
      await applySelectedFindReplace(search(), "Carolyn", FIND);
    });
    // Paragraph 2 is untouched; the caret moved only by the length delta.
    expect(editor().state.selection.from).toBe(before + "Carolyn".length - "Bob".length);
  });

  it("the replacement is its own undo step (M6)", async () => {
    await setup();
    typeAtEnd(" Typed.");
    await act(async () => {
      await applySelectedFindReplace(search(), "Carol", FIND);
    });
    expect(editor().getText()).toContain("Carol");
    act(() => {
      editor().commands.undo();
    });
    const text = editor().getText();
    expect(text).toContain("Alice met Bob");
    expect(text).toContain("Typed.");
  });

  it("appliedCount leaves out matches that went stale (M5)", async () => {
    const { d2 } = await setup();
    const matches = search();
    expect(matches).toHaveLength(2);
    // Chapter Two changed since the search: its "Bob" is gone.
    useProjectStore.getState().setDocumentBodyLocal(d2, "<p>Rob waits in two.</p>");
    let result!: Awaited<ReturnType<typeof applySelectedFindReplace>>;
    await act(async () => {
      result = await applySelectedFindReplace(matches, "Carol", FIND);
    });
    expect(result.appliedCount).toBe(1);
    expect(result.documentsPatched).toBe(1);
  });
});

describe("Find & Replace never writes into another chapter's editor (I6)", () => {
  it("an editor still showing the previous chapter is left alone", async () => {
    const project = await projectsApi.createProject("FR stale editor");
    const d1 = await projectsApi.createDocument(project.id, "One", "document", null);
    await projectsApi.updateDocumentBody(d1.id, "<p>Bob one.</p>");
    const d2 = await projectsApi.createDocument(project.id, "Two", "document", null);
    await projectsApi.updateDocumentBody(d2.id, "<p>Bob two.</p>");
    useProjectStore.setState({
      projects: [project],
      activeProjectId: project.id,
      documents: await projectsApi.listDocuments(project.id),
      // Store already switched to Two; the mounted editor still shows One.
      activeDocumentId: d2.id,
    });
    const ed = new Editor({
      element: document.createElement("div"),
      extensions: [StarterKit],
      content: "<p>Bob one.</p>",
    });
    registerActiveEditor(ed as never, d1.id);
    try {
      const onlyTwo = search().filter(
        (m) => m.source.kind === "document" && m.source.documentId === d2.id,
      );
      expect(onlyTwo).toHaveLength(1);
      await applySelectedFindReplace(onlyTwo, "Carol", FIND);
      expect(ed.getHTML()).toBe("<p>Bob one.</p>");
      expect(await dbBody(d2.id)).toBe("<p>Carol two.</p>");
      expect(await dbBody(d1.id)).toBe("<p>Bob one.</p>");
    } finally {
      registerActiveEditor(null);
      ed.destroy();
    }
  });
});

