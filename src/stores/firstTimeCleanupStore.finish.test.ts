/** @vitest-environment happy-dom */
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/ai/canUseAi", () => ({ canUseAi: () => false }));

import { projectsApi } from "@/domain/projects/api";
import { registerManuscriptFlush } from "@/lib/flushPendingSaves";
import { useFirstTimeCleanupStore } from "@/stores/firstTimeCleanupStore";
import { useProjectStore } from "@/stores/projectStore";

describe("firstTimeCleanup finishReview never overwrites newer user text", () => {
  beforeEach(() => {
    registerManuscriptFlush(null);
  });

  it("flushes pending edits first and skips chapters edited since the scan", async () => {
    const project = await projectsApi.createProject("Cleanup finish");
    const a = await projectsApi.createDocument(project.id, "A", "document", null);
    const b = await projectsApi.createDocument(project.id, "B", "document", null);
    await projectsApi.updateDocumentBody(a.id, "<p>a raw</p>");
    await projectsApi.updateDocumentBody(b.id, "<p>b raw</p>");
    useProjectStore.setState({
      activeProjectId: project.id,
      documents: await projectsApi.listDocuments(project.id),
      activeDocumentId: a.id,
    });

    // The open chapter has an unsaved edit that the flush must write first.
    const flush = vi.fn(async () => {
      await projectsApi.updateDocumentBody(a.id, "<p>a raw plus user edit</p>");
    });
    registerManuscriptFlush(flush);

    useFirstTimeCleanupStore.setState({
      phase: "review",
      projectId: project.id,
      entries: [
        { docId: a.id, title: "A", beforeHtml: "<p>a raw</p>", afterHtml: "<p>a clean</p>", status: "accepted" },
        { docId: b.id, title: "B", beforeHtml: "<p>b raw</p>", afterHtml: "<p>b clean</p>", status: "accepted" },
      ],
    });

    await useFirstTimeCleanupStore.getState().finishReview();

    expect(flush).toHaveBeenCalled();
    expect((await projectsApi.getDocument(a.id)).body).toBe(
      "<p>a raw plus user edit</p>",
    );
    expect((await projectsApi.getDocument(b.id)).body).toBe("<p>b clean</p>");
  });
});
