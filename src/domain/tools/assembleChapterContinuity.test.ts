import { describe, expect, it } from "vitest";
import type { OutlineChapter } from "@/domain/bible/types";
import {
  assembleChapterContinuity,
  CHAPTER_CONTINUITY_CHICLET_PREFIX,
  CHAPTER_CONTINUITY_MAX_DOCS,
  CHAPTER_CONTINUITY_MAX_WORDS,
  collectPriorContinuityCandidates,
  resolveActiveOutlineIndex,
  takeTrailingWords,
  type ContinuityDocument,
} from "@/domain/tools/assembleChapterContinuity";

function och(
  id: string,
  title: string,
  patch: Partial<OutlineChapter> = {},
): OutlineChapter {
  return {
    id,
    title,
    summary: patch.summary ?? "",
    documentId: patch.documentId,
    pov: patch.pov ?? "",
    tense: patch.tense ?? "Past",
  };
}

function doc(
  id: string,
  title: string,
  body: string,
  patch: Partial<ContinuityDocument> = {},
): ContinuityDocument {
  return {
    id,
    title,
    body,
    kind: "document",
    ...patch,
  };
}

function words(n: number, prefix = "w"): string {
  return Array.from({ length: n }, (_, i) => `${prefix}${i}`).join(" ");
}

describe("takeTrailingWords", () => {
  it("keeps the end of long text", () => {
    const t = takeTrailingWords(words(100, "a"), 10);
    expect(t.truncated).toBe(true);
    expect(t.wordCount).toBe(10);
    expect(t.text.startsWith("a90")).toBe(true);
    expect(t.text.endsWith("a99")).toBe(true);
  });

  it("returns full short text", () => {
    const t = takeTrailingWords("one two three", 10);
    expect(t.truncated).toBe(false);
    expect(t.wordCount).toBe(3);
  });
});

describe("resolveActiveOutlineIndex", () => {
  const outline = [
    och("o1", "Ch1", { documentId: "d1" }),
    och("o2", "Ch2", { documentId: "d2" }),
    och("o3", "Ch3", { documentId: "d3" }),
  ];

  it("finds linked active chapter", () => {
    expect(resolveActiveOutlineIndex(outline, "d2")).toBe(1);
  });

  it("treats null active as end of outline (full chapter draft path)", () => {
    expect(resolveActiveOutlineIndex(outline, null)).toBe(3);
  });

  it("treats unlinked active as null (inject nothing — no future spoilers)", () => {
    expect(resolveActiveOutlineIndex(outline, "orphan")).toBeNull();
  });

  it("prefers activeOutlineChapterId over doc id (soft bind / Draft)", () => {
    expect(resolveActiveOutlineIndex(outline, "d3", "o2")).toBe(1);
    expect(resolveActiveOutlineIndex(outline, null, "o1")).toBe(0);
    // Unlinked chapter still scopes by outline row
    const mixed = [
      och("o1", "Ch1", { documentId: "d1" }),
      och("o2", "Ch2"),
      och("o3", "Ch3", { documentId: "d3" }),
    ];
    expect(resolveActiveOutlineIndex(mixed, null, "o2")).toBe(1);
  });

  it("falls through when outline id is unknown", () => {
    expect(resolveActiveOutlineIndex(outline, "d2", "missing")).toBe(1);
    expect(resolveActiveOutlineIndex(outline, null, "missing")).toBe(3);
  });
});

