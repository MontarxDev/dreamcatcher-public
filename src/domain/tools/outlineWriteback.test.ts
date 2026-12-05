/**
 * Outline AI writeback trust: parse + apply gate; never silent Bible mutate.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyStoryBibleData } from "@/domain/bible/types";
import { runGeneration } from "@/domain/history/runGeneration";
import { canReplaceFromHistory } from "@/domain/history/historyApply";
import {
  isCanvasOutlineCard,
  mergeOutlineChapterApply,
  normalizeOutlineTense,
  outlineApplyConfirmCopy,
  outlineApplyNeedsConfirm,
  parseOutlineChaptersFromContent,
  planOutlineChapterApply,
  proposedToOutlineChapters,
  resolveOutlineApplyMode,
} from "@/domain/tools/outlineWriteback";
import { generateOutlineFromCanvas } from "@/domain/tools/runStoryTools";
import { useBibleStore } from "@/stores/bibleStore";
import { useCanvasStore } from "@/stores/canvasStore";
import { useHistoryStore } from "@/stores/historyStore";
import { useProjectStore } from "@/stores/projectStore";

vi.mock("@/domain/history/runGeneration", () => ({
  runGeneration: vi.fn(),
}));

const OUTLINE_JSON = JSON.stringify({
  chapters: [
    {
      title: "Harbor Arrival",
      summary: "Ship docks at dusk",
      pov: "Ava",
      tense: "Past",
    },
    {
      title: "The Betrayal",
      summary: "Marcus turns",
      pov: "Marcus",
      tense: "Present",
    },
  ],
});

function seedOutline(existing: Array<{ title: string; summary?: string }>) {
  const data = emptyStoryBibleData();
  data.plot.outlineChapters = existing.map((c, i) => ({
    id: `och-existing-${i}`,
    title: c.title,
    summary: c.summary ?? "",
    pov: "",
    tense: "Past",
    documentId: i === 0 ? "doc-linked" : undefined,
  }));
  useBibleStore.setState({ data, enabled: true } as never);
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

describe("outline apply gate (NEVER silent)", () => {
  it("any non-empty proposal needs confirm — even when outline is empty", () => {
    expect(outlineApplyNeedsConfirm(0, 3)).toBe(true);
    expect(outlineApplyNeedsConfirm(2, 3)).toBe(true);
    expect(outlineApplyNeedsConfirm(5, 0)).toBe(false);
  });

  it("auto always needs-confirm; explicit replace/append after user confirm", () => {
    expect(resolveOutlineApplyMode(0, "auto", 2)).toBe("needs-confirm");
    expect(resolveOutlineApplyMode(4, "auto", 2)).toBe("needs-confirm");
    expect(resolveOutlineApplyMode(0, "replace", 2)).toBe("replace");
    expect(resolveOutlineApplyMode(4, "append", 2)).toBe("append");
    expect(resolveOutlineApplyMode(0, "auto", 0)).toBe("noop");
  });

  it("planOutlineChapterApply never returns applyMode under auto", () => {
    const empty = planOutlineChapterApply(0, [
      { title: "Ch1", summary: "", pov: "", tense: "Past" },
    ]);
    expect(empty.needsConfirm).toBe(true);
    expect(empty.applyMode).toBeNull();

    const existing = planOutlineChapterApply(
      2,
      [{ title: "Ch1", summary: "s", pov: "A", tense: "Past" }],
      "auto",
    );
    expect(existing.needsConfirm).toBe(true);
    expect(existing.applyMode).toBeNull();

    const forced = planOutlineChapterApply(
      2,
      [{ title: "Ch1", summary: "", pov: "", tense: "Past" }],
      "replace",
    );
    expect(forced.needsConfirm).toBe(false);
    expect(forced.applyMode).toBe("replace");

    const none = planOutlineChapterApply(3, []);
    expect(none.needsConfirm).toBe(false);
    expect(none.applyMode).toBeNull();
    expect(none.chapters).toEqual([]);
  });
});

describe("parseOutlineChaptersFromContent", () => {
  it("parses JSON chapters array", () => {
    const chapters = parseOutlineChaptersFromContent(OUTLINE_JSON);
    expect(chapters).toHaveLength(2);
    expect(chapters[0]).toEqual({
      title: "Harbor Arrival",
      summary: "Ship docks at dusk",
      pov: "Ava",
      tense: "Past",
    });
    expect(chapters[1]!.tense).toBe("Present");
  });

  it("accepts alternate key outline and drops empty titles", () => {
    const raw = JSON.stringify({
      outline: [
        { title: "  Keep  ", summary: "s", pov: "", tense: "future" },
        { title: "   ", summary: "nope" },
        { title: "B", summary: null },
      ],
    });
    const chapters = parseOutlineChaptersFromContent(raw);
    expect(chapters.map((c) => c.title)).toEqual(["Keep", "B"]);
    expect(chapters[0]!.tense).toBe("Future");
  });

  it("falls back to numbered list when no JSON", () => {
    const text = `
1. Harbor Arrival — Ship docks at dusk
2. The Betrayal
   Marcus turns coat
3) Finale: Storm breaks
`;
    const chapters = parseOutlineChaptersFromContent(text);
    expect(chapters).toHaveLength(3);
    expect(chapters[0]!.title).toBe("Harbor Arrival");
    expect(chapters[0]!.summary).toContain("Ship docks");
    expect(chapters[1]!.title).toBe("The Betrayal");
    expect(chapters[1]!.summary).toContain("Marcus turns");
    expect(chapters[2]!.title).toBe("Finale");
    expect(chapters[2]!.summary).toContain("Storm breaks");
  });

  it("returns [] for garbage / empty", () => {
    expect(parseOutlineChaptersFromContent("")).toEqual([]);
    expect(parseOutlineChaptersFromContent("   ")).toEqual([]);
    expect(parseOutlineChaptersFromContent("Sorry, I cannot.")).toEqual([]);
    expect(parseOutlineChaptersFromContent("{not json")).toEqual([]);
  });

  it("parses JSON embedded in prose preamble", () => {
    const content = `Here is your outline:\n${OUTLINE_JSON}\nHope this helps!`;
    expect(parseOutlineChaptersFromContent(content)).toHaveLength(2);
  });
});

describe("normalizeOutlineTense / proposedToOutlineChapters", () => {
  it("normalizes common tense variants", () => {
    expect(normalizeOutlineTense("")).toBe("Past");
    expect(normalizeOutlineTense(null)).toBe("Past");
    expect(normalizeOutlineTense("present tense")).toBe("Present");
    expect(normalizeOutlineTense("Future")).toBe("Future");
    expect(normalizeOutlineTense("Past")).toBe("Past");
    expect(normalizeOutlineTense("Custom")).toBe("Custom");
  });

  it("assigns fresh och ids without documentId", () => {
    const rows = proposedToOutlineChapters([
      { title: "A", summary: "s", pov: "P", tense: "Past" },
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.id).toMatch(/^och-/);
    expect(rows[0]!.documentId).toBeUndefined();
    expect(rows[0]!.title).toBe("A");
  });
});

describe("mergeOutlineChapterApply (pure apply after confirm)", () => {
  it("replace overwrites outline; empty proposal is a no-op", () => {
    const existing = [
      {
        id: "och-existing-0",
        title: "Old",
        summary: "keep link",
        pov: "",
        tense: "Past",
        documentId: "doc-linked",
      },
    ];
    const after = mergeOutlineChapterApply(
      existing,
      [
        {
          title: "New A",
          summary: "fresh",
          pov: "Mara",
          tense: "Past",
        },
      ],
      "replace",
    );
    expect(after).toHaveLength(1);
    expect(after[0]!.title).toBe("New A");
    expect(after[0]!.id).not.toBe("och-existing-0");
    expect(after[0]!.documentId).toBeUndefined();

    const snapshot = mergeOutlineChapterApply(after, [], "replace");
    expect(snapshot).toEqual(after);
  });

  it("append keeps existing rows (and document links) and adds proposals", () => {
    const existing = [
      {
        id: "och-existing-0",
        title: "Keep Me",
        summary: "",
        pov: "",
        tense: "Past",
        documentId: "doc-linked",
      },
    ];
    const chapters = mergeOutlineChapterApply(
      existing,
      [
        {
          title: "Extra",
          summary: "more",
          pov: "Ava",
          tense: "Past",
        },
      ],
      "append",
    );
    expect(chapters.map((c) => c.title)).toEqual(["Keep Me", "Extra"]);
    expect(chapters[0]!.id).toBe("och-existing-0");
    expect(chapters[0]!.documentId).toBe("doc-linked");
  });
});

describe("isCanvasOutlineCard + History Replace closed", () => {
  it("matches Canvas • Outline and rejects Twist / other tools", () => {
    expect(
      isCanvasOutlineCard({ tool: "canvas", label: "Canvas • Outline" }),
    ).toBe(true);
    expect(
      isCanvasOutlineCard({
        tool: "canvas",
        label: "Canvas • Outline · chapters",
      }),
    ).toBe(true);
    expect(
      isCanvasOutlineCard({ tool: "canvas", label: "Canvas • Twist" }),
    ).toBe(false);
    expect(
      isCanvasOutlineCard({ tool: "draft", label: "Outline" }),
    ).toBe(false);
    expect(isCanvasOutlineCard({ tool: "canvas", label: "" })).toBe(false);
  });

  it("never enables History Replace for canvas outline (allowlist closed)", () => {
    expect(canReplaceFromHistory("canvas")).toBe(false);
    expect(canReplaceFromHistory("draft")).toBe(false);
  });
});

describe("outlineApplyConfirmCopy", () => {
  it("warns on replace when existing chapters present", () => {
    const c = outlineApplyConfirmCopy({
      existingCount: 3,
      proposedCount: 2,
      mode: "replace",
    });
    expect(c.title).toMatch(/Replace/i);
    expect(c.description).toContain("3");
    expect(c.description).toContain("2");
    expect(c.confirmLabel).toMatch(/Replace/i);
  });

  it("uses apply language when outline empty", () => {
    const c = outlineApplyConfirmCopy({
      existingCount: 0,
      proposedCount: 4,
    });
    expect(c.title).toMatch(/Apply/i);
    expect(c.description).toContain("4");
  });
});

describe("generateOutlineFromCanvas (History always; never silent writeback)", () => {
  beforeEach(() => {
    vi.mocked(runGeneration).mockReset();
    useHistoryStore.setState({ cards: [], activeAbort: null });
    useProjectStore.setState({
      activeProjectId: "proj-1",
      documents: [],
      activeDocumentId: null,
    } as never);
    useBibleStore.setState({
      data: emptyStoryBibleData(),
      enabled: true,
    } as never);
    useCanvasStore.setState({
      byProject: {
        "proj-1": {
          cards: [
            {
              id: "c1",
              kind: "beat",
              title: "Hook",
              body: "Storm rises",
              x: 0,
              y: 0,
            },
          ],
        },
      },
    } as never);
    mockGenerationContent(OUTLINE_JSON);
  });

  it("throws when no project is open", async () => {
    useProjectStore.setState({ activeProjectId: null } as never);
    await expect(generateOutlineFromCanvas()).rejects.toThrow(
      /Open a project/i,
    );
  });

  it("throws when canvas has no cards", async () => {
    useCanvasStore.setState({ byProject: { "proj-1": { cards: [] } } } as never);
    await expect(generateOutlineFromCanvas()).rejects.toThrow(/canvas cards/i);
  });

  it("lands in History with structured prompt; never mutates outlineChapters", async () => {
    seedOutline([{ title: "Pre-existing" }]);
    const before = useBibleStore.getState().data.plot.outlineChapters.map(
      (c) => c.id,
    );

    const result = await generateOutlineFromCanvas();
    expect(result.applied).toBe(false);
    expect(result.needsConfirm).toBe(true);
    expect(result.chapters).toHaveLength(2);
    expect(result.chapters[0]!.title).toBe("Harbor Arrival");
    expect(result.cardId).toBeTruthy();

    expect(vi.mocked(runGeneration)).toHaveBeenCalledWith(
      expect.objectContaining({
        tool: "canvas",
        label: "Canvas • Outline",
      }),
    );
    const prompt = vi.mocked(runGeneration).mock.calls[0]![0]!.userPrompt;
    expect(prompt).toMatch(/chapters/i);
    expect(prompt).toMatch(/JSON/i);

    // Bible outline untouched until Confirm apply
    expect(
      useBibleStore.getState().data.plot.outlineChapters.map((c) => c.id),
    ).toEqual(before);

    const card = useHistoryStore
      .getState()
      .cards.find((c) => c.id === result.cardId);
    expect(card?.label).toMatch(/Outline/i);
    expect(card?.content).toContain("Harbor Arrival");
  });

  it("returns needsConfirm false when model returns unparseable content", async () => {
    mockGenerationContent("I refuse to outline.");
    const result = await generateOutlineFromCanvas();
    expect(result.chapters).toEqual([]);
    expect(result.applied).toBe(false);
    expect(result.needsConfirm).toBe(false);
    expect(useBibleStore.getState().data.plot.outlineChapters).toEqual([]);
  });

  it("still History-only when outline empty (no silent fill)", async () => {
    const result = await generateOutlineFromCanvas();
    expect(result.applied).toBe(false);
    expect(result.needsConfirm).toBe(true);
    expect(useBibleStore.getState().data.plot.outlineChapters).toEqual([]);
  });
});
