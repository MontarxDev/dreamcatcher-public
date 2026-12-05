import { describe, expect, it, vi } from "vitest";
import {
  OCR_UNAVAILABLE,
  ocrPages,
  pdfNeedsOcr,
  tesseractLanguage,
} from "@/domain/import/scannedPdf";

describe("scanned PDF OCR", () => {
  it("treats an empty text layer as a scan and leaves a real text layer alone", () => {
    expect(pdfNeedsOcr("", 3)).toBe(true);
    expect(pdfNeedsOcr("hi", 2)).toBe(true);
    expect(pdfNeedsOcr("a".repeat(80), 2)).toBe(false);
    expect(tesseractLanguage("en-US")).toBe("eng");
    expect(tesseractLanguage("fr")).toBe("fra");
    expect(tesseractLanguage("es-MX")).toBe("spa");
    expect(tesseractLanguage("de")).toBe("deu");
    expect(tesseractLanguage("it")).toBe(null);
  });

  it("reports progress and can be cancelled", async () => {
    const seen: string[] = [];
    const controller = new AbortController();
    const engine = {
      available: async () => true,
      recognize: vi.fn(async (_png: Uint8Array, language: string) => {
        expect(language).toBe("eng");
        if (engine.recognize.mock.calls.length === 1) controller.abort();
        return "Page words";
      }),
    };
    await expect(
      ocrPages({
        pageCount: 3,
        language: "en",
        signal: controller.signal,
        engine,
        renderPage: async (page) => new Uint8Array([page]),
        onProgress: (progress) => seen.push(progress.label),
      }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(seen[0]).toBe("Reading scanned page 1 of 3…");
    expect(engine.recognize).toHaveBeenCalledTimes(1);
  });

  it("passes the manuscript language through to Tesseract", async () => {
    const seen: string[] = [];
    const text = await ocrPages({
      pageCount: 1,
      language: "fr-FR",
      engine: {
        available: async () => true,
        recognize: async (_png, language) => {
          seen.push(language);
          return "Bonjour";
        },
      },
      renderPage: async () => new Uint8Array([1]),
    });
    expect(text).toBe("Bonjour");
    expect(seen).toEqual(["fra"]);
  });

  it("says so when OCR is not available", async () => {
    await expect(
      ocrPages({
        pageCount: 1,
        language: "en",
        engine: {
          available: async () => false,
          recognize: async () => "",
        },
        renderPage: async () => new Uint8Array(),
      }),
    ).rejects.toThrow(OCR_UNAVAILABLE);
  });
});
