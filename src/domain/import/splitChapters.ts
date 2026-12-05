import type { ManuscriptChapter } from "@/domain/import/types";
import {
  markdownToHtml,
  parseMarkdownHeading,
  plainToHtml,
} from "@/domain/import/plainToHtml";

export const CHAPTER_LINE =
  /^(chapter|ch\.?)\s+(\d+|[ivxlcdm]+)([:.\s].*)?$/i;
/** Plain "Chapter N" lines longer than this are prose, not headings. */
export const CHAPTER_LINE_MAX = 120;

export type SplitInput = {
  /** Plain text for splitting (preferred). */
  plainText?: string;
  /** Pre-built HTML when plain split isn't available (single chapter). */
  html?: string;
  defaultTitle: string;
  /**
   * Source is markdown: chapter bodies are rendered with the light markdown
   * converter (headings, *italics*, **bold**) instead of plain paragraphs.
   */
  markdown?: boolean;
};

export type SplitConfidence = "clear" | "unclear";

export type SplitResult = {
  chapters: ManuscriptChapter[];
  confidence: SplitConfidence;
  /**
   * Number of explicit chapter headings the split used (markdown chapter
   * headings or "Chapter N" lines, not counting the book title). Any explicit
   * heading means the author structured the file — the AI split must not run.
   */
  explicitChapterHeadings: number;
  /** A lone leading `# Title` above the chapters: the book / project title. */
  bookTitle?: string;
  /** Plain text without the book-title line (what an AI split may index). */
  bodyPlain: string;
};

type HeadingCandidate = {
  line: number;
  /** Markdown level (1–6); 0 for a plain "Chapter N" line. */
  level: number;
  title: string;
  chapterPattern: boolean;
};

/** Heading text for a document title: inline emphasis markers dropped. */
function cleanTitle(text: string): string {
  return text
    .replace(/(\*\*\*|\*\*|\*|__|_)(\S(?:.*?\S)?)\1/g, "$2")
    .replace(/\s+/g, " ")
    .trim();
}

function headingAt(line: string, index: number): HeadingCandidate | null {
  const t = line.trim();
  if (!t) return null;
  const md = parseMarkdownHeading(t);
  if (md) {
    const title = cleanTitle(md.text);
    return {
      line: index,
      level: md.level,
      title,
      chapterPattern: CHAPTER_LINE.test(title),
    };
  }
  if (t.length <= CHAPTER_LINE_MAX && CHAPTER_LINE.test(t)) {
    return { line: index, level: 0, title: t, chapterPattern: true };
  }
  return null;
}

function confidenceFor(
  chapters: ManuscriptChapter[],
  opts?: { source: "headings" | "formfeed" | "fallback" },
): SplitConfidence {
  if (chapters.length < 2) return "unclear";
  // PDF page breaks often become form-feeds with generic "Chapter N" titles — not author chapters.
  if (opts?.source === "formfeed") {
    const named = chapters.filter((c) => !/^chapter\s+\d+$/i.test(c.title.trim()));
    return named.length >= 2 ? "clear" : "unclear";
  }
  return "clear";
}

/**
 * Pick the chapter boundaries among heading candidates.
 * - A lone leading level-1 markdown heading that isn't itself "Chapter N" is
 *   the book title (when no other `#` heading exists), not a chapter.
 * - Chapter level = the shallowest level carrying a "Chapter N" pattern, else
 *   the shallowest markdown level present. Deeper headings stay in the body.
 * - Plain "Chapter N" lines are always boundaries.
 */
function chooseBoundaries(
  lines: string[],
  candidates: HeadingCandidate[],
): { boundaries: HeadingCandidate[]; bookTitle?: HeadingCandidate } {
  let rest = candidates;
  let bookTitle: HeadingCandidate | undefined;
  const firstLine = lines.findIndex((l) => l.trim().length > 0);
  const first = candidates[0];
  const h1Count = candidates.filter((c) => c.level === 1).length;
  if (
    first &&
    first.line === firstLine &&
    first.level === 1 &&
    !first.chapterPattern &&
    h1Count === 1
  ) {
    bookTitle = first;
    rest = candidates.slice(1);
  }

  const md = rest.filter((c) => c.level > 0);
  const patternLevels = md.filter((c) => c.chapterPattern).map((c) => c.level);
  const chapterLevel = patternLevels.length
    ? Math.min(...patternLevels)
    : md.length
      ? Math.min(...md.map((c) => c.level))
      : 0;
  const boundaries = rest.filter(
    (c) => c.level === 0 || (chapterLevel > 0 && c.level <= chapterLevel),
  );
  return { boundaries, bookTitle };
}

/**
 * .docx / .txt manuscripts usually open with the book title as a bare line
 * above "Chapter 1". When that line is the only text before the first
 * boundary and reads like a title (short, no sentence punctuation), it names
 * the project instead of becoming a junk one-line "Prologue" chapter.
 */
