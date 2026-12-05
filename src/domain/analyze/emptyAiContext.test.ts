import { describe, expect, it } from "vitest";
import {
  emptyAiContextBanner,
  emptyProseBanner,
} from "@/domain/analyze/emptyAiContext";

const chapters = [
  { id: "a", title: "One", kind: "document", excludeFromAi: true },
  { id: "b", title: "Two", kind: "document", excludeFromAi: true },
];

describe("emptyAiContextBanner", () => {
  it("returns null when preview has words", () => {
    expect(
      emptyAiContextBanner({
        previewWords: 10,
        previewChapters: 1,
        scope: "project",
        documents: chapters,
      }),
    ).toBeNull();
  });

  it("flags project when all chapters are excluded", () => {
    const banner = emptyAiContextBanner({
      previewWords: 0,
      previewChapters: 0,
      scope: "project",
      documents: chapters,
    });
    expect(banner?.title).toBe("No chapters in AI context");
    expect(banner?.help).toMatch(/eye toggle/i);
  });

  it("flags document scope when active chapter is excluded", () => {
    const banner = emptyAiContextBanner({
      previewWords: 0,
      previewChapters: 0,
      scope: "document",
      documents: [
        { id: "a", title: "One", kind: "document", excludeFromAi: true },
        { id: "b", title: "Two", kind: "document", excludeFromAi: false },
      ],
      activeDocumentId: "a",
    });
    expect(banner?.title).toBe("No chapters in AI context");
    expect(banner?.help).toMatch(/This chapter is excluded/i);
  });

  it("returns null when chapters exist but are merely empty (not excluded)", () => {
    expect(
      emptyAiContextBanner({
        previewWords: 0,
        previewChapters: 0,
        scope: "project",
        documents: [
          { id: "a", title: "One", kind: "document", excludeFromAi: false },
        ],
      }),
    ).toBeNull();
  });

  it("returns null for selection scope", () => {
    expect(
      emptyAiContextBanner({
        previewWords: 0,
        previewChapters: 0,
        scope: "selection",
        documents: chapters,
      }),
    ).toBeNull();
  });

  it("flags documents scope when all selected chapters are excluded", () => {
    const banner = emptyAiContextBanner({
      previewWords: 0,
      previewChapters: 0,
      scope: "documents",
      documents: [
        { id: "a", title: "One", kind: "document", excludeFromAi: true },
        { id: "b", title: "Two", kind: "document", excludeFromAi: true },
        { id: "c", title: "Three", kind: "document", excludeFromAi: false },
      ],
      selectedDocumentIds: ["a", "b"],
    });
    expect(banner?.title).toBe("No chapters in AI context");
    expect(banner?.help).toMatch(/Selected chapters are excluded/i);
  });

  it("returns null for documents scope when nothing is selected", () => {
    expect(
      emptyAiContextBanner({
        previewWords: 0,
        previewChapters: 0,
        scope: "documents",
        documents: chapters,
        selectedDocumentIds: [],
      }),
    ).toBeNull();
  });

  it("returns null for documents scope when preview has eligible content", () => {
    expect(
      emptyAiContextBanner({
        previewWords: 50,
        previewChapters: 1,
        scope: "documents",
        documents: [
          { id: "a", title: "One", kind: "document", excludeFromAi: true },
          { id: "b", title: "Two", kind: "document", excludeFromAi: false },
        ],
        selectedDocumentIds: ["a", "b"],
      }),
    ).toBeNull();
  });
});

describe("emptyProseBanner", () => {
  it("returns recovery copy when words are 0 and not an exclude case", () => {
    const banner = emptyProseBanner({
      previewWords: 0,
      emptyAiBanner: null,
    });
    expect(banner?.title).toBe("Nothing to analyze");
    expect(banner?.help).toMatch(/Write in the chapter|prose|scope/i);
  });

  it("returns null when empty-AI exclude banner already applies", () => {
    expect(
      emptyProseBanner({
        previewWords: 0,
        emptyAiBanner: {
          title: "No chapters in AI context",
          help: "excluded",
        },
      }),
    ).toBeNull();
  });

  it("returns null when preview has words", () => {
    expect(
      emptyProseBanner({ previewWords: 12, emptyAiBanner: null }),
    ).toBeNull();
  });
});

