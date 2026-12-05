import { callAI } from "@/ai/router";
import { markdownToHtml, plainToHtml } from "@/domain/import/plainToHtml";
import type { ManuscriptChapter } from "@/domain/import/types";

export type SmartSplitOptions = {
  /** Default project/file title used if the model returns nothing usable. */
  defaultTitle: string;
  /** Prefer a cheap model via callAI forceProvider; default grok. */
  forceProvider?: import("@/ai/types").AiProviderId;
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
  /** Source is markdown: render chapter bodies with the markdown converter. */
  markdown?: boolean;
  /** Injected for tests. */
  callAi?: typeof callAI;
};

export type SmartSplitResult = {
  chapters: ManuscriptChapter[];
  /** Rough prompt size for cost awareness. */
  promptChars: number;
  rawModelText: string;
};

type ModelChapter = { title: string; startPara: number; endPara: number };

function splitParagraphs(plain: string): string[] {
  const normalized = plain
    .replace(/\f/g, "\n\n")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n");
  let parts = normalized
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  // Spoken/PDF dumps often arrive as a few huge page blobs (and STT may lack punctuation).
  // Re-bundle into ~90-word windows so the model can place meaningful breaks cheaply.
  const totalWords = parts.reduce((n, p) => n + p.split(/\s+/).filter(Boolean).length, 0);
  const fat = parts.length > 0 && parts.length <= 8 && totalWords / parts.length > 200;
  if (fat) {
    const text = parts.join(" ");
    const sentences = text
      .split(/(?<=[.!?])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);
    const punctuated =
      sentences.length >= 8 &&
      sentences.every((s) => s.split(/\s+/).filter(Boolean).length < 220);
    const units = punctuated ? sentences : text.split(/\s+/).filter(Boolean);
    const bundles: string[] = [];
    if (punctuated) {
      let buf: string[] = [];
      let words = 0;
      const target = 90;
      for (const s of units) {
        const w = s.split(/\s+/).filter(Boolean).length;
        if (buf.length && words + w > target) {
          bundles.push(buf.join(" "));
          buf = [];
          words = 0;
        }
        buf.push(s);
        words += w;
      }
      if (buf.length) bundles.push(buf.join(" "));
    } else {
      const target = 90;
      for (let i = 0; i < units.length; i += target) {
        bundles.push(units.slice(i, i + target).join(" "));
      }
    }
    if (bundles.length >= 4) parts = bundles;
  }
  return parts;
}

/** Compact index: id + truncated paragraph — keeps prompt small. */
export function buildParagraphIndex(plain: string, maxCharsPerPara = 160): {
  paragraphs: string[];
  indexText: string;
} {
  const paragraphs = splitParagraphs(plain);
  const lines = paragraphs.map((p, i) => {
    const oneLine = p.replace(/\s+/g, " ").trim();
    const clipped =
      oneLine.length > maxCharsPerPara
        ? `${oneLine.slice(0, maxCharsPerPara)}…`
        : oneLine;
    return `[${i}] ${clipped}`;
  });
  return { paragraphs, indexText: lines.join("\n") };
}

function parseModelChapters(raw: string, paraCount: number): ModelChapter[] {
  const start = raw.indexOf("[");
  const end = raw.lastIndexOf("]");
  if (start < 0 || end <= start) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const out: ModelChapter[] = [];
  for (const row of parsed) {
    if (!row || typeof row !== "object") continue;
    const title = String((row as { title?: unknown }).title ?? "").trim();
    const startPara = Number((row as { startPara?: unknown }).startPara);
    const endPara = Number((row as { endPara?: unknown }).endPara);
    if (!title || !Number.isFinite(startPara) || !Number.isFinite(endPara)) {
      continue;
    }
    const s = Math.max(0, Math.min(paraCount - 1, Math.floor(startPara)));
    const e = Math.max(s, Math.min(paraCount - 1, Math.floor(endPara)));
    out.push({ title: title.slice(0, 80), startPara: s, endPara: e });
  }
  out.sort((a, b) => a.startPara - b.startPara);
  return out;
}

function chaptersFromRanges(
  paragraphs: string[],
  ranges: ModelChapter[],
  defaultTitle: string,
  toHtml: (text: string) => string,
): ManuscriptChapter[] {
  // Titles live in the document title only — bodies never repeat them as H1.
  if (ranges.length === 0) {
    const body = paragraphs.join("\n\n");
    return [{ title: defaultTitle, html: toHtml(body) }];
  }
  const chapters: ManuscriptChapter[] = [];
  for (const r of ranges) {
    const body = paragraphs.slice(r.startPara, r.endPara + 1).join("\n\n");
    if (!body.trim()) continue;
    chapters.push({ title: r.title, html: toHtml(body) });
  }
  return chapters.length
    ? chapters
    : [{ title: defaultTitle, html: toHtml(paragraphs.join("\n\n")) }];
}

/**
 * Cheap AI chapter split for unclear manuscripts.
 * Sends a truncated paragraph index (not the full book) and asks for JSON ranges only.
 */
export async function smartSplitWithAi(
  plainText: string,
  opts: SmartSplitOptions,
): Promise<SmartSplitResult> {
  const toHtml = opts.markdown ? markdownToHtml : plainToHtml;
  const { paragraphs, indexText } = buildParagraphIndex(plainText);
  if (paragraphs.length === 0) {
    return { chapters: [], promptChars: 0, rawModelText: "" };
  }
  if (paragraphs.length === 1) {
    const title = opts.defaultTitle;
    return {
      chapters: [
        { title, html: toHtml(paragraphs[0]!) },
      ],
      promptChars: 0,
      rawModelText: "",
    };
  }

  const system =
    "You structure spoken/dictated story notes into chapters. " +
    "Return ONLY a JSON array. No markdown fences, no commentary. " +
    "Each item: {\"title\":\"...\",\"startPara\":n,\"endPara\":n}. " +
    "Use inclusive paragraph indexes from the list. Cover every paragraph exactly once, in order, no overlaps/gaps. " +
    "Prefer 4–10 chapters for a short memoir/idea dump. Titles: short, concrete, story-relevant.";

  const prompt =
    `Paragraph index (clipped):\n${indexText}\n\n` +
    `Return JSON array of chapters covering 0..${paragraphs.length - 1}.`;

  const call = opts.callAi ?? callAI;
  const result = await call({
    tool: "import-smart-split",
    system,
    prompt,
    options: {
      temperature: opts.temperature ?? 0.2,
      maxTokens: opts.maxTokens ?? 500,
      forceProvider: opts.forceProvider ?? "grok",
      signal: opts.signal,
    },
  });
  if (result.kind !== "text") {
    throw new Error("Smart split expected text from the model");
  }
  const ranges = parseModelChapters(result.text, paragraphs.length);
  return {
    chapters: chaptersFromRanges(paragraphs, ranges, opts.defaultTitle, toHtml),
    promptChars: system.length + prompt.length,
    rawModelText: result.text,
  };
}
