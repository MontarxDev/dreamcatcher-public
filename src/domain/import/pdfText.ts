import { CHAPTER_LINE, CHAPTER_LINE_MAX } from "@/domain/import/splitChapters";

/** The slice of a pdf.js `TextItem` the layout pass needs. */
export type PdfTextItem = {
  str: string;
  /** pdf.js transform matrix: [a, b, c, d, x, y]. */
  transform: number[];
  width: number;
  height: number;
  hasEOL?: boolean;
};

type Line = {
  text: string;
  page: number;
  x: number;
  y: number;
  h: number;
  /** Rendered width of the line. */
  w: number;
};

const TERMINAL = /[.!?…]["'”’)\]]*$/;

function quantile(xs: number[], q: number): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(s.length * q))]!;
}
const median = (xs: number[]) => quantile(xs, 0.5);

/** Group one page's items into visual lines (items sharing a baseline). */
function pageLines(items: PdfTextItem[], page: number): Line[] {
  const lines: Line[] = [];
  let cur: Line | null = null;
  let curEnd = 0;
  for (const it of items) {
    if (!it.str) {
      continue;
    }
    const x = it.transform[4] ?? 0;
    const y = it.transform[5] ?? 0;
    const h = it.height || Math.abs(it.transform[3] ?? 0) || 10;
    if (cur && Math.abs(cur.y - y) <= Math.max(1, h * 0.4)) {
      const gap = x - curEnd;
      const needSpace = !/\s$/.test(cur.text) && !/^\s/.test(it.str) && gap > h * 0.2;
      cur.text += (needSpace ? " " : "") + it.str;
      cur.h = Math.max(cur.h, h);
      curEnd = x + it.width;
      cur.w = curEnd - cur.x;
      continue;
    }
    cur = { text: it.str, page, x, y, h, w: it.width };
    curEnd = x + it.width;
    lines.push(cur);
  }
  for (const l of lines) l.text = l.text.replace(/\s+/g, " ").trim();
  return lines.filter((l) => l.text);
}

function isHeadingLine(l: Line): boolean {
  return l.text.length <= CHAPTER_LINE_MAX && CHAPTER_LINE.test(l.text);
}

/**
 * Rebuild readable text from pdf.js text items: one visual line per baseline,
 * wrapped lines re-joined into paragraphs, blank-line paragraph breaks, and
 * "Chapter N" / larger-type headings kept on their own line. pdf.js hands back
 * one item per line, so joining them with spaces (the old behaviour) erased
 * every heading and paragraph and forced a guessy AI split.
 */
export function pdfPagesToText(pages: PdfTextItem[][]): string {
  const lines = pages.flatMap((items, i) => pageLines(items, i));
  if (!lines.length) return "";

  const bodyH = median(lines.map((l) => Math.round(l.h * 2) / 2));
  const pitches: number[] = [];
  for (let i = 1; i < lines.length; i++) {
    const a = lines[i - 1]!;
    const b = lines[i]!;
    if (a.page === b.page && a.y > b.y && Math.abs(a.h - bodyH) < 1 && Math.abs(b.h - bodyH) < 1) {
      pitches.push(a.y - b.y);
    }
  }
  // Line pitch = the tight cluster (consecutive wrapped lines); paragraph gaps are larger,
  // so a low quantile stays correct even when most gaps are paragraph breaks.
  const pitch = quantile(pitches, 0.15) || bodyH * 1.25;
  const maxW = Math.max(...lines.filter((l) => Math.abs(l.h - bodyH) < 1).map((l) => l.w), 0);
  const leftMargin = median(lines.map((l) => l.x));
  const isBig = (l: Line) => l.h > bodyH * 1.15;

  const out: string[] = [];
  let para = "";
  const flush = () => {
    if (para.trim()) out.push(para.trim());
    para = "";
  };

  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]!;
    const prev = lines[i - 1];
    if (isHeadingLine(l) || isBig(l)) {
      flush();
      out.push(l.text);
      continue;
    }
    if (prev) {
      const prevHeading = isHeadingLine(prev) || isBig(prev);
      const gap = prev.page === l.page ? prev.y - l.y : 0;
      const bigGap = prev.page === l.page && gap > pitch * 1.45;
      const shortEnd = TERMINAL.test(prev.text) && maxW > 0 && prev.w < maxW * 0.75;
      const indented = TERMINAL.test(prev.text) && l.x > leftMargin + bodyH * 1.2;
      if (prevHeading || bigGap || shortEnd || indented) flush();
    }
    if (!para) {
      para = l.text;
    } else if (/[A-Za-z]-$/.test(para) && /^[a-z]/.test(l.text)) {
      para = para.slice(0, -1) + l.text; // soft hyphenation at a line end
    } else {
      para += " " + l.text;
    }
  }
  flush();
  return out.join("\n\n");
}
