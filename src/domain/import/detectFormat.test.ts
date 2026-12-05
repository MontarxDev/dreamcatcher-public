import { describe, expect, it } from "vitest";
import {
  detectFormat,
  isManuscriptFormat,
  isProjectZipFormat,
  projectNameFromFilename,
} from "@/domain/import/detectFormat";

describe("detectFormat", () => {
  it("detects common extensions", () => {
    expect(detectFormat("Novel.docx")).toBe("docx");
    expect(detectFormat("old.doc")).toBe("doc");
    expect(detectFormat("book.pdf")).toBe("pdf");
    expect(detectFormat("notes.txt")).toBe("txt");
    expect(detectFormat("readme.md")).toBe("md");
    expect(detectFormat("novel.odt")).toBe("odt");
    expect(detectFormat("novel.bin", "application/vnd.oasis.opendocument.text")).toBe("odt");
    expect(detectFormat("backup.zip")).toBe("projectzip");
    expect(detectFormat("data.json")).toBe("json");
    expect(detectFormat("legacy.foo")).toBe("unknown");
  });

  it("classifies manuscript vs project zip", () => {
    expect(isManuscriptFormat("docx")).toBe(true);
    expect(isManuscriptFormat("odt")).toBe(true);
    expect(isManuscriptFormat("doc")).toBe(false);
    expect(isProjectZipFormat("projectzip")).toBe(true);
    expect(isProjectZipFormat("json")).toBe(true);
  });

  it("derives project name", () => {
    expect(projectNameFromFilename("My_Story.docx")).toBe("My Story");
  });
});
