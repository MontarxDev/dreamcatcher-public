/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/ai/canUseAi", () => ({ canUseAi: () => false }));

import { projectsApi } from "@/domain/projects/api";
import { registerManuscriptFlush } from "@/lib/flushPendingSaves";
import { useFirstTimeCleanupStore } from "@/stores/firstTimeCleanupStore";
import { useProjectStore } from "@/stores/projectStore";
import { useRecycleStore } from "@/stores/recycleStore";
import { useToastStore } from "@/stores/toastStore";

async function setup() {
  const project = await projectsApi.createProject("Reload merge");
  const a = await projectsApi.createDocument(project.id, "A", "document", null);
  await projectsApi.updateDocumentBody(a.id, "<p>a old</p>");
  const b = await projectsApi.createDocument(project.id, "B", "document", null);
  await projectsApi.updateDocumentBody(b.id, "<p>b old</p>");
  useProjectStore.setState({
    projects: [project],
    activeProjectId: project.id,
    documents: await projectsApi.listDocuments(project.id),
    activeDocumentId: a.id,
    unsavedBodies: {},
    savingCounts: {},
  });
  return { project, a: a.id, b: b.id };
}

const storeBody = (id: string) =>
  useProjectStore.getState().documents.find((d) => d.id === id)?.body;
const dbBody = async (id: string) => (await projectsApi.getDocument(id)).body;

