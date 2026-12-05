import {
  detectFormat,
  isManuscriptFormat,
  projectNameFromFilename,
} from "@/domain/import/detectFormat";
import { pdfPagesToText, type PdfTextItem } from "@/domain/import/pdfText";
import { parseOdtFile } from "@/domain/import/parseOdt";
import {
  markdownToHtml,
  plainToHtml,
  rtfToHtml,
} from "@/domain/import/plainToHtml";
import { ocrPages, pdfNeedsOcr, type OcrEngine } from "@/domain/import/scannedPdf";
import type { PDFPageProxy } from "pdfjs-dist";
import {
  splitIntoChaptersWithConfidence,
  type SplitConfidence,
} from "@/domain/import/splitChapters";
import type {
  ManuscriptChapter,
  ManuscriptFormat,
} from "@/domain/import/types";

function stripHtmlToPlain(html: string): string {
  return html
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\/\s*p\s*>/gi, "\n\n")
    .replace(/<\/\s*h[1-6]\s*>/gi, "\n\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/\s+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function parseDocx(file: File): Promise<{ html: string; plain: string }> {
  const mammoth = await import("mammoth");
  const buf = await file.arrayBuffer();
  const result = await mammoth.convertToHtml({ arrayBuffer: buf });
  const html = result.value?.trim() || "";
  return { html, plain: stripHtmlToPlain(html) };
}

export type ParseManuscriptOptions = {
  signal?: AbortSignal;
  onOcr?: (label: string) => void;
  language?: string;
  engine?: OcrEngine;
};

function defaultOcrEngine(): OcrEngine {
  const tauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
  return {
    available: async () => {
      if (!tauri) return false;
      const { invoke } = await import("@tauri-apps/api/core");
      return invoke<boolean>("ocr_available");
    },
    recognize: async (png, language, signal) => {
      const { invoke } = await import("@tauri-apps/api/core");
      const abort = () => {
        void invoke("ocr_cancel");
      };
      signal.addEventListener("abort", abort, { once: true });
      return invoke<string>("ocr_png", { png: Array.from(png), language });
    },
  };
}

async function renderPdfPage(page: PDFPageProxy): Promise<Uint8Array> {
  const viewport = page.getViewport({ scale: 1.5 });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(viewport.width));
  canvas.height = Math.max(1, Math.ceil(viewport.height));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("OCR isn't available. This view can't draw the page.");
  await page.render({ canvasContext: ctx, viewport, canvas }).promise;
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob((value) => resolve(value), "image/png"));
  if (!blob) throw new Error("OCR isn't available. This view can't draw the page.");
  return new Uint8Array(await blob.arrayBuffer());
}

async function parsePdf(file: File, options: ParseManuscriptOptions = {}): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  // Vite bundles the worker; ?url keeps a resolvable path in Tauri WebView
  const workerMod = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = workerMod.default;

  const data = new Uint8Array(await file.arrayBuffer());
  const doc = await pdfjs.getDocument({ data }).promise;
  const pages: PdfTextItem[][] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    pages.push(
      content.items.filter((item): item is typeof item & { str: string } => "str" in item) as PdfTextItem[],
    );
  }
  const text = pdfPagesToText(pages);
  if (!pdfNeedsOcr(text, doc.numPages)) return text;
  const language = options.language ?? "en";
  return ocrPages({
    pageCount: doc.numPages,
    language,
    signal: options.signal,
    engine: options.engine ?? defaultOcrEngine(),
    onProgress: (progress) => options.onOcr?.(progress.label),
    renderPage: async (pageNumber) => renderPdfPage(await doc.getPage(pageNumber)),
  });
}

/**
 * Parse a manuscript File into chapter HTML documents.
 * Throws with a user-facing message for unsupported types.
 */
export type ParsedManuscript = {
  chapters: ManuscriptChapter[];
  /** Book title (lone leading `# Title` in markdown) or the file name. */
  projectName: string;
  /** Manuscript text without the book-title line (AI split input). */
  plainText: string;
  confidence: SplitConfidence;
  /** Explicit chapter headings found; > 0 means never AI-split. */
  explicitChapterHeadings: number;
  format: ManuscriptFormat;
};

function finalizeSplit(
  plainText: string,
  projectName: string,
  html: string | undefined,
  format: ManuscriptFormat,
): ParsedManuscript {
  const split = splitIntoChaptersWithConfidence({
    plainText,
    html,
    defaultTitle: projectName,
    markdown: format === "md",
  });
  return {
    chapters: split.chapters,
    projectName: split.bookTitle?.trim() || projectName,
    plainText: split.bodyPlain || plainText,
    confidence: split.confidence,
    explicitChapterHeadings: split.explicitChapterHeadings,
    format,
  };
}

export async function parseManuscriptFile(
  file: File,
  options: ParseManuscriptOptions = {},
): Promise<ParsedManuscript> {
  const fmt = detectFormat(file.name, file.type);
  const projectName = projectNameFromFilename(file.name);

  if (fmt === "doc") {
    throw new Error(
      "Legacy .doc files aren’t supported. Open the file in Word or LibreOffice, Save as .docx, then import again.",
    );
  }
  if (!isManuscriptFormat(fmt)) {
    throw new Error(
      `Unsupported file type “${file.name}”. Use .txt, .md, .docx, .pdf, .rtf, or .odt.`,
    );
  }

  if (fmt === "docx") {
    const { html, plain } = await parseDocx(file);
    if (!html && !plain) {
      throw new Error("Could not read any text from that .docx file.");
    }
    return finalizeSplit(plain, projectName, html, fmt);
  }

  if (fmt === "odt") {
    const { html, plain } = await parseOdtFile(file);
    if (!html && !plain) {
      throw new Error("Could not read any text from that .odt file.");
    }
    return finalizeSplit(plain, projectName, html, fmt);
  }

  if (fmt === "pdf") {
    const plain = await parsePdf(file, options);
    if (!plain.trim()) {
      throw new Error(
        "No extractable text in that PDF, and OCR didn't read any words.",
      );
    }
    return finalizeSplit(plain, projectName, undefined, fmt);
  }

  const text = await file.text();
  if (!text.trim()) {
    throw new Error("That file is empty.");
  }

  if (fmt === "rtf") {
    const html = rtfToHtml(text);
    const plain = stripHtmlToPlain(html);
    return finalizeSplit(plain || text, projectName, html, fmt);
  }

  if (fmt === "md") {
    // Split on markdown headings (explicit `## Chapter N` wins; a lone leading
    // `# Title` is the book title); chapter bodies are rendered as markdown.
    return finalizeSplit(text, projectName, markdownToHtml(text), fmt);
  }

  // txt
  return finalizeSplit(text, projectName, plainToHtml(text), fmt);
}
