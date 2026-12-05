// @vitest-environment node
/**
 * PDF import keeps structure: the 7-chapter journey sample (a real PDF made
 * from the markdown next to it) must split on its own "Chapter N" headings,
 * with paragraphs intact, no heading text left in prose, and no previous
 * chapter's tail at the top of the next one.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { pdfPagesToText, type PdfTextItem } from "@/domain/import/pdfText";
import { splitIntoChaptersWithConfidence } from "@/domain/import/splitChapters";

const dir = path.resolve(__dirname, "__fixtures__");

async function loadPages(file: string): Promise<PdfTextItem[][]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const data = new Uint8Array(fs.readFileSync(path.join(dir, file)));
  const doc = await pdfjs.getDocument({ data }).promise;
  const pages: PdfTextItem[][] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const content = await (await doc.getPage(i)).getTextContent();
    pages.push(content.items.filter((it) => "str" in it) as unknown as PdfTextItem[]);
  }
  return pages;
}

const norm = (s: string) => s.replace(/\s+/g, " ").trim();

describe("pdfPagesToText + split on the 7-chapter sample", () => {
  it("finds exactly the source's 7 chapters, titles, paragraphs and boundaries", async () => {
    const md = fs.readFileSync(path.join(dir, "greywater-point-7ch.md"), "utf8");
    const srcChapters = md
      .split(/^## /m)
      .slice(1)
      .map((c) => {
        const [title, ...rest] = c.split("\n");
        const paras = rest.join("\n").split(/\n{2,}/).map(norm).filter(Boolean);
        return { title: title!.trim(), paras };
      });
    expect(srcChapters).toHaveLength(7);

    const text = pdfPagesToText(await loadPages("greywater-point-7ch.pdf"));
    const r = splitIntoChaptersWithConfidence({ plainText: text, defaultTitle: "manuscript" });

    expect(r.confidence).toBe("clear");
    expect(r.explicitChapterHeadings).toBe(7);
    expect(r.bookTitle).toBe("The Lamp at Greywater Point");
    expect(r.chapters.map((c) => c.title)).toEqual(srcChapters.map((c) => c.title));

    r.chapters.forEach((ch, i) => {
      const body = ch.html
        .split("</p>")
        .map((p) => norm(p.replace(/<[^>]+>/g, " ")))
        .filter(Boolean);
      const src = srcChapters[i]!;
      // No heading text inside prose, and the first paragraph is the source's.
      expect(body.join(" ")).not.toMatch(/Chapter \d+:/);
      expect(body[0]).toBe(src.paras[0]);
      // Last paragraph is the source's last (no tail cut off or borrowed).
      expect(body[body.length - 1]).toBe(src.paras[src.paras.length - 1]);
      // Paragraph structure survives (same count as the source).
      expect(body).toHaveLength(src.paras.length);
    });
  });

  it("joins wrapped lines and splits paragraphs on blank gaps", () => {
    const item = (str: string, y: number, w = 480, x = 50): PdfTextItem => ({
      str,
      transform: [12, 0, 0, 12, x, y],
      width: w,
      height: 12,
    });
    const text = pdfPagesToText([
      [
        item("First line of a paragraph that wraps", 700),
        item("onto a second line.", 686, 120),
        item("A new paragraph after a gap.", 658, 200),
      ],
    ]);
    expect(text).toBe(
      "First line of a paragraph that wraps onto a second line.\n\nA new paragraph after a gap.",
    );
  });

  it("returns empty text for empty pages", () => {
    expect(pdfPagesToText([[], []])).toBe("");
  });
});

describe("parseManuscriptFile on the PDF", () => {
  it("finds explicit chapter headings (so the AI splitter never runs) with the exact titles", async () => {
    const { parseManuscriptFile } = await import("@/domain/import/parseManuscript");
    const bytes = fs.readFileSync(path.join(dir, "greywater-point-7ch.pdf"));
    const file = new File([bytes], "greywater-point-7ch.pdf", { type: "application/pdf" });
    const parsed = await parseManuscriptFile(file);
    expect(parsed.explicitChapterHeadings).toBe(7);
    expect(parsed.chapters.map((c) => c.title)).toEqual(
      [...fs.readFileSync(path.join(dir, "greywater-point-7ch.md"), "utf8").matchAll(/^## (Chapter \d+:[^\n]*)$/gm)].map((m) => m[1]!.trim()),
    );
  });
});
