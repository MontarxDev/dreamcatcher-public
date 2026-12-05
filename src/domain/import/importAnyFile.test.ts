import { describe, expect, it } from "vitest";
import { detectFormat } from "@/domain/import/detectFormat";
import {
  importShouldOfferAnalyzeCta,
  importSuccessMessage,
} from "@/domain/import/importAnyFile";

describe("importAnyFile helpers", () => {
  it("routes docx as manuscript format", () => {
    expect(detectFormat("novel.docx")).toBe("docx");
  });

  it("formats manuscript success toast", () => {
    expect(
      importSuccessMessage({
        kind: "manuscript",
        projectName: "My Book",
        chapterCount: 3,
      }),
    ).toBe("Imported “My Book” (3 chapters)");
  });

  it("formats project zip success toast", () => {
    expect(
      importSuccessMessage({ kind: "projectzip", projectName: "Backup" }),
    ).toBe("Imported “Backup”");
  });

  it("mentions bible apply count and drops analyze CTA", () => {
    const result = {
      kind: "manuscript" as const,
      projectName: "My Book",
      chapterCount: 3,
      analyzeRan: true,
      bibleEntriesApplied: 12,
      styleEntriesApplied: 0,
    };
    expect(importSuccessMessage(result)).toContain("12 Story Bible entries");
    expect(importSuccessMessage(result)).toContain("writing style");
    expect(importShouldOfferAnalyzeCta(result)).toBe(false);
  });

  it("mentions writing-style tones when applied", () => {
    const result = {
      kind: "manuscript" as const,
      projectName: "My Book",
      chapterCount: 3,
      analyzeRan: true,
      bibleEntriesApplied: 5,
      styleEntriesApplied: 2,
    };
    const msg = importSuccessMessage(result);
    expect(msg).toContain("5 Story Bible entries");
    expect(msg).toContain("2 writing-style tones");
    expect(importShouldOfferAnalyzeCta(result)).toBe(false);
  });

  it("keeps Analyze CTA when Analyze was skipped offline", () => {
    const result = {
      kind: "manuscript" as const,
      projectName: "My Book",
      chapterCount: 2,
    };
    expect(importShouldOfferAnalyzeCta(result)).toBe(true);
  });

  it("does not claim Bible updated on analyzeError", () => {
    const result = {
      kind: "manuscript" as const,
      projectName: "My Book",
      chapterCount: 1,
      analyzeRan: true,
      analyzeError: "timeout",
      bibleEntriesApplied: 0,
    };
    expect(importSuccessMessage(result)).toContain("Analyze incomplete");
    expect(importSuccessMessage(result)).toContain("writing style may be partial");
    expect(importSuccessMessage(result)).not.toContain("Applied");
    expect(importShouldOfferAnalyzeCta(result)).toBe(true);
  });
});
