/** @vitest-environment happy-dom */
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("@/lib/navigationHistory", () => ({ openEditorWithHistory: vi.fn() }));
import { openEditorWithHistory } from "@/lib/navigationHistory";
import { LAST_SESSION_KEY, restoreLastSession, trackLastSession } from "@/lib/lastSession";
import { useProjectStore } from "@/stores/projectStore";
import { useShellStore } from "@/stores/shellStore";

describe("reload reopens the last project (QA r4)", () => {
  beforeEach(() => {
    sessionStorage.clear();
    useProjectStore.setState({ activeProjectId: null, activeDocumentId: null, projects: [], documents: [] } as never);
    useShellStore.setState({ view: "home" } as never);
  });

  it("remembers the open project + chapter and forgets on Home", () => {
    const stop = trackLastSession();
    useProjectStore.setState({ activeProjectId: "p1", activeDocumentId: "d2" } as never);
    useShellStore.setState({ view: "editor" } as never);
    expect(JSON.parse(sessionStorage.getItem(LAST_SESSION_KEY)!)).toMatchObject({ projectId: "p1", documentId: "d2" });
    useShellStore.setState({ view: "home" } as never);
    expect(sessionStorage.getItem(LAST_SESSION_KEY)).toBeNull();
    stop();
  });

  it("restores project, chapter and editor after reload", async () => {
    sessionStorage.setItem(LAST_SESSION_KEY, JSON.stringify({ projectId: "p1", documentId: "d2", view: "editor" }));
    const openProject = vi.fn(async () => {
      useProjectStore.setState({ activeProjectId: "p1", documents: [{ id: "d1" }, { id: "d2" }] } as never);
    });
    const selectDocument = vi.fn(async () => undefined);
    useProjectStore.setState({ projects: [{ id: "p1" }], openProject, selectDocument } as never);
    expect(await restoreLastSession()).toBe(true);
    expect(openProject).toHaveBeenCalledWith("p1");
    expect(selectDocument).toHaveBeenCalledWith("d2");
    expect(openEditorWithHistory).toHaveBeenCalledWith("p1");
  });

  it("ignores a remembered project that no longer exists", async () => {
    sessionStorage.setItem(LAST_SESSION_KEY, JSON.stringify({ projectId: "gone", documentId: null, view: "editor" }));
    const openProject = vi.fn();
    useProjectStore.setState({ projects: [{ id: "p1" }], openProject } as never);
    expect(await restoreLastSession()).toBe(false);
    expect(openProject).not.toHaveBeenCalled();
  });
});
