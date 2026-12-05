import { unzipSync, strFromU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { chaptersForExport } from "@/domain/export/exportManuscript";
import {
  buildManuscriptFile,
  chaptersToMarkdown,
  chaptersToPlainText,
} from "@/domain/export/manuscriptFormats";
import type { DocumentNode } from "@/domain/projects/types";

const chapters = [
  { title: "The Harbor", body: "<p>Mara counted the boats.</p><p>Fog sat on the water.</p>" },
  { title: "", body: "<h2>Ignored inner heading</h2><p>A second chapter.</p>" },
];

describe("manuscript export", () => {
  it("writes markdown and plain text with chapter headings", () => {
    const md = chaptersToMarkdown("Night Book", chapters);
    expect(md.startsWith("# Night Book")).toBe(true);
    expect(md).toContain("## The Harbor");
    expect(md).toContain("Mara counted the boats.");
    expect(md).toContain("## Chapter 2");
    expect(md).toContain("A second chapter.");
    expect(md).not.toContain("<p>");

    const txt = chaptersToPlainText("Night Book", chapters);
    expect(txt).toContain("Night Book");
    expect(txt).toContain("The Harbor");
    expect(txt).toContain("Fog sat on the water.");
    expect(txt).not.toContain("##");
  });

  it("builds a docx whose document xml names each chapter", () => {
    const file = buildManuscriptFile("docx", "Night Book", chapters);
    expect(file.filename).toBe("Night_Book.docx");
    const unzipped = unzipSync(file.bytes);
    const xml = strFromU8(unzipped["word/document.xml"]!);
    expect(xml).toContain("Night Book");
    expect(xml).toContain("The Harbor");
    expect(xml).toContain("Mara counted the boats.");
    expect(xml).toContain("Chapter 2");
    expect(xml).toContain("A second chapter.");
  });

  it("builds a pdf that starts with the pdf header and the chapter title", () => {
    const file = buildManuscriptFile("pdf", "Night Book", chapters);
    const text = strFromU8(file.bytes);
    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text).toContain("Night Book");
    expect(text).toContain("The Harbor");
    expect(text).toContain("Mara counted the boats.");
    expect(text).toContain("%%EOF");
  });

  it("builds an epub with an uncompressed mimetype and chapter xhtml", () => {
    const file = buildManuscriptFile("epub", "Night Book", chapters);
    expect(file.bytes[8]).toBe(0);
    expect(file.bytes[9]).toBe(0);
    const unzipped = unzipSync(file.bytes);
    expect(strFromU8(unzipped.mimetype!)).toBe("application/epub+zip");
    const chapter = strFromU8(unzipped["OEBPS/chap1.xhtml"]!);
    expect(chapter).toContain("The Harbor");
    expect(chapter).toContain("Fog sat on the water.");
    expect(strFromU8(unzipped["OEBPS/chap2.xhtml"]!)).toContain("Chapter 2");
  });

  it("exports live chapters in order and skips binned folders", () => {
    const doc = (partial: Partial<DocumentNode> & Pick<DocumentNode, "id" | "title" | "sortOrder">): DocumentNode => ({
      projectId: "p1",
      kind: "document",
      body: `<p>${partial.title}</p>`,
      createdAt: "",
      updatedAt: "",
      ...partial,
    });
    const chapters = chaptersForExport(
      [
        doc({ id: "b", title: "Second", sortOrder: 2 }),
        doc({ id: "folder", title: "Notes", sortOrder: 0, kind: "folder" }),
        doc({ id: "gone", title: "Binned", sortOrder: 1, deletedAt: "2026-01-01" }),
        doc({ id: "a", title: "First", sortOrder: 1 }),
        doc({ id: "other", title: "Elsewhere", sortOrder: 0, projectId: "p2" }),
      ],
      "p1",
    );
    expect(chapters.map((c) => c.title)).toEqual(["First", "Second"]);
  });

  it("keeps markdown unicode that the basic pdf font simplifies", () => {
    const chapter = [{ title: "Quotes", body: "<p>She said “hello” — then left…</p>" }];
    expect(chaptersToMarkdown("Book", chapter)).toContain("“hello”");
    const pdf = strFromU8(buildManuscriptFile("pdf", "Book", chapter).bytes);
    expect(pdf).toContain('She said "hello" - then left...');
  });
});
