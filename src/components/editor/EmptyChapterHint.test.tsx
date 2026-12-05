/** @vitest-environment happy-dom */
/**
 * Design #9: the first, still-empty chapter invites "Start writing, or import
 * a manuscript" and offers the import; the hint goes away once there is text
 * or a second chapter, and it never claims to fill the current chapter.
 */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/editor/useIdleBibleSync", () => ({
  useIdleBibleSync: () => () => {},
}));
const importFileWithToasts = vi.fn(async (_f: File) => true);
vi.mock("@/lib/importManuscriptFile", () => ({
  importFileWithToasts: (f: File) => importFileWithToasts(f),
}));

import { CenterEditor } from "@/components/editor/CenterEditor";
import { FIRST_CHAPTER_PLACEHOLDER, OTHER_CHAPTER_PLACEHOLDER } from "@/components/editor/emptyChapterCopy";
import { projectsApi } from "@/domain/projects/api";
import { bibleApi } from "@/domain/bible/api";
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

async function setup(bodies: string[]) {
  void bibleApi;
  const project = await projectsApi.createProject("Hint test");
  // createProject seeds one empty "Untitled" chapter; reuse it as chapter 1.
  const seeded = await projectsApi.listDocuments(project.id);
  const ids: string[] = [seeded[0].id];
  if (bodies[0]) await projectsApi.updateDocumentBody(seeded[0].id, bodies[0]);
  for (let i = 1; i < bodies.length; i++) {
    const d = await projectsApi.createDocument(project.id, `Ch ${i + 1}`, "document", null);
    if (bodies[i]) await projectsApi.updateDocumentBody(d.id, bodies[i]);
    ids.push(d.id);
  }
  const documents = await projectsApi.listDocuments(project.id);
  useProjectStore.setState({
    projects: [project],
    activeProjectId: project.id,
    documents,
    activeDocumentId: ids[0],
  });
  await useBibleStore.getState().loadForProject(project.id);
  return ids;
}

function placeholder(): string | null {
  return document.querySelector(".tiptap p.is-editor-empty")?.getAttribute("data-placeholder") ?? null;
}

beforeEach(() => importFileWithToasts.mockClear());
afterEach(async () => {
  cleanup();
  await flushMicro();
});

describe("First-chapter empty state (design #9)", () => {
  it("empty only-chapter: placeholder invites writing or importing, and the import button shows", async () => {
    await setup([""]);
    render(<CenterEditor />);
    await flushMicro();
    expect(placeholder()).toBe(FIRST_CHAPTER_PLACEHOLDER);
    expect(FIRST_CHAPTER_PLACEHOLDER).toBe("Start writing, or import a manuscript");
    expect(screen.getByTestId("empty-chapter-hint")).toBeTruthy();
    expect(screen.getByRole("button", { name: /Import a manuscript/ })).toBeTruthy();
    // Honest about what import does.
    expect(screen.getByTestId("empty-chapter-hint").textContent).toMatch(/new project/i);
  });

  it("choosing a file runs the import with that file", async () => {
    await setup([""]);
    render(<CenterEditor />);
    await flushMicro();
    const input = screen.getByLabelText("Import a manuscript file") as HTMLInputElement;
    const file = new File(["hello"], "novel.txt", { type: "text/plain" });
    await act(async () => {
      fireEvent.change(input, { target: { files: [file] } });
    });
    expect(importFileWithToasts).toHaveBeenCalledTimes(1);
    expect(importFileWithToasts.mock.calls[0][0].name).toBe("novel.txt");
  });

  it("the hint disappears as soon as there is text", async () => {
    await setup([""]);
    render(<CenterEditor />);
    await flushMicro();
    act(() => {
      getActiveEditor()!.commands.insertContent("Once upon");
    });
    await flushMicro();
    expect(screen.queryByTestId("empty-chapter-hint")).toBeNull();
  });

  it("a chapter that already has text never shows it", async () => {
    await setup(["<p>Already written.</p>"]);
    render(<CenterEditor />);
    await flushMicro();
    expect(screen.queryByTestId("empty-chapter-hint")).toBeNull();
  });

  it("with two chapters an empty one gets the plain placeholder and no import hint", async () => {
    await setup(["", "<p>Other</p>"]);
    render(<CenterEditor />);
    await flushMicro();
    expect(screen.queryByTestId("empty-chapter-hint")).toBeNull();
    expect(placeholder()).toBe(OTHER_CHAPTER_PLACEHOLDER);
  });
});