beforeEach(() => {
  registerManuscriptFlush(null);
  useToastStore.setState({ toasts: [] });
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("reload-from-DB paths preserve unsaved text (R1)", () => {
  it("reorder after a failed save keeps the unsaved body; retry then writes it", async () => {
    const { a, b } = await setup();
    vi.spyOn(projectsApi, "updateDocumentBody").mockRejectedValueOnce(
      new Error("disk full"),
    );
    const s = useProjectStore.getState();
    s.setDocumentBodyLocal(a, "<p>a new</p>");
    expect(await s.persistDocumentBody(a, "<p>a new</p>")).toBe(false);

    await useProjectStore.getState().reorderDocuments([b, a]);
    expect(storeBody(a)).toBe("<p>a new</p>");
    const order = useProjectStore.getState().documents.map((d) => d.id);
    expect(order.indexOf(b)).toBeLessThan(order.indexOf(a));

    expect(await useProjectStore.getState().retryUnsavedBodies()).toBe(true);
    expect(await dbBody(a)).toBe("<p>a new</p>");
    expect(storeBody(a)).toBe("<p>a new</p>");
    expect(useProjectStore.getState().saveStatusFor(a)).toBe("saved");
  });

  it("a relist landing while a save is in flight keeps the local body", async () => {
    const { a, b } = await setup();
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const real = projectsApi.updateDocumentBody.bind(projectsApi);
    vi.spyOn(projectsApi, "updateDocumentBody").mockImplementationOnce(
      async (id: string, body: string) => {
        await gate;
        return real(id, body);
      },
    );
    const s = useProjectStore.getState();
    s.setDocumentBodyLocal(a, "<p>a typed</p>");
    const saving = s.persistDocumentBody(a, "<p>a typed</p>");
    // Reorder returns the pre-save DB body for A.
    await useProjectStore.getState().reorderDocuments([b, a]);
    expect(storeBody(a)).toBe("<p>a typed</p>");
    release();
    await saving;
    expect(storeBody(a)).toBe("<p>a typed</p>");
    expect(await dbBody(a)).toBe("<p>a typed</p>");
  });

  it("save success adopts the saved body unless a newer local edit happened (revision, not text diff)", async () => {
    const { a } = await setup();
    const s = useProjectStore.getState();
    s.setDocumentBodyLocal(a, "<p>a v1</p>");
    // Some stale writer puts an older body in the store without a local edit.
    useProjectStore.setState((st) => ({
      documents: st.documents.map((d) =>
        d.id === a ? { ...d, body: "<p>a old</p>" } : d,
      ),
    }));
    await useProjectStore.getState().persistDocumentBody(a, "<p>a v1</p>");
    expect(storeBody(a)).toBe("<p>a v1</p>");
  });

  it("recycle restore keeps unsaved text of other docs", async () => {
    const { a, b } = await setup();
    await projectsApi.deleteDocument(b);
    vi.spyOn(projectsApi, "updateDocumentBody").mockRejectedValueOnce(
      new Error("disk full"),
    );
    const s = useProjectStore.getState();
    s.setDocumentBodyLocal(a, "<p>a unsaved</p>");
    await s.persistDocumentBody(a, "<p>a unsaved</p>");

    await useRecycleStore.getState().restoreRow({
      id: `document:${b}`,
      kind: "document",
      title: "B",
      deletedAt: new Date().toISOString(),
      refId: b,
    });
    expect(storeBody(a)).toBe("<p>a unsaved</p>");
    expect(storeBody(b)).toBe("<p>b old</p>");
  });

  it("Cleanup's final refresh keeps unsaved text and skips chapters with unsaved text", async () => {
    const { project, a, b } = await setup();
    const real = projectsApi.updateDocumentBody.bind(projectsApi);
    vi.spyOn(projectsApi, "updateDocumentBody").mockRejectedValueOnce(
      new Error("disk full"),
    );
    const s = useProjectStore.getState();
    s.setDocumentBodyLocal(a, "<p>a unsaved</p>");
    await s.persistDocumentBody(a, "<p>a unsaved</p>");

    useFirstTimeCleanupStore.setState({
      phase: "review",
      projectId: project.id,
      entries: [
        { docId: a, title: "A", beforeHtml: "<p>a old</p>", afterHtml: "<p>a clean</p>", status: "accepted" },
        { docId: b, title: "B", beforeHtml: "<p>b old</p>", afterHtml: "<p>b clean</p>", status: "accepted" },
      ],
    });
    // Make the retry flush fail too so A stays unsaved during cleanup.
    vi.spyOn(projectsApi, "updateDocumentBody").mockImplementation(
      async (id: string, body: string) => {
        if (id === a) throw new Error("disk full");
        return real(id, body);
      },
    );
    await useFirstTimeCleanupStore.getState().finishReview();
    expect(storeBody(a)).toBe("<p>a unsaved</p>");
    expect(await dbBody(a)).toBe("<p>a old</p>");
    expect(storeBody(b)).toBe("<p>b clean</p>");
  });
});

describe("purged documents drop their retry entries (R3)", () => {
  it("emptying the bin with one doc clears its unsaved entry and the error status", async () => {
    const { a } = await setup();
    vi.spyOn(projectsApi, "updateDocumentBody").mockRejectedValueOnce(
      new Error("disk full"),
    );
    const s = useProjectStore.getState();
    s.setDocumentBodyLocal(a, "<p>a unsaved</p>");
    await s.persistDocumentBody(a, "<p>a unsaved</p>");
    expect(useProjectStore.getState().saveStatusFor(a)).toBe("error");

    await projectsApi.deleteDocument(a);
    await useRecycleStore.getState().emptyBin();
    expect(useProjectStore.getState().unsavedBodies).toEqual({});
    expect(useProjectStore.getState().saveStatusFor(a)).toBe("saved");
  });

  it("emptying the bin clears retry entries of purged docs", async () => {
    const { a, b } = await setup();
    vi.spyOn(projectsApi, "updateDocumentBody").mockRejectedValue(
      new Error("disk full"),
    );
    const s = useProjectStore.getState();
    s.setDocumentBodyLocal(a, "<p>a unsaved</p>");
    await s.persistDocumentBody(a, "<p>a unsaved</p>");
    s.setDocumentBodyLocal(b, "<p>b unsaved</p>");
    await s.persistDocumentBody(b, "<p>b unsaved</p>");
    await projectsApi.deleteDocument(a);
    await useRecycleStore.getState().emptyBin();
    expect(Object.keys(useProjectStore.getState().unsavedBodies)).toEqual([b]);
    expect(useProjectStore.getState().saveStatusFor(b)).toBe("error");
  });

  it("a retry that hits 'not found' drops the entry instead of failing forever", async () => {
    const { a } = await setup();
    vi.spyOn(projectsApi, "updateDocumentBody").mockRejectedValueOnce(
      new Error("disk full"),
    );
    const s = useProjectStore.getState();
    s.setDocumentBodyLocal(a, "<p>a unsaved</p>");
    await s.persistDocumentBody(a, "<p>a unsaved</p>");
    await projectsApi.deleteDocument(a);
    await projectsApi.purgeDocument(a);
    expect(await useProjectStore.getState().retryUnsavedBodies()).toBe(true);
    expect(useProjectStore.getState().unsavedBodies).toEqual({});
    expect(useProjectStore.getState().saveStatusFor(a)).toBe("saved");
  });
});

describe("reopening a project keeps failed-save text (R1)", () => {
  it("openProject overlays unsaved bodies onto the DB list", async () => {
    const { project, a } = await setup();
    vi.spyOn(projectsApi, "updateDocumentBody").mockRejectedValue(
      new Error("disk full"),
    );
    const s = useProjectStore.getState();
    s.setDocumentBodyLocal(a, "<p>a unsaved</p>");
    await s.persistDocumentBody(a, "<p>a unsaved</p>");
    await useProjectStore.getState().closeProject();
    await useProjectStore.getState().openProject(project.id);
    expect(storeBody(a)).toBe("<p>a unsaved</p>");
    expect(useProjectStore.getState().saveStatusFor(a)).toBe("error");
  });
});
