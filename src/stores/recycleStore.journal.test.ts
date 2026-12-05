/** @vitest-environment happy-dom */
/** Permanently deleting a project/chapter also drops its crash-recovery journal. */
import { beforeEach, describe, expect, it } from "vitest";
import { projectsApi } from "@/domain/projects/api";
import { editJournal } from "@/lib/editJournal";
import { useProjectStore } from "@/stores/projectStore";
import { useRecycleStore } from "@/stores/recycleStore";

function journalEntry(projectId: string, docId: string) {
  localStorage.setItem(
    `dc.journal.v1.${projectId}.${docId}`,
    JSON.stringify({ v: 1, projectId, docId, rev: 1, writtenAt: 1, baseHash: "", body: "<p>x</p>" }),
  );
}

beforeEach(() => {
  localStorage.clear();
  useProjectStore.setState({ activeProjectId: null, documents: [], projects: [] });
});

describe("purge clears the journal", () => {
  it("purging a project (not open) drops all its journal entries", async () => {
    const p = await projectsApi.createProject("Gone");
    const d = await projectsApi.createDocument(p.id, "A", "document", null);
    journalEntry(p.id, d.id);
    await projectsApi.deleteProject(p.id);
    await useRecycleStore.getState().emptyBin();
    expect(await editJournal.list(p.id)).toEqual([]);
  });

  it("purging a chapter of a project that isn't open drops its entry", async () => {
    const p = await projectsApi.createProject("Other");
    const d = await projectsApi.createDocument(p.id, "A", "document", null);
    journalEntry(p.id, d.id);
    useProjectStore.setState({ activeProjectId: "someone-else" });
    await projectsApi.deleteDocument(d.id);
    await useRecycleStore.getState().emptyBin();
    expect(await editJournal.list(p.id)).toEqual([]);
  });
});
