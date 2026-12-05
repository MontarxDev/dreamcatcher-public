/** @vitest-environment happy-dom */
/** Crash-recovery journal wiring in projectStore (write / clear / restore). */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { projectsApi } from "@/domain/projects/api";
import { bodyHash, editJournal, type JournalEntry } from "@/lib/editJournal";
import { useProjectStore } from "@/stores/projectStore";
import { useToastStore } from "@/stores/toastStore";

async function setup() {
  const project = await projectsApi.createProject("Journal");
  const a = await projectsApi.createDocument(project.id, "Alpha", "document", null);
  await projectsApi.updateDocumentBody(a.id, "<p>db a</p>");
  const b = await projectsApi.createDocument(project.id, "Beta", "document", null);
  await projectsApi.updateDocumentBody(b.id, "<p>db b</p>");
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
  return { project, a: a.id, b: b.id };
}

const journaled = async (projectId: string) => editJournal.list(projectId);
const dbBody = async (id: string) => (await projectsApi.getDocument(id)).body;
const storeBody = (id: string) =>
  useProjectStore.getState().documents.find((d) => d.id === id)?.body;
const toasts = () => useToastStore.getState().toasts;

function writeStaleEntry(e: Partial<JournalEntry> & { projectId: string; docId: string }) {
  const entry: JournalEntry = {
    v: 1,
    rev: 99,
    writtenAt: Date.now(),
    baseHash: "",
    body: "<p>journal</p>",
    ...e,
  };
  localStorage.setItem(`dc.journal.v1.${e.projectId}.${e.docId}`, JSON.stringify(entry));
}

beforeEach(() => {
  localStorage.clear();
  useToastStore.setState({ toasts: [] });
});
afterEach(() => vi.restoreAllMocks());

describe("journal write / clear", () => {
  it("a local edit is journaled; a confirmed save clears it", async () => {
    const { project, a } = await setup();
    useProjectStore.getState().setDocumentBodyLocal(a, "<p>typed</p>");
    await editJournal.flushWrites();
    expect((await journaled(project.id)).map((e) => e.body)).toEqual(["<p>typed</p>"]);
    await useProjectStore.getState().persistDocumentBody(a, "<p>typed</p>");
    expect(await journaled(project.id)).toEqual([]);
  });

  it("a failed save keeps the journal entry", async () => {
    const { project, a } = await setup();
    vi.spyOn(projectsApi, "updateDocumentBody").mockRejectedValueOnce(new Error("disk"));
    useProjectStore.getState().setDocumentBodyLocal(a, "<p>typed</p>");
    await useProjectStore.getState().persistDocumentBody(a, "<p>typed</p>");
    await editJournal.flushWrites();
    expect((await journaled(project.id)).map((e) => e.body)).toEqual(["<p>typed</p>"]);
  });
});

