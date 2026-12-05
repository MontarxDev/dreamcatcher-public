/**
 * Update outline summary from linked chapter — trust + apply helpers.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { emptyStoryBibleData } from "@/domain/bible/types";
import {
  applyOutlineChapterSummary,
  outlineSummaryOverwriteNeedsConfirm,
  resolveLinkedChapterPlain,
  updateOutlineSummaryFromChapter,
} from "@/domain/bible/updateOutlineSummaryFromChapter";
import {
  acceptBibleFieldSuggestion,
  bibleSuggestAcceptLabel,
} from "@/domain/bible/suggestBibleField";

const bibleState = {
  data: emptyStoryBibleData(),
  setData: (d: ReturnType<typeof emptyStoryBibleData>) => {
    bibleState.data = d;
  },
  enabled: true,
};

vi.mock("@/stores/bibleStore", () => ({
  useBibleStore: {
    getState: () => bibleState,
    setState: (partial: Partial<typeof bibleState>) => {
      Object.assign(bibleState, partial);
    },
  },
}));

vi.mock("@/ai/router", () => ({
  callAI: vi.fn(),
}));

import { callAI } from "@/ai/router";
import { useHistoryStore } from "@/stores/historyStore";
import { useProjectStore } from "@/stores/projectStore";

function seedOutline(opts: {
  outlineId?: string;
  summary?: string;
  documentId?: string;
}) {
  const data = emptyStoryBibleData();
  data.plot.outlineChapters = [
    {
      id: opts.outlineId ?? "och-1",
      title: "Harbor Arrival",
      summary: opts.summary ?? "",
      pov: "Ava",
      tense: "Past",
      documentId: opts.documentId,
    },
    {
      id: "och-2",
      title: "Other",
      summary: "keep me",
      pov: "",
      tense: "Past",
    },
  ];
  bibleState.data = data;
  bibleState.enabled = true;
}

function seedDoc(opts: {
  id?: string;
  body?: string;
  title?: string;
  excludeFromAi?: boolean;
  deletedAt?: string | null;
}) {
  useProjectStore.setState({
    activeProjectId: "proj-1",
    documents: [
      {
        id: opts.id ?? "doc-1",
        projectId: "proj-1",
        kind: "document",
        title: opts.title ?? "Ch 1",
        body:
          opts.body ??
          "<p>The ship docks at dusk. Ava watches the harbor.</p>",
        parentId: null,
        sortOrder: 0,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
        excludeFromAi: opts.excludeFromAi ?? false,
        deletedAt: opts.deletedAt ?? null,
      },
    ],
  } as never);
}

describe("outlineSummaryOverwriteNeedsConfirm", () => {
  it("false when existing summary empty/whitespace", () => {
    expect(outlineSummaryOverwriteNeedsConfirm("")).toBe(false);
    expect(outlineSummaryOverwriteNeedsConfirm("   ")).toBe(false);
  });

  it("true when existing summary has text", () => {
    expect(outlineSummaryOverwriteNeedsConfirm("Ship docks")).toBe(true);
  });
});

describe("applyOutlineChapterSummary", () => {
  beforeEach(() => {
    seedOutline({ documentId: "doc-1", summary: "old" });
  });

  it("writes only that row summary; leaves title/pov/tense/documentId and other rows", () => {
    expect(applyOutlineChapterSummary("och-1", "New synopsis text")).toBe(true);
    const chapters = bibleState.data.plot.outlineChapters;
    expect(chapters[0]).toMatchObject({
      id: "och-1",
      title: "Harbor Arrival",
      summary: "New synopsis text",
      pov: "Ava",
      tense: "Past",
      documentId: "doc-1",
    });
    expect(chapters[1]?.summary).toBe("keep me");
  });

  it("returns false for blank suggestion or missing chapter", () => {
    expect(applyOutlineChapterSummary("och-1", "  ")).toBe(false);
    expect(applyOutlineChapterSummary("missing", "x")).toBe(false);
  });
});

describe("resolveLinkedChapterPlain", () => {
  beforeEach(() => {
    seedOutline({ documentId: "doc-1" });
    seedDoc({});
  });

  it("returns plain text from linked document body", () => {
    const r = resolveLinkedChapterPlain("och-1");
    expect(r.plain).toContain("ship docks");
    expect(r.chapterTitle).toBe("Harbor Arrival");
    expect(r.documentTitle).toBe("Ch 1");
  });

  it("throws when no documentId", () => {
    seedOutline({ documentId: undefined });
    expect(() => resolveLinkedChapterPlain("och-1")).toThrow(/link/i);
  });

  it("throws when document missing", () => {
    seedOutline({ documentId: "gone" });
    expect(() => resolveLinkedChapterPlain("och-1")).toThrow(/not found/i);
  });

  it("throws when body empty", () => {
    seedDoc({ body: "<p>  </p>" });
    expect(() => resolveLinkedChapterPlain("och-1")).toThrow(/empty/i);
  });

  it("throws when document excludeFromAi", () => {
    seedDoc({ excludeFromAi: true });
    expect(() => resolveLinkedChapterPlain("och-1")).toThrow(/exclude/i);
  });
});

describe("acceptBibleFieldSuggestion · outlineChapterSummary", () => {
  beforeEach(() => {
    seedOutline({ summary: "old beats", documentId: "doc-1" });
  });

  it("overwrites only the target outline summary", () => {
    expect(
      acceptBibleFieldSuggestion(
        { kind: "outlineChapterSummary", outlineChapterId: "och-1" },
        "Fresh synopsis",
      ),
    ).toBe(true);
    const chapters = bibleState.data.plot.outlineChapters;
    expect(chapters[0]?.summary).toBe("Fresh synopsis");
    expect(chapters[0]?.title).toBe("Harbor Arrival");
    expect(chapters[1]?.summary).toBe("keep me");
  });

  it("accept label is Accept into outline summary", () => {
    expect(
      bibleSuggestAcceptLabel({
        kind: "outlineChapterSummary",
        outlineChapterId: "och-1",
      }),
    ).toBe("Accept into outline summary");
  });
});

describe("updateOutlineSummaryFromChapter", () => {
  beforeEach(() => {
    vi.mocked(callAI).mockReset();
    useHistoryStore.setState({
      cards: [],
      activeAbort: null,
    } as never);
    seedOutline({ documentId: "doc-1", summary: "" });
    seedDoc({});
  });

  it("creates bible-suggest History card with outlineChapterSummary target; does not write Bible until accept", async () => {
    vi.mocked(callAI).mockResolvedValue({
      kind: "text",
      text: "Ava watches the harbor as the ship docks.",
    });

    const text = await updateOutlineSummaryFromChapter("och-1");
    expect(text).toContain("harbor");

    const cards = useHistoryStore.getState().cards;
    expect(cards).toHaveLength(1);
    expect(cards[0]?.tool).toBe("bible-suggest");
    expect(cards[0]?.bibleSuggestTarget).toEqual({
      kind: "outlineChapterSummary",
      outlineChapterId: "och-1",
    });
    expect(cards[0]?.status).toBe("complete");
    expect(cards[0]?.content).toContain("harbor");

    // Never silent write
    expect(bibleState.data.plot.outlineChapters[0]?.summary).toBe("");
  });

  it("fails History card when AI errors", async () => {
    vi.mocked(callAI).mockRejectedValue(new Error("offline"));
    await expect(updateOutlineSummaryFromChapter("och-1")).rejects.toThrow(
      /offline/,
    );
    expect(useHistoryStore.getState().cards[0]?.status).toBe("error");
  });
});
