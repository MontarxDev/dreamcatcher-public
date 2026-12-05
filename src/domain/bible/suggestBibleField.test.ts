import { describe, expect, it, vi, beforeEach } from "vitest";
import { fillOrAppend } from "@/domain/analyze/normalizeName";
import {
  acceptBibleFieldSuggestion,
  bibleSuggestAcceptLabel,
  suggestBibleField,
} from "@/domain/bible/suggestBibleField";
import { emptyStoryBibleData, newEmptyCharacter } from "@/domain/bible/types";

const formatForPrompt = vi.fn(
  (
    _excludeIds?: string[],
    _format?: { mode?: string; maxWords?: number; contextText?: string },
  ) => "Context from Story Bible:\nMerged series codex block",
);

const bibleState = {
  data: emptyStoryBibleData(),
  setData: (d: ReturnType<typeof emptyStoryBibleData>) => {
    bibleState.data = d;
  },
  formatForPrompt,
};

vi.mock("@/stores/bibleStore", () => ({
  useBibleStore: {
    getState: () => bibleState,
  },
}));

const editorState = { selectionText: "Cavendish waited by the dome." as string };
vi.mock("@/lib/editorRegistry", () => ({
  getRewriteSourceText: () =>
    editorState.selectionText
      ? { text: editorState.selectionText }
      : null,
}));

const callAI = vi.fn();
vi.mock("@/ai/router", () => ({
  callAI: (...args: unknown[]) => callAI(...args),
}));

const historyState = {
  setAbort: vi.fn(),
  addPending: vi.fn(() => "card-1"),
  finishCard: vi.fn(),
  failCard: vi.fn(),
};
vi.mock("@/stores/historyStore", () => ({
  useHistoryStore: {
    getState: () => historyState,
  },
}));

const projectState = {
  activeProjectId: "proj-1" as string | null,
  documents: [] as Array<{
    id: string;
    kind: string;
    body: string;
    deletedAt?: string | null;
    excludeFromAi?: boolean;
  }>,
};

vi.mock("@/stores/projectStore", () => ({
  useProjectStore: {
    getState: () => projectState,
  },
}));

describe("acceptBibleFieldSuggestion", () => {
  beforeEach(() => {
    bibleState.data = emptyStoryBibleData();
  });

  it("fills empty styleSample only", () => {
    expect(
      acceptBibleFieldSuggestion({ kind: "styleSample" }, "wry clipped prose"),
    ).toBe(true);
    expect(bibleState.data.overview.styleSample).toBe("wry clipped prose");
    expect(
      acceptBibleFieldSuggestion({ kind: "styleSample" }, "should not overwrite"),
    ).toBe(false);
    expect(bibleState.data.overview.styleSample).toBe("wry clipped prose");
  });

  it("returns false for empty suggestion", () => {
    expect(acceptBibleFieldSuggestion({ kind: "styleSample" }, "  ")).toBe(
      false,
    );
  });

  it("appends timeline", () => {
    bibleState.data.world.timeline = "Year 1";
    expect(acceptBibleFieldSuggestion({ kind: "timeline" }, "Year 2 war")).toBe(
      true,
    );
    expect(bibleState.data.world.timeline).toContain("Year 1");
    expect(bibleState.data.world.timeline).toContain("Year 2");
    expect(acceptBibleFieldSuggestion({ kind: "timeline" }, "Year 2 war")).toBe(
      false,
    );
  });

  it("appends location notes", () => {
    bibleState.data.world.locations = [
      { id: "loc1", name: "London", notes: "foggy" },
    ];
    expect(
      acceptBibleFieldSuggestion(
        { kind: "locationNotes", locationId: "loc1" },
        "river docks",
      ),
    ).toBe(true);
    expect(bibleState.data.world.locations[0].notes).toBe(
      fillOrAppend("foggy", "river docks"),
    );
  });

  it("adds relationship general note", () => {
    const ch = newEmptyCharacter({ id: "c1", name: "Ada" });
    bibleState.data.characters = [ch];
    expect(
      acceptBibleFieldSuggestion(
        { kind: "characterRelationships", characterId: "c1" },
        "rivals with Charles",
      ),
    ).toBe(true);
    expect(bibleState.data.characters[0].relationshipLinks[0].note).toContain(
      "Charles",
    );
  });
});

describe("suggestBibleField", () => {
  beforeEach(() => {
    bibleState.data = emptyStoryBibleData();
    editorState.selectionText = "Cavendish waited by the dome.";
    projectState.documents = [];
    formatForPrompt.mockClear();
    callAI.mockReset();
    historyState.addPending.mockClear();
    historyState.finishCard.mockClear();
    historyState.failCard.mockClear();
    callAI.mockResolvedValue({ kind: "text", text: "Year 2288: core heist" });
  });

  it("uses bibleStore.formatForPrompt with slim + selection context (series merge path)", async () => {
    const text = await suggestBibleField({ kind: "timeline" });
    expect(text).toBe("Year 2288: core heist");
    expect(formatForPrompt).toHaveBeenCalledWith(undefined, {
      mode: "slim",
      maxWords: 700,
      contextText: "Cavendish waited by the dome.",
    });
    const prompt = callAI.mock.calls[0]![0].prompt as string;
    expect(prompt).toContain("Merged series codex block");
    expect(prompt).not.toContain("formatBibleForPrompt");
    expect(historyState.addPending).toHaveBeenCalledWith(
      expect.objectContaining({
        tool: "bible-suggest",
        bibleSuggestTarget: { kind: "timeline" },
      }),
    );
  });

  it("styleSample stores target metadata and uses chapter prose when selection is short", async () => {
    editorState.selectionText = "too short";
    const chapterWords = Array.from({ length: 80 }, (_, i) => `ch${i}`).join(" ");
    projectState.documents = [
      {
        id: "d1",
        kind: "document",
        body: `<p>${chapterWords}</p>`,
      },
    ];
    callAI.mockResolvedValue({
      kind: "text",
      text: "Close third person, wry and clipped.",
    });
    const text = await suggestBibleField({ kind: "styleSample" });
    expect(text).toContain("wry");
    expect(historyState.addPending).toHaveBeenCalledWith(
      expect.objectContaining({
        tool: "bible-suggest",
        bibleSuggestTarget: { kind: "styleSample" },
      }),
    );
    const call = callAI.mock.calls[0]![0] as {
      system: string;
      prompt: string;
    };
    expect(call.system).toMatch(/spoken or dictated/i);
    expect(call.prompt).toContain("ch0");
    expect(call.prompt).toContain("Writing sample:");
    expect(call.prompt).not.toContain("too short");
  });

  it("styleSample prefers a long selection over chapters", async () => {
    editorState.selectionText = Array.from({ length: 60 }, (_, i) => `sel${i}`).join(" ");
    projectState.documents = [
      { id: "d1", kind: "document", body: "<p>chapter should not appear xyzzy</p>" },
    ];
    callAI.mockResolvedValue({ kind: "text", text: "Lyrical first person." });
    await suggestBibleField({ kind: "styleSample" });
    const prompt = callAI.mock.calls[0]![0].prompt as string;
    expect(prompt).toContain("sel0");
    expect(prompt).not.toContain("xyzzy");
  });
});

describe("bibleSuggestAcceptLabel", () => {
  it("labels Style specially", () => {
    expect(bibleSuggestAcceptLabel({ kind: "styleSample" })).toBe(
      "Accept into Style",
    );
    expect(bibleSuggestAcceptLabel({ kind: "timeline" })).toBe(
      "Accept into Timeline",
    );
  });
});
