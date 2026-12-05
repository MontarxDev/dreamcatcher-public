/**
 * Draft scenes trust (Q3 + Q2):
 * Generate Scenes never silent-replaces non-empty drafts;
 * Full Chapter is History-default with opt-in document create.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyStoryBibleData } from "@/domain/bible/types";
import { runGeneration } from "@/domain/history/runGeneration";
import {
  applyProposedDraftScenes,
  generateFullChapter,
  generateScenesFromOutline,
  resolveSceneApplyMode,
  sceneApplyNeedsConfirm,
} from "@/domain/tools/runStoryTools";
import { useBibleStore } from "@/stores/bibleStore";
import { useDraftStore } from "@/stores/draftStore";
import { useHistoryStore } from "@/stores/historyStore";
import { useProjectStore } from "@/stores/projectStore";

vi.mock("@/domain/history/runGeneration", () => ({
  runGeneration: vi.fn(),
}));

const SCENES_JSON = JSON.stringify({
  scenes: [
    {
      title: "Opening",
      pov: "Ava",
      tense: "Past",
      location: "Dock",
      beat: "Arrive",
    },
    {
      title: "Turn",
      pov: "Ava",
      tense: "Past",
      location: "Ship",
      beat: "Choice",
    },
  ],
});

function seedExistingScene(title = "Keep Me") {
  useDraftStore.setState({
    byProject: {
      "proj-1": {
        scenes: [
          {
            id: "existing-1",
            title,
            pov: "Ava",
            tense: "Past",
            location: "",
            beat: "",
          },
        ],
        extraInstructions: "",
        proseMode: "muse-1.5",
      },
    },
  });
}

function mockGenerationContent(content: string) {
  vi.mocked(runGeneration).mockImplementation(async (input) => {
    const id = useHistoryStore.getState().addPending({
      projectId: "proj-1",
      tool: input.tool,
      label: input.label,
      promptSummary: (input.userPrompt ?? "").slice(0, 80),
    });
    useHistoryStore.getState().completeCard(id, content);
    return id;
  });
}

describe("draft scenes trust — pure gates", () => {
  it("empty draft: fill OK under auto; non-empty: needs-confirm (never silent)", () => {
    expect(sceneApplyNeedsConfirm(0)).toBe(false);
    expect(resolveSceneApplyMode(0, "auto")).toBe("replace");
    expect(sceneApplyNeedsConfirm(1)).toBe(true);
    expect(resolveSceneApplyMode(1, "auto")).toBe("needs-confirm");
    expect(resolveSceneApplyMode(99, "auto")).toBe("needs-confirm");
  });

  it("explicit replace/append after user confirm bypasses needs-confirm", () => {
    expect(resolveSceneApplyMode(3, "replace")).toBe("replace");
    expect(resolveSceneApplyMode(3, "append")).toBe("append");
  });
});

describe("applyProposedDraftScenes (store apply after confirm)", () => {
  beforeEach(() => {
    useDraftStore.setState({
      byProject: {},
      panelOpen: false,
      tab: "scenes",
    });
  });

  it("replace overwrites the list; empty proposal is a no-op", () => {
    seedExistingScene("Old");
    applyProposedDraftScenes(
      "proj-1",
      [
        {
          title: "New A",
          pov: "Mara",
          tense: "Past",
          location: "Keep",
          beat: "Hook",
        },
      ],
      "replace",
    );
    const after = useDraftStore.getState().getDraft("proj-1").scenes;
    expect(after).toHaveLength(1);
    expect(after[0].title).toBe("New A");
    expect(after[0].id).not.toBe("existing-1");

    const snapshot = [...after];
    applyProposedDraftScenes("proj-1", [], "replace");
    expect(useDraftStore.getState().getDraft("proj-1").scenes).toEqual(
      snapshot,
    );
  });

  it("append keeps existing scenes and adds proposals", () => {
    seedExistingScene("Keep Me");
    applyProposedDraftScenes(
      "proj-1",
      [
        {
          title: "Extra",
          pov: "Ava",
          tense: "Past",
          location: "",
          beat: "Beat",
        },
      ],
      "append",
    );
    const scenes = useDraftStore.getState().getDraft("proj-1").scenes;
    expect(scenes.map((s) => s.title)).toEqual(["Keep Me", "Extra"]);
    expect(scenes[0].id).toBe("existing-1");
  });
});

describe("generateScenesFromOutline (History always; apply gated)", () => {
  beforeEach(() => {
    vi.mocked(runGeneration).mockReset();
    useHistoryStore.setState({ cards: [], activeAbort: null });
    useDraftStore.setState({
      byProject: {},
      panelOpen: false,
      tab: "scenes",
    });
    useProjectStore.setState({
      activeProjectId: "proj-1",
      documents: [],
      activeDocumentId: null,
    } as never);
    const data = emptyStoryBibleData();
    data.plot.outlineChapters = [
      {
        id: "ch1",
        title: "Harbor",
        summary: "Ship docks",
        pov: "Ava",
        tense: "Past",
      },
    ];
    useBibleStore.setState({ data, enabled: true } as never);
    mockGenerationContent(SCENES_JSON);
  });

  it("throws when no project is open", async () => {
    useProjectStore.setState({ activeProjectId: null } as never);
    await expect(generateScenesFromOutline()).rejects.toThrow(
      /Open a project first/i,
    );
    expect(runGeneration).not.toHaveBeenCalled();
  });

  it("empty draft: History + auto-fill (applied, no confirm)", async () => {
    const result = await generateScenesFromOutline({ applyMode: "auto" });
    expect(runGeneration).toHaveBeenCalledTimes(1);
    expect(result.applied).toBe(true);
    expect(result.needsConfirm).toBe(false);
    expect(result.applyMode).toBe("replace");
    expect(result.scenes).toHaveLength(2);
    expect(useDraftStore.getState().getDraft("proj-1").scenes).toHaveLength(2);
    expect(useDraftStore.getState().getDraft("proj-1").scenes[0].title).toBe(
      "Opening",
    );
    // History card always present
    expect(useHistoryStore.getState().cards.some((c) => c.id === result.cardId))
      .toBe(true);
  });

  it("non-empty draft: History only + needsConfirm — never silent mutate", async () => {
    seedExistingScene("Keep Me");
    const before = useDraftStore.getState().getDraft("proj-1").scenes;

    const result = await generateScenesFromOutline({ applyMode: "auto" });

    expect(runGeneration).toHaveBeenCalledTimes(1);
    expect(result.applied).toBe(false);
    expect(result.needsConfirm).toBe(true);
    expect(result.applyMode).toBeNull();
    expect(result.scenes).toHaveLength(2);
    // Existing draft untouched until UI Replace/Append
    const after = useDraftStore.getState().getDraft("proj-1").scenes;
    expect(after).toHaveLength(1);
    expect(after[0].title).toBe("Keep Me");
    expect(after[0].id).toBe(before[0].id);
  });

  it("explicit append after confirm path applies without further confirm", async () => {
    seedExistingScene("Keep Me");
    const result = await generateScenesFromOutline({ applyMode: "append" });
    expect(result.applied).toBe(true);
    expect(result.needsConfirm).toBe(false);
    expect(result.applyMode).toBe("append");
    expect(
      useDraftStore.getState().getDraft("proj-1").scenes.map((s) => s.title),
    ).toEqual(["Keep Me", "Opening", "Turn"]);
  });

  it("explicit replace after confirm path replaces without further confirm", async () => {
    seedExistingScene("Old");
    const result = await generateScenesFromOutline({ applyMode: "replace" });
    expect(result.applied).toBe(true);
    expect(result.needsConfirm).toBe(false);
    expect(result.applyMode).toBe("replace");
    expect(
      useDraftStore.getState().getDraft("proj-1").scenes.map((s) => s.title),
    ).toEqual(["Opening", "Turn"]);
  });

  it("unparseable History content: no apply, no confirm dialog needed", async () => {
    mockGenerationContent("Sorry, I cannot help with that.");
    seedExistingScene("Keep Me");
    const result = await generateScenesFromOutline({ applyMode: "auto" });
    expect(result.applied).toBe(false);
    expect(result.needsConfirm).toBe(false);
    expect(result.scenes).toEqual([]);
    expect(useDraftStore.getState().getDraft("proj-1").scenes[0].title).toBe(
      "Keep Me",
    );
  });

  it("labels History with chapter title when outline chapter resolves", async () => {
    await generateScenesFromOutline({
      applyMode: "auto",
      chapterId: "ch1",
    });
    expect(vi.mocked(runGeneration).mock.calls[0][0].label).toBe(
      "Draft • Generate Scenes • Harbor",
    );
  });
});

describe("generateFullChapter (Q2 History default + opt-in doc)", () => {
  const createDocument = vi.fn(async (_title: string) => {
    useProjectStore.setState({
      documents: [
        {
          id: "doc-new",
          title: "Chapter — Opening",
          kind: "document",
          body: "",
        },
      ],
      activeDocumentId: "doc-new",
    } as never);
    return "doc-new";
  });
  const persistDocumentBody = vi.fn(
    async (_id: string, _body: string) => undefined,
  );
  const setDocumentBodyLocal = vi.fn((_id: string, _body: string) => undefined);

  beforeEach(() => {
    vi.mocked(runGeneration).mockReset();
    createDocument.mockClear();
    persistDocumentBody.mockClear();
    setDocumentBodyLocal.mockClear();
    useHistoryStore.setState({ cards: [], activeAbort: null });
    useDraftStore.setState({
      byProject: {
        "proj-1": {
          scenes: [
            {
              id: "s1",
              title: "Opening",
              pov: "Ava",
              tense: "Past",
              location: "Dock",
              beat: "Arrive",
            },
          ],
          extraInstructions: "",
          proseMode: "muse-1.5",
        },
      },
      panelOpen: false,
      tab: "generate",
    });
    useProjectStore.setState({
      activeProjectId: "proj-1",
      documents: [],
      activeDocumentId: null,
      createDocument,
      persistDocumentBody,
      setDocumentBodyLocal,
      activeDocument: () => {
        const s = useProjectStore.getState();
        return (
          s.documents.find((d: { id: string }) => d.id === s.activeDocumentId) ??
          null
        );
      },
    } as never);
    useBibleStore.setState({
      data: emptyStoryBibleData(),
      enabled: true,
    } as never);
    mockGenerationContent("Chapter prose paragraph one.\n\nParagraph two.");
  });

  it("throws when draft has no scenes", async () => {
    useDraftStore.setState({
      byProject: {
        "proj-1": {
          scenes: [],
          extraInstructions: "",
          proseMode: "muse-1.5",
        },
      },
    });
    await expect(generateFullChapter()).rejects.toThrow(
      /Add at least one scene/i,
    );
    expect(runGeneration).not.toHaveBeenCalled();
    expect(createDocument).not.toHaveBeenCalled();
  });

  it("default / undefined: History only — never createDocument", async () => {
    const cardId = await generateFullChapter();
    expect(runGeneration).toHaveBeenCalledTimes(1);
    expect(vi.mocked(runGeneration).mock.calls[0][0].label).toBe(
      "Draft • Full Chapter",
    );
    // Floor ≥4000 so short scenes are less likely mid-prose truncated
    expect(vi.mocked(runGeneration).mock.calls[0][0].maxTokens).toBeGreaterThanOrEqual(
      4000,
    );
    expect(vi.mocked(runGeneration).mock.calls[0][0].maxTokens).toBeLessThanOrEqual(
      6000,
    );
    expect(createDocument).not.toHaveBeenCalled();
    expect(persistDocumentBody).not.toHaveBeenCalled();
    expect(useHistoryStore.getState().cards.some((c) => c.id === cardId)).toBe(
      true,
    );

    await generateFullChapter({ alsoCreateDocument: false });
    expect(createDocument).not.toHaveBeenCalled();
  });

  it("alsoCreateDocument true: creates manuscript doc with chapter body", async () => {
    const cardId = await generateFullChapter({ alsoCreateDocument: true });
    expect(cardId).toBeTruthy();
    expect(createDocument).toHaveBeenCalledTimes(1);
    expect(createDocument.mock.calls[0][0]).toMatch(/Chapter/);
    expect(persistDocumentBody).toHaveBeenCalled();
    const body = persistDocumentBody.mock.calls[0][1] as string;
    expect(body).toContain("Chapter prose");
  });

  it("alsoCreateDocument true but empty generation: no document side-effect", async () => {
    mockGenerationContent("   \n  ");
    await generateFullChapter({ alsoCreateDocument: true });
    expect(createDocument).not.toHaveBeenCalled();
  });

  it("soft bind: continuity uses linked chapter doc (priors only), not all chapters", async () => {
    const data = emptyStoryBibleData();
    data.plot.outlineChapters = [
      {
        id: "ch1",
        title: "Harbor",
        summary: "Arrive",
        documentId: "d1",
        pov: "Ava",
        tense: "Past",
      },
      {
        id: "ch2",
        title: "Betrayal",
        summary: "Turn",
        documentId: "d2",
        pov: "Ava",
        tense: "Past",
      },
      {
        id: "ch3",
        title: "Escape",
        summary: "Flee",
        documentId: "d3",
        pov: "Ava",
        tense: "Past",
      },
    ];
    useBibleStore.setState({ data, enabled: true } as never);
    useDraftStore.setState({
      byProject: {
        "proj-1": {
          scenes: [
            {
              id: "s1",
              title: "Opening",
              pov: "Ava",
              tense: "Past",
              location: "Dock",
              beat: "Arrive",
            },
          ],
          extraInstructions: "",
          proseMode: "muse-1.5",
          activeOutlineChapterId: "ch2",
        },
      },
    });
    useProjectStore.setState({
      activeProjectId: "proj-1",
      documents: [
        {
          id: "d1",
          title: "Ch1",
          kind: "document",
          body: "<p>prior chapter one text here</p>",
        },
        {
          id: "d2",
          title: "Ch2",
          kind: "document",
          body: "<p>active chapter body</p>",
        },
        {
          id: "d3",
          title: "Ch3",
          kind: "document",
          body: "<p>future chapter should not inject</p>",
        },
      ],
      activeDocumentId: "d2",
      createDocument,
      persistDocumentBody,
      setDocumentBodyLocal,
      activeDocument: () => {
        const s = useProjectStore.getState();
        return (
          s.documents.find((d: { id: string }) => d.id === s.activeDocumentId) ??
          null
        );
      },
    } as never);

    await generateFullChapter();
    const prompt = vi.mocked(runGeneration).mock.calls[0][0].userPrompt as string;
    expect(vi.mocked(runGeneration).mock.calls[0][0].label).toBe(
      "Draft • Full Chapter • Betrayal",
    );
    expect(prompt).toMatch(/prior chapter one/i);
    expect(prompt).not.toMatch(/future chapter should not inject/i);
    expect(prompt).not.toMatch(/active chapter body/i);
  });

  it("soft bind: alsoCreateDocument links outline chapter documentId when empty", async () => {
    const data = emptyStoryBibleData();
    data.plot.outlineChapters = [
      {
        id: "ch1",
        title: "Harbor",
        summary: "Arrive",
        pov: "Ava",
        tense: "Past",
      },
    ];
    const setData = vi.fn((next: ReturnType<typeof emptyStoryBibleData>) => {
      useBibleStore.setState({ data: next } as never);
    });
    useBibleStore.setState({ data, enabled: true, setData } as never);
    useDraftStore.setState({
      byProject: {
        "proj-1": {
          scenes: [
            {
              id: "s1",
              title: "Opening",
              pov: "Ava",
              tense: "Past",
              location: "Dock",
              beat: "Arrive",
            },
          ],
          extraInstructions: "",
          proseMode: "muse-1.5",
          activeOutlineChapterId: "ch1",
        },
      },
    });

    await generateFullChapter({ alsoCreateDocument: true });
    expect(createDocument).toHaveBeenCalled();
    expect(setData).toHaveBeenCalled();
    const linked = useBibleStore.getState().data.plot.outlineChapters[0];
    expect(linked?.documentId).toBe("doc-new");
  });

  it("soft bind: does not overwrite existing outline documentId", async () => {
    const data = emptyStoryBibleData();
    data.plot.outlineChapters = [
      {
        id: "ch1",
        title: "Harbor",
        summary: "Arrive",
        documentId: "already-linked",
        pov: "Ava",
        tense: "Past",
      },
    ];
    const setData = vi.fn();
    useBibleStore.setState({ data, enabled: true, setData } as never);
    useDraftStore.setState({
      byProject: {
        "proj-1": {
          scenes: [
            {
              id: "s1",
              title: "Opening",
              pov: "Ava",
              tense: "Past",
              location: "Dock",
              beat: "Arrive",
            },
          ],
          extraInstructions: "",
          proseMode: "muse-1.5",
          activeOutlineChapterId: "ch1",
        },
      },
    });

    await generateFullChapter({ alsoCreateDocument: true });
    expect(createDocument).toHaveBeenCalled();
    expect(setData).not.toHaveBeenCalled();
    expect(
      useBibleStore.getState().data.plot.outlineChapters[0]?.documentId,
    ).toBe("already-linked");
  });
});
