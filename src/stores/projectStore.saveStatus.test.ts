/** @vitest-environment happy-dom */
/**
 * R5 / M7: save status is per document and only reads "saved" when that
 * document has no pending, in-flight or failed edits.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { projectsApi } from "@/domain/projects/api";
import {
  selectActiveSaveStatus,
  selectOtherUnsavedDocuments,
  useProjectStore,
} from "@/stores/projectStore";
import { useToastStore } from "@/stores/toastStore";

async function setup() {
  const project = await projectsApi.createProject("Status");
  const a = await projectsApi.createDocument(project.id, "A", "document", null);
  const b = await projectsApi.createDocument(project.id, "B", "document", null);
  useProjectStore.setState({
    projects: [project],
    activeProjectId: project.id,
    documents: await projectsApi.listDocuments(project.id),
    activeDocumentId: a.id,
    unsavedBodies: {},
    localRevisions: {},
    savedRevisions: {},
    savingCounts: {},
  });
  return { a: a.id, b: b.id };
}

function gateNextWrite() {
  let release!: () => void;
  const gate = new Promise<void>((r) => (release = r));
  const real = projectsApi.updateDocumentBody.bind(projectsApi);
  vi.spyOn(projectsApi, "updateDocumentBody").mockImplementationOnce(
    async (id: string, body: string) => {
      await gate;
      return real(id, body);
    },
  );
  return () => release();
}

const status = (id: string) => useProjectStore.getState().saveStatusFor(id);

beforeEach(() => useToastStore.setState({ toasts: [] }));
afterEach(() => vi.restoreAllMocks());

describe("per-document save status (R5, M7)", () => {
  it("a save that finishes while newer typing is pending is not 'saved' (R5)", async () => {
    const { a } = await setup();
    const st = useProjectStore.getState();
    st.setDocumentBodyLocal(a, "<p>v1</p>");
    expect(status(a)).toBe("dirty");
    const release = gateNextWrite();
    const p = st.persistDocumentBody(a, "<p>v1</p>");
    expect(status(a)).toBe("saving");
    useProjectStore.getState().setDocumentBodyLocal(a, "<p>v2</p>");
    release();
    await p;
    expect(status(a)).toBe("dirty");
    await useProjectStore.getState().persistDocumentBody(a, "<p>v2</p>");
    expect(status(a)).toBe("saved");
  });

  it("the old document's save does not change the active document's status", async () => {
    const { a, b } = await setup();
    const st = useProjectStore.getState();
    st.setDocumentBodyLocal(a, "<p>A edit</p>");
    const release = gateNextWrite();
    const p = st.persistDocumentBody(a, "<p>A edit</p>");
    useProjectStore.setState({ activeDocumentId: b });
    useProjectStore.getState().setDocumentBodyLocal(b, "<p>B typing</p>");
    expect(selectActiveSaveStatus(useProjectStore.getState())).toBe("dirty");
    release();
    await p;
    // A finished saving; B still has unsaved typing.
    expect(status(a)).toBe("saved");
    expect(selectActiveSaveStatus(useProjectStore.getState())).toBe("dirty");
  });

  it("another document's success never hides a failed document", async () => {
    const { a, b } = await setup();
    vi.spyOn(projectsApi, "updateDocumentBody").mockRejectedValueOnce(
      new Error("disk full"),
    );
    const st = useProjectStore.getState();
    st.setDocumentBodyLocal(a, "<p>A unsaved</p>");
    expect(await st.persistDocumentBody(a, "<p>A unsaved</p>")).toBe(false);
    expect(status(a)).toBe("error");

    useProjectStore.setState({ activeDocumentId: b });
    useProjectStore.getState().setDocumentBodyLocal(b, "<p>B ok</p>");
    await useProjectStore.getState().persistDocumentBody(b, "<p>B ok</p>");
    const s = useProjectStore.getState();
    expect(selectActiveSaveStatus(s)).toBe("saved");
    expect(status(a)).toBe("error");
    expect(selectOtherUnsavedDocuments(s).map((d) => d.id)).toEqual([a]);
  });

  it("no active document reads 'saved'", async () => {
    await setup();
    useProjectStore.setState({ activeDocumentId: null });
    expect(selectActiveSaveStatus(useProjectStore.getState())).toBe("saved");
  });
});