describe("journal restore on project open", () => {
  it("restores text newer than the DB, saves it and says so", async () => {
    const { project, a } = await setup();
    await useProjectStore.getState().closeProject();
    writeStaleEntry({
      projectId: project.id,
      docId: a,
      baseHash: bodyHash("<p>db a</p>"),
      body: "<p>recovered words</p>",
    });
    await useProjectStore.getState().openProject(project.id);
    expect(storeBody(a)).toBe("<p>recovered words</p>");
    expect(await dbBody(a)).toBe("<p>recovered words</p>");
    expect(toasts().some((t) => /Recovered unsaved text/.test(t.message))).toBe(true);
    expect(await journaled(project.id)).toEqual([]);
    expect(useProjectStore.getState().saveStatusFor(a)).toBe("saved");
  });

  it("discards an entry the DB already has, silently", async () => {
    const { project, a } = await setup();
    await useProjectStore.getState().closeProject();
    writeStaleEntry({ projectId: project.id, docId: a, body: "<p>db a</p>" });
    await useProjectStore.getState().openProject(project.id);
    expect(storeBody(a)).toBe("<p>db a</p>");
    expect(toasts()).toEqual([]);
    expect(await journaled(project.id)).toEqual([]);
  });

  it("asks before replacing a DB body that changed after the journal was written", async () => {
    const { project, b } = await setup();
    await useProjectStore.getState().closeProject();
    writeStaleEntry({
      projectId: project.id,
      docId: b,
      writtenAt: Date.parse("2000-01-01T00:00:00Z"),
      baseHash: bodyHash("<p>something else</p>"),
      body: "<p>older journal</p>",
    });
    await useProjectStore.getState().openProject(project.id);
    expect(storeBody(b)).toBe("<p>db b</p>");
    const t = toasts().find((x) => x.action?.label === "Restore");
    expect(t?.message).toMatch(/Beta/);
    t!.action!.onClick();
    await vi.waitFor(async () => expect(await dbBody(b)).toBe("<p>older journal</p>"));
    expect(storeBody(b)).toBe("<p>older journal</p>");
  });

  it("drops the entry of a document that no longer exists", async () => {
    const { project } = await setup();
    writeStaleEntry({ projectId: project.id, docId: "gone-doc", body: "<p>x</p>" });
    await useProjectStore.getState().openProject(project.id);
    expect(await journaled(project.id)).toEqual([]);
  });
});

describe("recovered text that isn't restored right away is never lost (C1)", () => {
  async function askFor(b: string, projectId: string) {
    writeStaleEntry({
      projectId,
      docId: b,
      writtenAt: Date.parse("2000-01-01T00:00:00Z"),
      baseHash: bodyHash("<p>something else</p>"),
      body: "<p>older journal</p>",
    });
  }

  it("an ignored 'Restore?' survives typing + saving that chapter and is asked again", async () => {
    const { project, b } = await setup();
    await useProjectStore.getState().closeProject();
    await askFor(b, project.id);
    await useProjectStore.getState().openProject(project.id);
    expect(toasts().some((t) => t.action?.label === "Restore")).toBe(true);
    // Ignore the toast; edit and save the chapter.
    useToastStore.setState({ toasts: [] });
    useProjectStore.getState().setDocumentBodyLocal(b, "<p>new words</p>");
    await editJournal.flushWrites();
    await useProjectStore.getState().persistDocumentBody(b, "<p>new words</p>");
    const left = await journaled(project.id);
    expect(left.map((e) => e.body)).toEqual(["<p>older journal</p>"]);
    expect(left[0]!.held).toBe(true);
    // Next open asks again; Restore puts it back.
    await useProjectStore.getState().closeProject();
    await useProjectStore.getState().openProject(project.id);
    const t = toasts().find((x) => x.action?.label === "Restore");
    expect(t?.message).toMatch(/Beta/);
    t!.action!.onClick();
    await vi.waitFor(async () => expect(await dbBody(b)).toBe("<p>older journal</p>"));
    await vi.waitFor(async () => expect(await journaled(project.id)).toEqual([]));
  });

  it("Discard drops the held entry for good", async () => {
    const { project, b } = await setup();
    await useProjectStore.getState().closeProject();
    await askFor(b, project.id);
    await useProjectStore.getState().openProject(project.id);
    const t = toasts().find((x) => x.secondaryAction?.label === "Discard");
    expect(t).toBeTruthy();
    t!.secondaryAction!.onClick();
    await vi.waitFor(async () => expect(await journaled(project.id)).toEqual([]));
    expect(await dbBody(b)).toBe("<p>db b</p>");
  });

  it("an entry for a chapter with newer session text is held, not dropped", async () => {
    const { project, a } = await setup();
    // This session already has unconfirmed text for a (e.g. typed during open).
    useProjectStore.getState().setDocumentBodyLocal(a, "<p>session text</p>");
    writeStaleEntry({
      projectId: project.id,
      docId: a,
      baseHash: bodyHash("<p>db a</p>"),
      body: "<p>crash text</p>",
    });
    await useProjectStore.getState().openProject(project.id);
    await editJournal.flushWrites();
    const bodies = (await journaled(project.id)).map((e) => `${e.held ? "held:" : ""}${e.body}`);
    expect(bodies.sort()).toEqual(["<p>session text</p>", "held:<p>crash text</p>"].sort());
    expect(toasts().some((t) => t.action?.label === "Restore")).toBe(true);
  });

  it("an entry for a chapter in the Recycling Bin is held until it comes back", async () => {
    const { project, b } = await setup();
    await useProjectStore.getState().closeProject();
    writeStaleEntry({
      projectId: project.id,
      docId: b,
      baseHash: bodyHash("<p>db b</p>"),
      body: "<p>bin text</p>",
    });
    await projectsApi.deleteDocument(b);
    await useProjectStore.getState().openProject(project.id);
    expect((await journaled(project.id)).map((e) => e.held)).toEqual([true]);
    // Restored from the bin: next open offers it.
    await projectsApi.restoreDocument(b);
    await useProjectStore.getState().closeProject();
    await useProjectStore.getState().openProject(project.id);
    expect(toasts().some((t) => t.action?.label === "Restore" && /Beta/.test(t.message))).toBe(
      true,
    );
  });

  it("a held entry the DB already has is dropped silently", async () => {
    const { project, b } = await setup();
    await useProjectStore.getState().closeProject();
    await editJournal.hold(
      {
        v: 1,
        projectId: project.id,
        docId: b,
        rev: 1,
        writtenAt: 5,
        baseHash: "",
        body: "<p>db b</p>",
      },
      { dropMain: false },
    );
    await useProjectStore.getState().openProject(project.id);
    expect(await journaled(project.id)).toEqual([]);
    expect(toasts()).toEqual([]);
  });

  it("Story Bible entries are left to the Bible store", async () => {
    const { project } = await setup();
    writeStaleEntry({
      projectId: project.id,
      docId: `bible-${project.id}`,
      kind: "bible",
      body: "{}",
    });
    await useProjectStore.getState().openProject(project.id);
    expect((await journaled(project.id)).map((e) => e.kind)).toEqual(["bible"]);
  });
});