const TITLE_LINE_MAX = 80;
function leadingTitleLine(
  lines: string[],
  firstBoundary: number,
): HeadingCandidate | null {
  const pre = lines
    .slice(0, firstBoundary)
    .map((l, i) => ({ t: l.trim(), i }))
    .filter((x) => x.t);
  if (pre.length !== 1) return null;
  const { t, i } = pre[0]!;
  if (t.length > TITLE_LINE_MAX || /[.!?:;,"”’]$/.test(t)) return null;
  return { line: i, level: 1, title: cleanTitle(t), chapterPattern: false };
}

/**
 * Split manuscript into chapters by form-feed, "Chapter N" lines, or markdown
 * headings (`#`…`######`; explicit `## Chapter N: Title` headings win).
 * Chapter titles become document titles only — bodies never repeat them.
 * Falls back to a single chapter titled after the book title / defaultTitle.
 * Confidence is clear for ≥2 real headings (or form-feed parts that already
 * have headings); PDF page-break form-feeds alone are unclear.
 */
export function splitIntoChaptersWithConfidence(input: SplitInput): SplitResult {
  const plain = input.plainText?.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const toHtml = input.markdown ? markdownToHtml : plainToHtml;

  if (!plain || !plain.trim()) {
    const html = (input.html ?? "").trim();
    if (!html) {
      return {
        chapters: [],
        confidence: "unclear",
        explicitChapterHeadings: 0,
        bodyPlain: "",
      };
    }
    const chapters = [{ title: input.defaultTitle, html }];
    return {
      chapters,
      confidence: confidenceFor(chapters),
      explicitChapterHeadings: 0,
      bodyPlain: "",
    };
  }

  // Form feeds first
  if (plain.includes("\f")) {
    const parts = plain.split("\f");
    const chapters: ManuscriptChapter[] = [];
    let i = 1;
    let explicit = 0;
    for (const part of parts) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      const lines = trimmed.split("\n");
      const heading = headingAt(lines[0] ?? "", 0);
      let title = `Chapter ${i}`;
      let body = trimmed;
      if (heading) {
        title = heading.title;
        body = lines.slice(1).join("\n").trim();
        explicit += 1;
      }
      chapters.push({ title, html: toHtml(body || trimmed) });
      i++;
    }
    // Form-feeds alone (typical PDF page breaks) are not trustworthy chapter markers.
    // If parts lack real headings, collapse to one unclear chapter so smart-import can AI-split.
    const headed = chapters.filter((c) => !/^chapter\s+\d+$/i.test(c.title.trim()));
    if (chapters.length >= 2 && headed.length < 2) {
      const flat = plain.replace(/\f/g, "\n\n");
      const chaptersOne = [
        {
          title: input.defaultTitle,
          html: input.html?.trim() || toHtml(flat),
        },
      ];
      return {
        chapters: chaptersOne,
        confidence: "unclear",
        explicitChapterHeadings: 0,
        bodyPlain: flat,
      };
    }
    const result = chapters.length
      ? chapters
      : [{ title: input.defaultTitle, html: toHtml(plain) }];
    return {
      chapters: result,
      confidence: confidenceFor(result, { source: "formfeed" }),
      explicitChapterHeadings: explicit,
      bodyPlain: plain,
    };
  }

  const lines = plain.split("\n");
  const candidates: HeadingCandidate[] = [];
  for (let i = 0; i < lines.length; i++) {
    const h = headingAt(lines[i]!, i);
    if (h) candidates.push(h);
  }
  const chosen = chooseBoundaries(lines, candidates);
  const { boundaries } = chosen;
  let bookTitle = chosen.bookTitle;
  if (!bookTitle && boundaries.length > 0) {
    bookTitle = leadingTitleLine(lines, boundaries[0]!.line) ?? undefined;
  }
  const bodyLines = bookTitle
    ? lines.map((l, i) => (i === bookTitle.line ? "" : l))
    : lines;
  const bodyPlain = bodyLines.join("\n").trim();

  if (boundaries.length === 0) {
    const title = bookTitle?.title ?? input.defaultTitle;
    const html = bookTitle
      ? toHtml(bodyPlain)
      : input.html?.trim() || toHtml(plain);
    return {
      chapters: html ? [{ title, html }] : [],
      confidence: "unclear",
      explicitChapterHeadings: 0,
      bookTitle: bookTitle?.title,
      bodyPlain,
    };
  }

  const chapters: ManuscriptChapter[] = [];

  // Prologue before first heading
  const firstBoundary = boundaries[0]!.line;
  if (firstBoundary > 0) {
    const prologue = bodyLines.slice(0, firstBoundary).join("\n").trim();
    if (prologue) {
      chapters.push({ title: "Prologue", html: toHtml(prologue) });
    }
  }

  for (let h = 0; h < boundaries.length; h++) {
    const start = boundaries[h]!.line;
    const end = h + 1 < boundaries.length ? boundaries[h + 1]!.line : lines.length;
    const body = bodyLines.slice(start + 1, end).join("\n").trim();
    chapters.push({ title: boundaries[h]!.title, html: toHtml(body) });
  }

  const filtered = chapters.filter((c) => c.html.trim());
  return {
    chapters: filtered,
    confidence: confidenceFor(filtered, { source: "headings" }),
    explicitChapterHeadings: boundaries.length,
    bookTitle: bookTitle?.title,
    bodyPlain,
  };
}

/**
 * Split manuscript into chapters by form-feed, "Chapter N", or markdown # headings.
 * Falls back to a single chapter titled defaultTitle.
 */
export function splitIntoChapters(input: SplitInput): ManuscriptChapter[] {
  return splitIntoChaptersWithConfidence(input).chapters;
}
