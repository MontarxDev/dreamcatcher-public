import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/domain/history/runGeneration", () => ({
  runGeneration: vi.fn(async () => "card-1"),
}));

vi.mock("@/lib/editorRegistry", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/editorRegistry")>();
  return {
    ...actual,
    getRewriteSourceText: vi.fn(() => null),
    getExactEditorSelection: vi.fn(() => null),
    getRecentEditorText: vi.fn(() => "recent research prose that must not leak"),
  };
});

import { runGeneration } from "@/domain/history/runGeneration";
import {
  getExactEditorSelection,
  getRecentEditorText,
  getRewriteSourceText,
} from "@/lib/editorRegistry";
import { runContinuityCoach } from "@/domain/tools/runContinuityCoach";
import { useProjectStore } from "@/stores/projectStore";
import { useBibleStore } from "@/stores/bibleStore";
import { useHistoryStore } from "@/stores/historyStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useSparkSettings } from "@/stores/sparkSettings";
import type { HistoryCard } from "@/domain/history/types";

function seedCompleteCard(partial: Partial<HistoryCard> & Pick<HistoryCard, "id" | "content">) {
  const card: HistoryCard = {
    projectId: "p1",
    tool: "continuity",
    label: "Continuity Coach",
    promptSummary: "test",
    status: "complete",
    chiclets: [],
    removedChicletIds: [],
    createdAt: new Date().toISOString(),
    ...partial,
  };
  useHistoryStore.setState({ cards: [card] } as never);
}

describe("runContinuityCoach excludeFromAi", () => {
  beforeEach(() => {
    vi.mocked(runGeneration).mockClear();
    vi.mocked(runGeneration).mockResolvedValue("card-1");
    vi.mocked(getRewriteSourceText).mockReturnValue(null);
    vi.mocked(getExactEditorSelection).mockReturnValue(null);
    vi.mocked(getRecentEditorText).mockReturnValue(
      "recent research prose that must not leak",
    );
    useBibleStore.setState({ enabled: false } as never);
    useSettingsStore.setState({ defaultMaxTokens: 800 } as never);
    useSparkSettings.setState({ pendingSource: null } as never);
    useHistoryStore.setState({ cards: [] } as never);
    useProjectStore.setState({
      activeDocumentId: "doc-1",
      documents: [
        {
          id: "doc-1",
          projectId: "p1",
          title: "Research",
          kind: "document",
          body: "secret notes",
          excludeFromAi: true,
          sortOrder: 0,
          parentId: null,
          createdAt: "",
          updatedAt: "",
          deletedAt: null,
        },
      ],
    } as never);
  });

  it("skips recent editor lookback when active doc is excludeFromAi", async () => {
    await expect(runContinuityCoach()).rejects.toThrow(
      /Select a passage or write some prose/i,
    );
    expect(runGeneration).not.toHaveBeenCalled();
    expect(getRecentEditorText).not.toHaveBeenCalled();
  });

  it("still accepts explicit text when excludeFromAi", async () => {
    seedCompleteCard({
      id: "card-1",
      content: "No continuity issues found.\n\n## Contradictions\nNone found.",
    });
    const result = await runContinuityCoach({ text: "Explicit passage for coach." });
    expect(runGeneration).toHaveBeenCalledTimes(1);
    const call = vi.mocked(runGeneration).mock.calls[0][0];
    expect(call.userPrompt).toMatch(/Explicit passage/);
    expect(result).toContain("No continuity issues");
    expect(result).not.toBe("card-1");
  });

  it("uses recent editor when document is AI-eligible", async () => {
    useProjectStore.setState({
      activeDocumentId: "doc-1",
      documents: [
        {
          id: "doc-1",
          projectId: "p1",
          title: "Chapter",
          kind: "document",
          body: "story",
          excludeFromAi: false,
          sortOrder: 0,
          parentId: null,
          createdAt: "",
          updatedAt: "",
          deletedAt: null,
        },
      ],
    } as never);
    seedCompleteCard({
      id: "card-1",
      content: "Checked recent prose.\n\n## Contradictions\nNone found.",
    });
    const result = await runContinuityCoach();
    expect(getRecentEditorText).toHaveBeenCalled();
    expect(runGeneration).toHaveBeenCalledTimes(1);
    expect(result).toContain("Checked recent prose");
    expect(result).not.toBe("card-1");
  });

  it("returns History card content, not the card id (HS-001)", async () => {
    const cardId = "card-uuid-abc";
    vi.mocked(runGeneration).mockResolvedValue(cardId);
    seedCompleteCard({
      id: cardId,
      content:
        "No continuity issues found.\n\n## Contradictions\nNone found.",
    });
    const result = await runContinuityCoach({ text: "A short passage to check." });
    expect(result).toContain("No continuity issues");
    expect(result).not.toBe(cardId);
  });

  it("strips false-clean lead from returned notes and History card (SS-CONT-001)", async () => {
    const dirty = [
      "No continuity issues found.",
      "",
      "## Contradictions",
      "Men-in-black vs Bible timeline.",
      "",
      "## Continuity flags",
      "Bolt box still present.",
      "",
      "## Open questions",
      "None found.",
      "",
      "## Author asks",
      "None found.",
    ].join("\n");
    seedCompleteCard({ id: "card-1", content: dirty });
    const result = await runContinuityCoach({ text: "Passage with issues." });
    expect(result.toLowerCase()).not.toMatch(/^no continuity issues found/);
    expect(result).toContain("Men-in-black");
    expect(result).toContain("Bolt box");
    const card = useHistoryStore.getState().cards.find((c) => c.id === "card-1");
    expect(card?.content.toLowerCase()).not.toMatch(/^no continuity issues found/);
    expect(card?.content).toContain("Men-in-black");
  });
});