describe("a save error is not mistaken for a purged document (I3)", () => {
  it("'No such file or directory' keeps the text for retry and its journal", async () => {
    const { project, a } = await setup();
    vi.spyOn(projectsApi, "updateDocumentBody").mockRejectedValueOnce(
      new Error("io error: No such file or directory (os error 2)"),
    );
    useProjectStore.getState().setDocumentBodyLocal(a, "<p>keep me</p>");
    await useProjectStore.getState().persistDocumentBody(a, "<p>keep me</p>");
    await editJournal.flushWrites();
    expect(useProjectStore.getState().unsavedBodies[a]).toBe("<p>keep me</p>");
    expect((await journaled(project.id)).map((e) => e.body)).toEqual(["<p>keep me</p>"]);
  });

  it("the DB's own 'not found: document' still counts as gone", async () => {
    const { a } = await setup();
    vi.spyOn(projectsApi, "updateDocumentBody").mockRejectedValueOnce(
      new Error(`not found: document ${a}`),
    );
    useProjectStore.getState().setDocumentBodyLocal(a, "<p>x</p>");
    expect(await useProjectStore.getState().persistDocumentBody(a, "<p>x</p>")).toBe(true);
    expect(useProjectStore.getState().unsavedBodies).toEqual({});
  });
});

describe("forgetDocuments journal cleanup (M8)", () => {
  it("never removes journal entries under another project's folder", async () => {
    const { project } = await setup();
    const spy = vi.spyOn(editJournal, "forget");
    useProjectStore.getState().forgetDocuments(["not-in-store"]);
    expect(spy).not.toHaveBeenCalledWith(project.id, "not-in-store");
  });
});

