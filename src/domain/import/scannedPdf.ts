/** A page of text this short is treated as a scan (images, not a text layer). */
export const SCANNED_CHARS_PER_PAGE = 20;

export const OCR_UNAVAILABLE =
  "Couldn't read that scanned PDF. OCR isn't available on this computer. Install the Tesseract program (tesseract) and try again. If Tesseract is installed but the language data for your manuscript language is missing, DreamCatcher can download English, French, Spanish, or German data once.";

export type OcrProgress = {
  page: number;
  pageCount: number;
  label: string;
};

export type OcrEngine = {
  available: () => Promise<boolean>;
  recognize: (png: Uint8Array, language: string, signal: AbortSignal) => Promise<string>;
};

export function pdfNeedsOcr(text: string, pageCount: number): boolean {
  if (pageCount <= 0) return false;
  const chars = text.replace(/\s/g, "").length;
  return chars < pageCount * SCANNED_CHARS_PER_PAGE;
}

const TESSERACT_CODES: Record<string, string> = {
  en: "eng",
  fr: "fra",
  es: "spa",
  de: "deu",
};

/** Tesseract language code for the manuscript language. English is `eng`. */
export function tesseractLanguage(language: string): string | null {
  const base = language.toLowerCase().split("-")[0] ?? "";
  const mapped = TESSERACT_CODES[base];
  if (mapped) return mapped;
  if (/^[a-z]{3}$/.test(base)) return base;
  return null;
}

/**
 * Run OCR one page at a time. `renderPage` is 1-based. Cancel stops before the
 * next page and rejects with AbortError.
 */
export async function ocrPages(options: {
  pageCount: number;
  language: string;
  renderPage: (page: number, signal: AbortSignal) => Promise<Uint8Array>;
  engine: OcrEngine;
  signal?: AbortSignal;
  onProgress?: (progress: OcrProgress) => void;
}): Promise<string> {
  const signal = options.signal ?? new AbortController().signal;
  const lang = tesseractLanguage(options.language);
  if (!lang) {
    throw new Error(
      `No OCR language data for “${options.language}”. Scanned PDFs can be read in English, French, Spanish, or German.`,
    );
  }
  if (!(await options.engine.available())) {
    throw new Error(OCR_UNAVAILABLE);
  }
  const pages: string[] = [];
  for (let page = 1; page <= options.pageCount; page++) {
    if (signal.aborted) {
      throw new DOMException("OCR cancelled", "AbortError");
    }
    options.onProgress?.({
      page,
      pageCount: options.pageCount,
      label: `Reading scanned page ${page} of ${options.pageCount}…`,
    });
    const png = await options.renderPage(page, signal);
    if (signal.aborted) throw new DOMException("OCR cancelled", "AbortError");
    const text = await options.engine.recognize(png, lang, signal);
    pages.push(text.trim());
  }
  const joined = pages.filter(Boolean).join("\n\n").trim();
  if (!joined) {
    throw new Error("OCR finished but no words were read from that PDF.");
  }
  return joined;
}
