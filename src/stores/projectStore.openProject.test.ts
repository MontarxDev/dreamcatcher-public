/** @vitest-environment happy-dom */
/** openProject / createProject / closeProject edge cases: last request wins. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { projectsApi } from "@/domain/projects/api";
import { registerManuscriptFlush } from "@/lib/flushPendingSaves";
import { isProjectNavigating, useProjectStore } from "@/stores/projectStore";

function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

beforeEach(() => {
  localStorage.clear();
  useProjectStore.setState({
    projects: [],
    documents: [],
    activeProjectId: null,
    activeDocumentId: null,
    liveWordCount: 0,
    unsavedBodies: {},
    localRevisions: {},
    savedRevisions: {},
    savingCounts: {},
    navInFlight: 0,
  });
});
afterEach(() => {
  registerManuscriptFlush(null);
  vi.restoreAllMocks();
});

describe("openProject races", () => {
  it("a slow earlier open can't override a later one (last request wins)", async () => {
    const a = await projectsApi.createProject("A");
    const b = await projectsApi.createProject("B");
    const realGet = projectsApi.getProject.bind(projectsApi);
    const gate = deferred<void>();
    vi.spyOn(projectsApi, "getProject").mockImplementation(async (id: string) => {
      if (id === a.id) await gate.promise;
      return realGet(id);
    });
    const openA = useProjectStore.getState().openProject(a.id);
    const openB = useProjectStore.getState().openProject(b.id);
    await openB;
    expect(useProjectStore.getState().activeProjectId).toBe(b.id);
    gate.resolve();
    await openA;
    expect(useProjectStore.getState().activeProjectId).toBe(b.id);
    expect(useProjectStore.getState().documents.every((d) => d.projectId === b.id)).toBe(true);
  });

  it("closing while an open is in flight stays closed", async () => {
    const a = await projectsApi.createProject("A");
    const realGet = projectsApi.getProject.bind(projectsApi);
    const gate = deferred<void>();
    vi.spyOn(projectsApi, "getProject").mockImplementation(async (id: string) => {
      await gate.promise;
      return realGet(id);
    });
    const openA = useProjectStore.getState().openProject(a.id);
    await useProjectStore.getState().closeProject();
    gate.resolve();
    await openA;
    expect(useProjectStore.getState().activeProjectId).toBeNull();
    expect(useProjectStore.getState().documents).toEqual([]);
  });

  it("an open requested while a close is still flushing wins", async () => {
    const a = await projectsApi.createProject("A");
    const gate = deferred<void>();
    let calls = 0;
    registerManuscriptFlush(async () => {
      calls += 1;
      if (calls === 1) await gate.promise; // close's flush is slow
      return true;
    });
    const closing = useProjectStore.getState().closeProject();
    const opening = useProjectStore.getState().openProject(a.id);
    await opening;
    gate.resolve();
    await closing;
    expect(useProjectStore.getState().activeProjectId).toBe(a.id);
  });

  it("switching projects resets the live word count", async () => {
    const a = await projectsApi.createProject("A");
    const b = await projectsApi.createProject("B");
    await useProjectStore.getState().openProject(a.id);
    useProjectStore.getState().setLiveWordCount(1234);
    await useProjectStore.getState().openProject(b.id);
    expect(useProjectStore.getState().liveWordCount).toBe(0);
    useProjectStore.getState().setLiveWordCount(55);
    await useProjectStore.getState().createProject("C");
    expect(useProjectStore.getState().liveWordCount).toBe(0);
  });

  it("an open that fails leaves the current project untouched and rejects", async () => {
    const a = await projectsApi.createProject("A");
    await useProjectStore.getState().openProject(a.id);
    vi.spyOn(projectsApi, "getProject").mockRejectedValueOnce(new Error("Project not found"));
    await expect(useProjectStore.getState().openProject("gone")).rejects.toThrow(
      "Project not found",
    );
    expect(useProjectStore.getState().activeProjectId).toBe(a.id);
  });
});

describe("deleteProject", () => {
  it("deleting the open project clears it and its word count", async () => {
    const a = await projectsApi.createProject("A");
    await useProjectStore.getState().openProject(a.id);
    useProjectStore.getState().setLiveWordCount(900);
    await useProjectStore.getState().deleteProject(a.id);
    const s = useProjectStore.getState();
    expect(s.activeProjectId).toBeNull();
    expect(s.documents).toEqual([]);
    expect(s.liveWordCount).toBe(0);
  });
});

describe("createProject races", () => {
  it("a create superseded by a later open is listed but not activated", async () => {
    const b = await projectsApi.createProject("B");
    const realCreate = projectsApi.createProject.bind(projectsApi);
    const gate = deferred<void>();
    vi.spyOn(projectsApi, "createProject").mockImplementation(async (name: string) => {
      await gate.promise;
      return realCreate(name);
    });
    const creating = useProjectStore.getState().createProject("New");
    await useProjectStore.getState().openProject(b.id);
    gate.resolve();
    const created = await creating;
    const s = useProjectStore.getState();
    expect(s.activeProjectId).toBe(b.id);
    expect(s.projects.some((p) => p.id === created.id)).toBe(true);
    expect(s.documents.every((d) => d.projectId === b.id)).toBe(true);
  });
});

describe("navInFlight (project mid-switch)", () => {
  it("counts opens / closes until they (and a superseded one) settle, even when one fails", async () => {
    const a = await projectsApi.createProject("A");
    const b = await projectsApi.createProject("B");
    const realGet = projectsApi.getProject.bind(projectsApi);
    const gate = deferred<void>();
    vi.spyOn(projectsApi, "getProject").mockImplementation(async (id: string) => {
      if (id === a.id) await gate.promise;
      if (id === "missing") throw new Error("gone");
      return realGet(id);
    });
    expect(isProjectNavigating()).toBe(false);
    const openA = useProjectStore.getState().openProject(a.id);
    expect(isProjectNavigating()).toBe(true);
    await useProjectStore.getState().openProject(b.id);
    // A (superseded) is still in flight.
    expect(isProjectNavigating()).toBe(true);
    gate.resolve();
    await openA;
    expect(isProjectNavigating()).toBe(false);
    await expect(useProjectStore.getState().openProject("missing")).rejects.toThrow("gone");
    expect(useProjectStore.getState().navInFlight).toBe(0);
    const closing = useProjectStore.getState().closeProject();
    expect(isProjectNavigating()).toBe(true);
    await closing;
    expect(isProjectNavigating()).toBe(false);
  });
});