describe("collectPriorContinuityCandidates", () => {
  it("collects prior linked docs in outline order", () => {
    const outline = [
      och("o1", "Ch1", { documentId: "d1" }),
      och("o2", "Ch2", { documentId: "d2" }),
      och("o3", "Ch3", { documentId: "d3" }),
    ];
    const documents = [
      doc("d1", "One", "alpha beta"),
      doc("d2", "Two", "gamma delta"),
      doc("d3", "Three", "epsilon"),
    ];
    const c = collectPriorContinuityCandidates({
      activeDocId: "d3",
      outlineChapters: outline,
      documents,
    });
    expect(c.map((x) => x.documentId)).toEqual(["d1", "d2"]);
    expect(c.every((x) => x.kind === "document")).toBe(true);
  });

  it("skips excludeFromAi documents", () => {
    const outline = [
      och("o1", "Ch1", { documentId: "d1" }),
      och("o2", "Ch2", { documentId: "d2" }),
      och("o3", "Ch3", { documentId: "d3" }),
    ];
    const documents = [
      doc("d1", "One", "alpha beta", { excludeFromAi: true }),
      doc("d2", "Two", "gamma delta"),
      doc("d3", "Three", "epsilon"),
    ];
    const c = collectPriorContinuityCandidates({
      activeDocId: "d3",
      outlineChapters: outline,
      documents,
    });
    expect(c.map((x) => x.documentId)).toEqual(["d2"]);
  });

  it("falls back to outline summary when link missing", () => {
    const outline = [
      och("o1", "Ch1", { summary: "Hero leaves town" }),
      och("o2", "Ch2", { documentId: "d2" }),
    ];
    const documents = [doc("d2", "Two", "body text here")];
    const c = collectPriorContinuityCandidates({
      activeDocId: "d2",
      outlineChapters: outline,
      documents,
    });
    expect(c).toHaveLength(1);
    expect(c[0]!.kind).toBe("summary");
    expect(c[0]!.plain).toBe("Hero leaves town");
    expect(c[0]!.chicletId).toBe(`${CHAPTER_CONTINUITY_CHICLET_PREFIX}outline:o1`);
  });

  it("honors excludeIds chiclet removals", () => {
    const outline = [
      och("o1", "Ch1", { documentId: "d1" }),
      och("o2", "Ch2", { documentId: "d2" }),
    ];
    const documents = [
      doc("d1", "One", "alpha"),
      doc("d2", "Two", "beta"),
    ];
    const c = collectPriorContinuityCandidates({
      activeDocId: "d2",
      outlineChapters: outline,
      documents,
      excludeIds: [`${CHAPTER_CONTINUITY_CHICLET_PREFIX}doc:d1`],
    });
    expect(c).toHaveLength(0);
  });

  it("returns no candidates when active doc is not outline-linked", () => {
    const outline = [
      och("o1", "Ch1", { documentId: "d1" }),
      och("o2", "Ch2", { documentId: "d2" }),
    ];
    const documents = [
      doc("d1", "One", "alpha"),
      doc("d2", "Two", "beta"),
      doc("orphan", "Scratch", "notes"),
    ];
    const c = collectPriorContinuityCandidates({
      activeDocId: "orphan",
      outlineChapters: outline,
      documents,
    });
    expect(c).toEqual([]);
  });
});

