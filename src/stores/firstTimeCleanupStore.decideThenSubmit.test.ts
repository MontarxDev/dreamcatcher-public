/** @vitest-environment happy-dom */
import { beforeEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn(async (chapters: { docId: string }[]) => ({
  updated: chapters.length,
  failed: 0,
  added: 0,
  queued: 0,
}));
vi.mock("@/ai/canUseAi", () => ({ canUseAi: () => true }));
vi.mock("@/domain/cleanup/refreshBibleForChapters", () => ({
  refreshBibleForChapters: (c: { docId: string }[]) => refresh(c),
}));

import { projectsApi } from "@/domain/projects/api";
import { registerManuscriptFlush } from "@/lib/flushPendingSaves";
import { useFirstTimeCleanupStore } from "@/stores/firstTimeCleanupStore";
import { useProjectStore } from "@/stores/projectStore";

async function seed() {
  const project = await projectsApi.createProject("Decide then submit");
  const a = await projectsApi.createDocument(project.id, "A", "document", null);
  const b = await projectsApi.createDocument(project.id, "B", "document", null);
  await projectsApi.updateDocumentBody(a.id, "<p>a raw</p>");
  await projectsApi.updateDocumentBody(b.id, "<p>b raw</p>");
  useProjectStore.setState({
    activeProjectId: project.id,
    documents: await projectsApi.listDocuments(project.id),
    activeDocumentId: a.id,
  });
  useFirstTimeCleanupStore.setState({
    phase: "review",
    projectId: project.id,
    entries: [
      { docId: a.id, title: "A", beforeHtml: "<p>a raw</p>", afterHtml: "<p>a clean</p>", status: "pending" },
      { docId: b.id, title: "B", beforeHtml: "<p>b raw</p>", afterHtml: "<p>b clean</p>", status: "pending" },
    ],
  });
  return { a, b };
}

describe("cleanup review: decide all → Submit → confirm → apply (tester round, item 8)", () => {
  beforeEach(() => {
    registerManuscriptFlush(null);
    refresh.mockClear();
  });

  it("deciding the last chapter never writes or starts a Bible refresh on its own", async () => {
    const { a, b } = await seed();
    const s = useFirstTimeCleanupStore.getState();
    s.accept(a.id);
    s.skip(b.id);
    await new Promise((r) => setTimeout(r, 20));
    expect(useFirstTimeCleanupStore.getState().phase).toBe("review");
    expect(refresh).not.toHaveBeenCalled();
    expect((await projectsApi.getDocument(a.id)).body).toBe("<p>a raw</p>");
  });

  it("Accept-all / Skip-all only mark; Submit needs every chapter decided", async () => {
    const { a } = await seed();
    const s = useFirstTimeCleanupStore.getState();
    s.accept(a.id);
    s.submit();
    expect(useFirstTimeCleanupStore.getState().phase).toBe("review");
    s.acceptAllRemaining();
    expect(useFirstTimeCleanupStore.getState().phase).toBe("review");
    s.submit();
    expect(useFirstTimeCleanupStore.getState().phase).toBe("confirm");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("you can change your mind before submitting", async () => {
    const { a } = await seed();
    const s = useFirstTimeCleanupStore.getState();
    s.accept(a.id);
    s.undecide(a.id);
    expect(useFirstTimeCleanupStore.getState().entries[0]!.status).toBe("pending");
  });

  it("only the confirmed apply writes, then refreshes the Bible from the accepted chapters only", async () => {
    const { a, b } = await seed();
    const s = useFirstTimeCleanupStore.getState();
    s.accept(a.id);
    s.skip(b.id);
    s.submit();
    await useFirstTimeCleanupStore.getState().finishReview();
    expect((await projectsApi.getDocument(a.id)).body).toBe("<p>a clean</p>");
    expect((await projectsApi.getDocument(b.id)).body).toBe("<p>b raw</p>");
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refresh.mock.calls[0]![0].map((c) => c.docId)).toEqual([a.id]);
    expect(useFirstTimeCleanupStore.getState().phase).toBe("idle");
  });

  it("closing the review writes nothing", async () => {
    const { a } = await seed();
    useFirstTimeCleanupStore.getState().accept(a.id);
    useFirstTimeCleanupStore.getState().discard();
    expect(useFirstTimeCleanupStore.getState().phase).toBe("idle");
    expect((await projectsApi.getDocument(a.id)).body).toBe("<p>a raw</p>");
    expect(refresh).not.toHaveBeenCalled();
  });
});
