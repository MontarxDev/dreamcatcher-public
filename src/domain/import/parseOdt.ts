import { strFromU8, unzipSync } from "fflate";
import { escapeHtml } from "@/lib/wordCount";

export type OdtBlocks = {
  html: string;
  plain: string;
};

type Block = { kind: "h" | "p"; level: number; text: string };

function localName(el: Element): string {
  const raw = el.localName || el.tagName || "";
  return raw.toLowerCase().replace(/^.*:/, "");
}

function odfAttr(el: Element, local: string): string | null {
  return (
    el.getAttributeNS?.("urn:oasis:names:tc:opendocument:xmlns:text:1.0", local) ??
    el.getAttribute(`text:${local}`) ??
    el.getAttribute(local)
  );
}

function attrCount(el: Element): number {
  const raw = odfAttr(el, "c") ?? "1";
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(n, 40);
}

/** Visible text of an ODF inline, including spans, tabs, and line breaks. */
function inlineText(el: Element): string {
  let out = "";
  for (const node of el.childNodes) {
    if (node.nodeType === 3) {
      out += node.textContent ?? "";
      continue;
    }
    if (node.nodeType !== 1) continue;
    const child = node as Element;
    const name = localName(child);
    if (name === "line-break") out += "\n";
    else if (name === "s") out += " ".repeat(attrCount(child));
    else if (name === "tab") out += "\t";
    else out += inlineText(child);
  }
  return out.replace(/\u00a0/g, " ");
}

function outlineLevel(el: Element): number {
  const raw = odfAttr(el, "outline-level") ?? "1";
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1) return 1;
  return Math.min(6, n);
}

function isHeadingParagraph(el: Element): boolean {
  const style = (odfAttr(el, "style-name") ?? "").toLowerCase();
  return style.includes("heading");
}

function blocksFromXml(xml: string): Block[] {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  if (doc.querySelector("parsererror")) {
    throw new Error("Could not read content.xml in that .odt file.");
  }
  const blocks: Block[] = [];
  const visit = (el: Element) => {
    const name = localName(el);
    if (name === "h" || (name === "p" && isHeadingParagraph(el))) {
      const text = inlineText(el).replace(/\s+/g, " ").trim();
      if (text) blocks.push({ kind: "h", level: name === "h" ? outlineLevel(el) : 1, text });
      return;
    }
    if (name === "p") {
      const text = inlineText(el).replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
      if (text) blocks.push({ kind: "p", level: 0, text });
      return;
    }
    for (const child of el.children) visit(child);
  };
  visit(doc.documentElement);
  return blocks;
}

function blocksToPlain(blocks: Block[]): string {
  return blocks
    .map((block) => block.text.trim())
    .filter(Boolean)
    .join("\n\n");
}

function blocksToHtml(blocks: Block[]): string {
  return blocks
    .map((block) => {
      const text = block.text.trim();
      if (!text) return "";
      if (block.kind === "h") {
        const level = Math.min(6, Math.max(1, block.level || 1));
        const inner = escapeHtml(text.replace(/\s+/g, " "));
        return `<h${level}>${inner}</h${level}>`;
      }
      const inner = escapeHtml(text).replace(/\n/g, "<br>");
      return `<p>${inner}</p>`;
    })
    .filter(Boolean)
    .join("");
}

function contentXml(data: Uint8Array): string {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(data, {
      filter: (file) => file.name.replace(/\\/g, "/").endsWith("content.xml"),
    });
  } catch {
    throw new Error("Could not read that .odt file.");
  }
  const entry = Object.entries(files).find(([name]) =>
    name.replace(/\\/g, "/").endsWith("content.xml"),
  );
  if (!entry) throw new Error("That .odt file has no content.xml.");
  return strFromU8(entry[1]);
}

/** Unzip an .odt and map text:h / text:p to HTML plus plain chapter text. */
export function odtArrayBufferToBlocks(data: ArrayBuffer | Uint8Array): OdtBlocks {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const blocks = blocksFromXml(contentXml(bytes));
  return { html: blocksToHtml(blocks), plain: blocksToPlain(blocks) };
}

export async function parseOdtFile(file: Blob): Promise<OdtBlocks> {
  return odtArrayBufferToBlocks(await file.arrayBuffer());
}