describe("assembleChapterContinuity", () => {
  it("returns empty when no prior material", () => {
    const r = assembleChapterContinuity({
      activeDocId: "d1",
      outlineChapters: [och("o1", "Ch1", { documentId: "d1" })],
      documents: [doc("d1", "One", "only active")],
    });
    expect(r.block).toBe("");
    expect(r.sources).toEqual([]);
    expect(r.chiclets).toEqual([]);
  });

  it("injects linked Ch1–2 when writing Ch3 with chiclets", () => {
    const outline = [
      och("o1", "Ch1", { documentId: "d1" }),
      och("o2", "Ch2", { documentId: "d2" }),
      och("o3", "Ch3", { documentId: "d3" }),
    ];
    const documents = [
      doc("d1", "Dawn", "sunrise on the ridge"),
      doc("d2", "Dusk", "campfire under stars"),
      doc("d3", "Night", "owl call"),
    ];
    const r = assembleChapterContinuity({
      activeDocId: "d3",
      outlineChapters: outline,
      documents,
    });
    expect(r.sources.map((s) => s.documentId)).toEqual(["d1", "d2"]);
    expect(r.block).toContain("Chapter Continuity");
    expect(r.block).toContain("sunrise on the ridge");
    expect(r.block).toContain("campfire under stars");
    expect(r.block).not.toContain("owl call");
    expect(r.chiclets).toHaveLength(2);
    expect(r.chiclets[0]!.kind).toBe("chapter");
    expect(r.chiclets[0]!.label).toContain("Dawn");
    expect(r.chiclets[1]!.label).toContain("Dusk");
    expect(r.totalWords).toBeGreaterThan(0);
  });

  it("respects maxDocs and prefers most recent priors", () => {
    const outline = Array.from({ length: 5 }, (_, i) =>
      och(`o${i}`, `Ch${i}`, { documentId: `d${i}` }),
    );
    const documents = Array.from({ length: 5 }, (_, i) =>
      doc(`d${i}`, `Doc${i}`, `body${i} text${i}`),
    );
    // active is last
    const r = assembleChapterContinuity({
      activeDocId: "d4",
      outlineChapters: outline,
      documents,
      maxDocs: 2,
    });
    expect(r.sources).toHaveLength(2);
    expect(r.sources.map((s) => s.documentId)).toEqual(["d2", "d3"]);
    expect(r.truncated).toBe(true);
  });

  it("respects maxWords with trailing window on newest first", () => {
    const outline = [
      och("o1", "Ch1", { documentId: "d1" }),
      och("o2", "Ch2", { documentId: "d2" }),
      och("o3", "Ch3", { documentId: "d3" }),
    ];
    const documents = [
      doc("d1", "Old", words(50, "old")),
      doc("d2", "New", words(50, "new")),
      doc("d3", "Active", "active body"),
    ];
    const r = assembleChapterContinuity({
      activeDocId: "d3",
      outlineChapters: outline,
      documents,
      maxWords: 30,
    });
    // Newest prior (d2) gets full/partial first; older may be partial or dropped
    expect(r.totalWords).toBeLessThanOrEqual(30);
    expect(r.sources.some((s) => s.documentId === "d2")).toBe(true);
    expect(r.truncated).toBe(true);
    // Chronological emission
    const ids = r.sources.map((s) => s.documentId);
    if (ids.length === 2) {
      expect(ids).toEqual(["d1", "d2"]);
    }
  });

  it("when activeDocId is null includes all linked chapters (unbound path)", () => {
    const outline = [
      och("o1", "Ch1", { documentId: "d1" }),
      och("o2", "Ch2", { documentId: "d2" }),
    ];
    const documents = [
      doc("d1", "One", "first chapter body"),
      doc("d2", "Two", "second chapter body"),
    ];
    const r = assembleChapterContinuity({
      activeDocId: null,
      outlineChapters: outline,
      documents,
    });
    expect(r.sources).toHaveLength(2);
    expect(r.block).toContain("first chapter body");
    expect(r.block).toContain("second chapter body");
  });

  it("soft bind outline id scopes priors without a linked documentId", () => {
    const outline = [
      och("o1", "Ch1", { documentId: "d1" }),
      och("o2", "Ch2"), // drafting this chapter — no doc yet
      och("o3", "Ch3", { documentId: "d3" }),
    ];
    const documents = [
      doc("d1", "One", "first chapter body"),
      doc("d3", "Three", "future must not inject"),
    ];
    const r = assembleChapterContinuity({
      activeDocId: null,
      activeOutlineChapterId: "o2",
      outlineChapters: outline,
      documents,
    });
    expect(r.sources).toHaveLength(1);
    expect(r.block).toContain("first chapter body");
    expect(r.block).not.toContain("future must not inject");
  });

  it("when activeDocId is set but unlinked injects nothing (P0-04)", () => {
    const outline = [
      och("o1", "Ch1", { documentId: "d1" }),
      och("o2", "Ch2", { documentId: "d2" }),
      och("o3", "Ch3", { documentId: "d3" }),
    ];
    const documents = [
      doc("d1", "One", "past chapter body"),
      doc("d2", "Two", "future spoilers here"),
      doc("d3", "Three", "more future"),
      doc("scratch", "Notes", "unlinked working doc"),
    ];
    const r = assembleChapterContinuity({
      activeDocId: "scratch",
      outlineChapters: outline,
      documents,
    });
    expect(r.block).toBe("");
    expect(r.sources).toEqual([]);
    expect(r.chiclets).toEqual([]);
    expect(r.totalWords).toBe(0);
    expect(r.truncated).toBe(false);
  });

  it("strips HTML from document bodies", () => {
    const r = assembleChapterContinuity({
      activeDocId: "d2",
      outlineChapters: [
        och("o1", "Ch1", { documentId: "d1" }),
        och("o2", "Ch2", { documentId: "d2" }),
      ],
      documents: [
        doc("d1", "One", "<p>Hello <b>world</b></p>"),
        doc("d2", "Two", "active"),
      ],
    });
    expect(r.block).toContain("Hello world");
    expect(r.block).not.toContain("<p>");
  });

  it("exports Q6 budget constants", () => {
    expect(CHAPTER_CONTINUITY_MAX_WORDS).toBe(20_000);
    expect(CHAPTER_CONTINUITY_MAX_DOCS).toBe(25);
  });
});
