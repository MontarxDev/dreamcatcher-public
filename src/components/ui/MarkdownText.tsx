import { Fragment, type ReactNode } from "react";

/**
 * Small, safe markdown renderer for AI text (Chat, History cards): **bold**,
 * *italic* / _italic_, `code`, # headings, bullet and numbered lists, paragraphs
 * and line breaks, plus ``` / ~~~ fenced code blocks (shown literally, never parsed). Builds React elements only (no innerHTML), so any "<script>" or
 * "<img onerror=…>" in the text is shown as literal text. Links are never made
 * clickable: `[label](url)` shows just the label.
 */

type Inline = ReactNode;

const INLINE_RE =
  /(?<![\w*])(\*\*)(?=\S)([\s\S]*?\S)\1(?![\w*])|(?<![\w])(__)(?=\S)([\s\S]*?\S)\3(?![\w])|(?<![\w*])\*(?=[^\s*])([^*\n]*?[^\s*])\*(?![\w*])|(?<![\w_])_(?=[^\s_])([^_\n]*?[^\s_])_(?![\w_])|`([^`\n]+)`|\[([^\]\n]+)\]\((?:[^()\s]|\([^()\s]*\))*\)/g;

export function renderInline(text: string, keyBase = "i"): Inline[] {
  const out: Inline[] = [];
  let last = 0;
  let n = 0;
  for (const m of text.matchAll(INLINE_RE)) {
    const at = m.index ?? 0;
    if (at > last) out.push(text.slice(last, at));
    const key = `${keyBase}-${n++}`;
    const bold = m[2] ?? m[4];
    const ital = m[5] ?? m[6];
    if (bold !== undefined) out.push(<strong key={key}>{renderInline(bold, key)}</strong>);
    else if (ital !== undefined) out.push(<em key={key}>{renderInline(ital, key)}</em>);
    else if (m[7] !== undefined)
      out.push(
        <code key={key} className="rounded bg-[var(--dc-well)] px-1 text-[0.92em]">
          {m[7]}
        </code>,
      );
    else if (m[8] !== undefined) out.push(<Fragment key={key}>{renderInline(m[8], key)}</Fragment>);
    last = at + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

type Block =
  | { kind: "p"; lines: string[] }
  | { kind: "h"; text: string }
  | { kind: "ul"; items: string[] }
  | { kind: "ol"; items: string[]; start: number }
  | { kind: "code"; lines: string[] };

const BULLET = /^\s{0,6}(?:[-*•+])\s+(.*)$/;
const ORDERED = /^\s{0,6}(\d{1,3})[.)]\s+(.*)$/;
const HEADING = /^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/;
/** Opening code fence: ``` or ~~~ (3+), optional info string such as "js". */
const FENCE_OPEN = /^\s{0,3}(`{3,}|~{3,})\s*[\w+#.-]*\s*$/;

const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;

export function parseBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  let cur: Block | null = null;
  const flush = () => {
    cur = null;
  };
  let fence: { ch: string; len: number; lines: string[] } | null = null;
  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    if (fence) {
      const t = raw.trim();
      if (t.length >= fence.len && t === fence.ch.repeat(t.length)) {
        if (fence.lines.length > 0) blocks.push({ kind: "code", lines: fence.lines });
        fence = null;
      } else {
        fence.lines.push(raw.replace(/\s+$/, ""));
      }
      continue;
    }
    const fo = FENCE_OPEN.exec(raw);
    if (fo) {
      flush();
      fence = { ch: fo[1]![0]!, len: fo[1]!.length, lines: [] };
      continue;
    }
    const line = raw.replace(/\s+$/, "");
    if (!line.trim()) {
      flush();
      continue;
    }
    if (RULE.test(line)) {
      flush();
      continue;
    }
    const h = HEADING.exec(line);
    if (h) {
      flush();
      blocks.push({ kind: "h", text: h[1]! });
      continue;
    }
    const b = BULLET.exec(line);
    if (b && !RULE.test(line)) {
      if (cur && (cur as Block).kind === "ul") (cur as { items: string[] }).items.push(b[1]!);
      else blocks.push((cur = { kind: "ul", items: [b[1]!] }));
      continue;
    }
    const o = ORDERED.exec(line);
    if (o) {
      if (cur && (cur as Block).kind === "ol") (cur as { items: string[] }).items.push(o[2]!);
      else blocks.push((cur = { kind: "ol", items: [o[2]!], start: Number(o[1]) }));
      continue;
    }
    // Indented continuation of a list item.
    if (cur && ((cur as Block).kind === "ul" || (cur as Block).kind === "ol") && /^\s{2,}\S/.test(line)) {
      const items = (cur as { items: string[] }).items;
      items[items.length - 1] += ` ${line.trim()}`;
      continue;
    }
    if (cur && (cur as Block).kind === "p") (cur as { lines: string[] }).lines.push(line);
    else blocks.push((cur = { kind: "p", lines: [line] }));
  }
  // Unterminated fence (streaming reply, or the model forgot to close it): still code.
  if (fence && (fence as { lines: string[] }).lines.length > 0)
    blocks.push({ kind: "code", lines: (fence as { lines: string[] }).lines });
  return blocks;
}

export function MarkdownText({ text, className }: { text: string; className?: string }) {
  const blocks = parseBlocks(text);
  return (
    <div className={className} data-testid="markdown-text">
      {blocks.map((b, i) => {
        const key = `b${i}`;
        const gap = i > 0 ? "mt-2" : "";
        if (b.kind === "code")
          return (
            <pre
              key={key}
              className={`${gap} overflow-x-auto rounded bg-[var(--dc-well)] p-2 text-[0.85em] leading-snug`}
            >
              <code className="font-mono whitespace-pre">{b.lines.join("\n")}</code>
            </pre>
          );
        if (b.kind === "h")
          return (
            <p key={key} className={`${gap} font-semibold`}>
              {renderInline(b.text, key)}
            </p>
          );
        if (b.kind === "ul")
          return (
            <ul key={key} className={`${gap} list-disc space-y-0.5 pl-5`}>
              {b.items.map((t, j) => (
                <li key={j}>{renderInline(t, `${key}-${j}`)}</li>
              ))}
            </ul>
          );
        if (b.kind === "ol")
          return (
            <ol key={key} start={b.start} className={`${gap} list-decimal space-y-0.5 pl-5`}>
              {b.items.map((t, j) => (
                <li key={j}>{renderInline(t, `${key}-${j}`)}</li>
              ))}
            </ol>
          );
        return (
          <p key={key} className={gap}>
            {b.lines.map((l, j) => (
              <Fragment key={j}>
                {j > 0 && <br />}
                {renderInline(l, `${key}-${j}`)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
