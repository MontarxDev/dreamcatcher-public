import { zipSync, strToU8 } from "fflate";
import { odtArrayBufferToBlocks } from "@/domain/import/parseOdt";
import {
  htmlToEntryText,
  parseEntryCsv,
  parseStructuredText,
} from "@/domain/bibleImport/parseEntries";
import type { ParsedEntry } from "@/domain/bibleImport/types";

export type EntryFileResult = {
  entries: ParsedEntry[];
  skipped: string[];
};

const TEXT_EXT = new Set(["md", "markdown", "txt", "csv"]);

function extOf(name: string): string {
  const m = name.toLowerCase().match(/\.([a-z0-9]+)$/);
  return m?.[1] ?? "";
}

export async function entriesFromFile(file: File): Promise<ParsedEntry[]> {
  const ext = extOf(file.name);
  if (ext === "csv") return parseEntryCsv(await file.text(), file.name);
  if (ext === "md" || ext === "markdown" || ext === "txt") {
    return parseStructuredText(await file.text(), file.name);
  }
  if (ext === "docx") {
    const mammoth = await import("mammoth");
    const result = await mammoth.convertToHtml({
      buffer: new Uint8Array(await file.arrayBuffer()) as unknown as Buffer,
    });
    return parseStructuredText(htmlToEntryText(result.value ?? ""), file.name);
  }
  if (ext === "odt") {
    const blocks = odtArrayBufferToBlocks(await file.arrayBuffer());
    const text = blocks.html.trim() ? htmlToEntryText(blocks.html) : blocks.plain;
    return parseStructuredText(text, file.name);
  }
  throw new Error(`“${file.name}” is not a .md, .txt, .docx, .odt, or .csv file.`);
}

export async function entriesFromFiles(files: File[]): Promise<EntryFileResult> {
  const entries: ParsedEntry[] = [];
  const skipped: string[] = [];
  for (const file of files) {
    const ext = extOf(file.name);
    if (!ext || file.name.startsWith(".")) continue;
    if (!TEXT_EXT.has(ext) && ext !== "docx" && ext !== "odt") {
      skipped.push(file.name);
      continue;
    }
    entries.push(...(await entriesFromFile(file)));
  }
  return { entries, skipped };
}

/** Small .docx used by tests and the sample importer. Paragraphs keep `#` headings. */
export function docxBytes(paragraphs: string[]): Uint8Array {
  const body = paragraphs
    .map((p) => `<w:p><w:r><w:t xml:space="preserve">${escapeXml(p)}</w:t></w:r></w:p>`)
    .join("");
  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`;
  const types = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
</Types>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;
  return zipSync({
    "[Content_Types].xml": strToU8(types),
    "_rels/.rels": strToU8(rels),
    "word/document.xml": strToU8(document),
  });
}

export function odtBytes(blocks: Array<{ heading?: boolean; text: string }>): Uint8Array {
  const inner = blocks
    .map((b) =>
      b.heading
        ? `<text:h text:style-name="Heading_20_1" text:outline-level="1">${escapeXml(b.text)}</text:h>`
        : `<text:p text:style-name="Text_20_body">${escapeXml(b.text)}</text:p>`,
    )
    .join("");
  const content = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" office:version="1.3">
  <office:body><office:text>${inner}</office:text></office:body>
</office:document-content>`;
  const manifest = `<?xml version="1.0" encoding="UTF-8"?>
<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3">
  <manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.text"/>
  <manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>
</manifest:manifest>`;
  return zipSync({
    mimetype: strToU8("application/vnd.oasis.opendocument.text"),
    "content.xml": strToU8(content),
    "META-INF/manifest.xml": strToU8(manifest),
  });
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
