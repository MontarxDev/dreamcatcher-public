import { escapeHtml } from "@/lib/wordCount";

/** Plain text → TipTap-friendly HTML paragraphs. */
export function plainToHtml(text: string): string {
  const normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  if (!normalized) return "";

  const blocks = normalized.split(/\n{2,}/);
  return blocks
    .map((block) => {
      const inner = escapeHtml(block.trim()).replace(/\n/g, "<br>");
      return inner ? `<p>${inner}</p>` : "";
    })
    .filter(Boolean)
    .join("");
}

const MD_HEADING_LINE = /^(#{1,6})\s+(.+?)\s*#*\s*$/;
const MD_RULE_LINE = /^(?:\*\s*){3,}$|^(?:-\s*){3,}$|^(?:_\s*){3,}$/;

/** Parse a markdown ATX heading line (`## Title`) → level + text, else null. */
export function parseMarkdownHeading(
  line: string,
): { level: number; text: string } | null {
  const m = line.trim().match(MD_HEADING_LINE);
  if (!m) return null;
  const text = m[2]!.trim();
  if (!text) return null;
  return { level: m[1]!.length, text };
}

/**
 * Inline emphasis on already-escaped text: `***x***`, `**x**` / `__x__`,
 * `*x*` / `_x_`. Delimiters must hug non-space text, and `_` only counts at
 * word boundaries (snake_case stays), so "2 * 3" or "star*" are left alone.
 */
export function markdownInlineToHtml(escaped: string): string {
  return escaped
    .replace(/\*\*\*(?=\S)([^*\n]*?\S)\*\*\*/g, "<strong><em>$1</em></strong>")
    .replace(/\*\*(?=\S)([^*\n]*?\S)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^\w])__(?=\S)([^_\n]*?\S)__(?!\w)/g, "$1<strong>$2</strong>")
    .replace(/\*(?=[^\s*])([^*\n]*?[^\s*])\*/g, "<em>$1</em>")
    .replace(/\*(?=[^\s*])([^\s*])\*/g, "<em>$1</em>")
    .replace(/(^|[^\w])_(?=[^\s_])([^_\n]*?[^\s_])_(?!\w)/g, "$1<em>$2</em>");
}

function mdParagraph(lines: string[]): string {
  const inner = lines
    .map((l) => markdownInlineToHtml(escapeHtml(l.trim())))
    .join("<br>");
  return inner ? `<p>${inner}</p>` : "";
}

/**
 * Light markdown → HTML: ATX headings (any line, blank-line separated or
 * not), inline *italics* / **bold**, `> ` quotes, `***` / `---` scene
 * breaks, paragraphs. Not a full MD engine.
 */
export function markdownToHtml(text: string): string {
  const normalized = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
  if (!normalized) return "";

  const out: string[] = [];
  for (const block of normalized.split(/\n{2,}/)) {
    const lines = block.split("\n");
    let para: string[] = [];
    let quote: string[] = [];
    const flushPara = () => {
      if (para.length) out.push(mdParagraph(para));
      para = [];
    };
    const flushQuote = () => {
      if (quote.length) out.push(`<blockquote>${mdParagraph(quote)}</blockquote>`);
      quote = [];
    };
    for (const raw of lines) {
      const line = raw.trim();
      if (!line) continue;
      const heading = parseMarkdownHeading(line);
      if (heading) {
        flushPara();
        flushQuote();
        const lvl = heading.level;
        out.push(`<h${lvl}>${markdownInlineToHtml(escapeHtml(heading.text))}</h${lvl}>`);
        continue;
      }
      if (MD_RULE_LINE.test(line)) {
        flushPara();
        flushQuote();
        out.push("<hr>");
        continue;
      }
      if (line.startsWith(">")) {
        flushPara();
        quote.push(line.replace(/^>\s?/, ""));
        continue;
      }
      flushQuote();
      para.push(line);
    }
    flushPara();
    flushQuote();
  }
  return out.filter(Boolean).join("");
}

/** Strip crude RTF control words → plain, then to HTML. */
export function rtfToHtml(rtf: string): string {
  let text = rtf;
  // Drop font/color tables (non-greedy nested groups are hard; strip known tables)
  text = text.replace(/\{\\fonttbl[\s\S]*?\}(?=\s*\{|\\|\s*[A-Za-z])/g, " ");
  text = text.replace(/\{\\colortbl[\s\S]*?;\}/g, " ");
  text = text.replace(/\\'[0-9a-fA-F]{2}/g, " ");
  text = text.replace(/\\u(-?\d+)\??/g, (_m, n) => {
    const code = Number(n);
    if (!Number.isFinite(code)) return " ";
    try {
      return String.fromCharCode(code < 0 ? code + 65536 : code);
    } catch {
      return " ";
    }
  });
  // Control words: \ansi \par etc.
  text = text.replace(/\\[a-zA-Z]+\d*\s?/g, (m) => (m.startsWith("\\par") ? "\n\n" : " "));
  text = text.replace(/\\[^a-zA-Z]/g, " ");
  text = text.replace(/[{}]/g, " ");
  text = text.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n");
  text = text.replace(/[ \t]{2,}/g, " ").trim();
  return plainToHtml(text);
}
