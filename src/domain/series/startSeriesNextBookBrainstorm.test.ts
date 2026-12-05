import { beforeEach, describe, expect, it, vi } from "vitest";

const canUseAiMock = vi.fn(() => true);
const callAiMock = vi.fn();
const toastMock = vi.fn();

vi.mock("@/ai/canUseAi", () => ({
  canUseAi: () => canUseAiMock(),
  aiOfflineHint: () => "AI offline hint",
  AI_OFFLINE_HINT: "AI offline hint",
}));

vi.mock("@/ai/router", () => ({
  callAI: (...args: unknown[]) => callAiMock(...args),
}));

vi.mock("@/stores/toastStore", () => ({
  toast: (...args: unknown[]) => toastMock(...args),
}));

import { createEmptySeries } from "@/domain/series/types";
import { useHistoryStore } from "@/stores/historyStore";
import { useProjectStore } from "@/stores/projectStore";
import { useSeriesStore } from "@/stores/seriesStore";
import {
  isSeriesNextBookCard,
  SERIES_NEXT_BOOK_TOOL,
  startSeriesNextBookBrainstorm,
} from "@/domain/series/startSeriesNextBookBrainstorm";

describe("isSeriesNextBookCard", () => {
  it("requires tool, complete, and meta", () => {
    expect(
      isSeriesNextBookCard({
        tool: SERIES_NEXT_BOOK_TOOL,
        status: "complete",
        seriesNextBook: {
          seriesId: "s1",
          idea: { title: "T", premise: "P", howItFits: "F" },
        },
      }),
    ).toBe(true);
    expect(
      isSeriesNextBookCard({
        tool: SERIES_NEXT_BOOK_TOOL,
        status: "pending",
        seriesNextBook: {
          seriesId: "s1",
          idea: { title: "T", premise: "P", howItFits: "F" },
        },
      }),
    ).toBe(false);
    expect(
      isSeriesNextBookCard({ tool: "brainstorm", status: "complete" }),
    ).toBe(false);
  });
});

describe("startSeriesNextBookBrainstorm", () => {
  beforeEach(() => {
    canUseAiMock.mockReset();
    callAiMock.mockReset();
    toastMock.mockReset();
    canUseAiMock.mockReturnValue(true);
    useHistoryStore.setState({ cards: [], activeAbort: null });
    useProjectStore.setState({
      projects: [
        {
          id: "p1",
          name: "Time Walker",
          createdAt: "",
          updatedAt: "",
          wordCount: 0,
        },
        {
          id: "p2",
          name: "Place Jumper",
          createdAt: "",
          updatedAt: "",
          wordCount: 0,
        },
      ],
      activeProjectId: "p1",
      documents: [],
      activeDocumentId: null,
    } as never);

    const series = createEmptySeries("Ability Week", {
      id: "series-1",
      memberProjectIds: ["p1", "p2"],
    });
    series.bookSynopses = {
      p1: "Walks through time",
      p2: "Jumps locations",
    };
    useSeriesStore.setState({
      seriesById: { "series-1": series },
      projectToSeriesId: { p1: "series-1", p2: "series-1" },
    });
  });

  it("soft-fails offline without AI call", async () => {
    canUseAiMock.mockReturnValue(false);
    const result = await startSeriesNextBookBrainstorm("series-1");
    expect(result.ok).toBe(false);
    expect(callAiMock).not.toHaveBeenCalled();
    expect(toastMock).toHaveBeenCalled();
  });

  it("posts History cards on success", async () => {
    callAiMock.mockResolvedValue({
      kind: "text",
      text: JSON.stringify([
        {
          title: "The Lie Hearer",
          premise: "Hears lies",
          howItFits: "Ability week",
        },
        {
          title: "Dream Thief",
          premise: "Steals dreams",
          howItFits: "Ability week",
        },
      ]),
    });
    const result = await startSeriesNextBookBrainstorm("series-1");
    expect(result.ok).toBe(true);
    expect(result.ideaCount).toBe(2);
    const cards = useHistoryStore.getState().cards;
    const ideaCards = cards.filter(
      (c) => c.tool === SERIES_NEXT_BOOK_TOOL && c.status === "complete",
    );
    expect(ideaCards.length).toBe(2);
    expect(ideaCards.every((c) => c.seriesNextBook?.seriesId === "series-1")).toBe(
      true,
    );
    expect(ideaCards[0]!.label).toContain("Next book");
  });
  it("loads member Story Bibles into the AI prompt", async () => {
    const { bibleApi } = await import("@/domain/bible/api");
    const { emptyStoryBibleData, newEmptyCharacter } = await import(
      "@/domain/bible/types"
    );
    const data = emptyStoryBibleData();
    data.characters = [
      newEmptyCharacter({ name: "Seraph", role: "Mentor" }),
    ];
    data.world.magicRules = "Wings burn in daylight.";
    await bibleApi.saveStoryBible("p1", true, data);

    callAiMock.mockResolvedValue({
      kind: "text",
      text: JSON.stringify([
        { title: "Dawn", premise: "P", howItFits: "F" },
      ]),
    });
    const result = await startSeriesNextBookBrainstorm("series-1");
    expect(result.ok).toBe(true);
    expect(callAiMock).toHaveBeenCalled();
    const arg = callAiMock.mock.calls[0]![0] as { prompt: string };
    expect(arg.prompt).toContain("Seraph");
    expect(arg.prompt).toContain("Wings burn in daylight");
  });

});
