import { describe, expect, it } from "vitest";
import {
  splitIntoChapters,
  splitIntoChaptersWithConfidence,
} from "@/domain/import/splitChapters";

describe("splitIntoChapters", () => {
  it("returns single chapter when no markers", () => {
    const ch = splitIntoChapters({
      plainText: "Once upon a time.\n\nThe end.",
      defaultTitle: "Story",
    });
    expect(ch).toHaveLength(1);
    expect(ch[0].title).toBe("Story");
    expect(ch[0].html).toContain("Once upon a time");
  });

  it("splits on Chapter headings", () => {
    const text = [
      "Chapter 1: Beginnings",
      "Ada walked in.",
      "",
      "Chapter 2: Middles",
      "Charles followed.",
    ].join("\n");
    const ch = splitIntoChapters({ plainText: text, defaultTitle: "Book" });
    expect(ch.length).toBeGreaterThanOrEqual(2);
    expect(ch[0].title.toLowerCase()).toContain("chapter 1");
    expect(ch[1].title.toLowerCase()).toContain("chapter 2");
  });

  it("collapses bare form-feed page breaks into one chapter", () => {
    const ch = splitIntoChapters({
      plainText: "Part one text\fPart two text",
      defaultTitle: "Book",
    });
    expect(ch).toHaveLength(1);
    expect(ch[0].title).toBe("Book");
  });

  it("splits on markdown h1", () => {
    const ch = splitIntoChapters({
      plainText: "# Opening\nHello\n\n# Later\nGoodbye",
      defaultTitle: "Book",
    });
    expect(ch.length).toBeGreaterThanOrEqual(2);
    expect(ch[0].title).toBe("Opening");
  });
});

describe("splitIntoChaptersWithConfidence", () => {
  it("marks clear for multi-chapter Chapter 1/2 headings", () => {
    const text = [
      "Chapter 1: Beginnings",
      "Ada walked in.",
      "",
      "Chapter 2: Middles",
      "Charles followed.",
    ].join("\n");
    const result = splitIntoChaptersWithConfidence({
      plainText: text,
      defaultTitle: "Book",
    });
    expect(result.chapters.length).toBeGreaterThanOrEqual(2);
    expect(result.confidence).toBe("clear");
  });

  it("marks unclear for bare form-feed page breaks (PDF-like)", () => {
    const result = splitIntoChaptersWithConfidence({
      plainText: "Part one text\fPart two text",
      defaultTitle: "Book",
    });
    expect(result.chapters).toHaveLength(1);
    expect(result.chapters[0].title).toBe("Book");
    expect(result.confidence).toBe("unclear");
  });

  it("marks clear for form-feed parts that already have chapter headings", () => {
    const result = splitIntoChaptersWithConfidence({
      plainText: "Chapter 1: One\nAlpha\fChapter 2: Two\nBeta",
      defaultTitle: "Book",
    });
    expect(result.chapters.length).toBeGreaterThanOrEqual(2);
    expect(result.confidence).toBe("clear");
    expect(result.chapters[0].title.toLowerCase()).toContain("chapter 1");
  });

  it("marks unclear for unmarked blob", () => {
    const result = splitIntoChaptersWithConfidence({
      plainText: "Once upon a time.\n\nThe end.",
      defaultTitle: "Story",
    });
    expect(result.chapters).toHaveLength(1);
    expect(result.confidence).toBe("unclear");
  });
});

describe("book title line before the first chapter (docx / txt)", () => {
  const body = [
    "Chapter 1: The Last Lamp",
    "Elias climbed the stairs.",
    "",
    "Chapter 2: The Cartographer",
    "The woman came by ferry.",
  ].join("\n");

  it("a lone short title line becomes the book title, not a Prologue chapter", () => {
    const r = splitIntoChaptersWithConfidence({
      plainText: `The Lamp at Greywater Point\n\n${body}`,
      defaultTitle: "manuscript",
    });
    expect(r.bookTitle).toBe("The Lamp at Greywater Point");
    expect(r.chapters.map((c) => c.title)).toEqual([
      "Chapter 1: The Last Lamp",
      "Chapter 2: The Cartographer",
    ]);
    expect(r.bodyPlain).not.toContain("The Lamp at Greywater Point");
  });

  it("real prologue prose before Chapter 1 is still kept as a Prologue", () => {
    const r = splitIntoChaptersWithConfidence({
      plainText: `It began on a night of storms, long before anyone kept the light.\n\n${body}`,
      defaultTitle: "manuscript",
    });
    expect(r.bookTitle).toBeUndefined();
    expect(r.chapters[0]!.title).toBe("Prologue");
    expect(r.chapters).toHaveLength(3);
  });

  it("a multi-line prologue is kept even when its first line is short", () => {
    const r = splitIntoChaptersWithConfidence({
      plainText: `Prelude\nSome opening words here.\n\n${body}`,
      defaultTitle: "manuscript",
    });
    expect(r.chapters[0]!.title).toBe("Prologue");
    expect(r.bookTitle).toBeUndefined();
  });
});
