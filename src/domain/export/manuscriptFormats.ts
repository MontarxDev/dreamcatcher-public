import { strToU8, zipSync } from "fflate";

/** One chapter of the open project, in reading order. */
export type ManuscriptChapter = {
  title: string;
  /** Editor HTML or plain text. */
  body: string;
};

export type ManuscriptExportFormat = "docx" | "pdf" | "md" | "txt" | "epub";

export const MANUSCRIPT_EXPORT_FORMATS: readonly ManuscriptExportFormat[] = [
  "docx",
  "pdf",
  "md",
  "txt",
  "epub",
];

function xml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Chapter HTML (or plain text) as paragraphs. Headings inside a chapter stay paragraphs. */
export function bodyToParagraphs(body: string): string[] {
  const withBreaks = body
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\/\s*(p|h[1-6]|div|li|blockquote)\s*>/gi, "\n\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
  return withBreaks
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

function chapterTitle(chapter: ManuscriptChapter, index: number): string {
  const title = chapter.title.replace(/\s+/g, " ").trim();
  return title || `Chapter ${index + 1}`;
}

function safeBase(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[^\w.-]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return (cleaned || "manuscript").slice(0, 80);
}

export function chaptersToMarkdown(projectName: string, chapters: readonly ManuscriptChapter[]): string {
  const parts = [`# ${projectName.trim() || "Untitled"}`, ""];
  chapters.forEach((chapter, index) => {
    parts.push(`## ${chapterTitle(chapter, index)}`, "");
    const paragraphs = bodyToParagraphs(chapter.body);
    parts.push(paragraphs.length ? paragraphs.join("\n\n") : "", "");
  });
  return `${parts.join("\n").trim()}\n`;
}

export function chaptersToPlainText(projectName: string, chapters: readonly ManuscriptChapter[]): string {
  const parts = [projectName.trim() || "Untitled", ""];
  chapters.forEach((chapter, index) => {
    parts.push(chapterTitle(chapter, index), "");
    const paragraphs = bodyToParagraphs(chapter.body);
    parts.push(paragraphs.length ? paragraphs.join("\n\n") : "", "");
  });
  return `${parts.join("\n").trim()}\n`;
}

function docxDocumentXml(projectName: string, chapters: readonly ManuscriptChapter[]): string {
  const blocks: string[] = [];
  const heading = (text: string, size: number) =>
    `<w:p><w:pPr><w:spacing w:before="240" w:after="120"/></w:pPr><w:r><w:rPr><w:b/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/></w:rPr><w:t xml:space="preserve">${xml(text)}</w:t></w:r></w:p>`;
  const para = (text: string) =>
    `<w:p><w:r><w:t xml:space="preserve">${xml(text)}</w:t></w:r></w:p>`;
  blocks.push(heading(projectName.trim() || "Untitled", 36));
  chapters.forEach((chapter, index) => {
    blocks.push(heading(chapterTitle(chapter, index), 32));
    const paragraphs = bodyToParagraphs(chapter.body);
    if (paragraphs.length === 0) blocks.push(para(""));
    else paragraphs.forEach((p) => blocks.push(para(p)));
  });
  return (
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">` +
    `<w:body>${blocks.join("")}` +
    `<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr>` +
    `</w:body></w:document>`
  );
}

export function chaptersToDocx(projectName: string, chapters: readonly ManuscriptChapter[]): Uint8Array {
  const documentXml = docxDocumentXml(projectName, chapters);
  const contentTypes =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
    `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
    `<Default Extension="xml" ContentType="application/xml"/>` +
    `<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>` +
    `</Types>`;
  const rels =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>` +
    `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
    `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
    `</Relationships>`;
  return zipSync({
    "[Content_Types].xml": strToU8(contentTypes),
    "_rels/.rels": strToU8(rels),
    "word/document.xml": strToU8(documentXml),
  });
}

function xhtml(title: string, paragraphs: readonly string[]): string {
  const body = paragraphs.map((p) => `<p>${xml(p)}</p>`).join("");
  return (
    `<?xml version="1.0" encoding="utf-8"?>` +
    `<html xmlns="http://www.w3.org/1999/xhtml"><head><title>${xml(title)}</title></head>` +
    `<body><h1>${xml(title)}</h1>${body}</body></html>`
  );
}

export function chaptersToEpub(projectName: string, chapters: readonly ManuscriptChapter[]): Uint8Array {
  const book = projectName.trim() || "Untitled";
  const files: Record<string, Uint8Array | [Uint8Array, { level: 0 }]> = {
    mimetype: [strToU8("application/epub+zip"), { level: 0 }],
  };
  const manifest: string[] = [];
  const spine: string[] = [];
  const navPoints: string[] = [];
  chapters.forEach((chapter, index) => {
    const title = chapterTitle(chapter, index);
    const name = `chap${index + 1}.xhtml`;
    const id = `chap${index + 1}`;
    files[`OEBPS/${name}`] = strToU8(xhtml(title, bodyToParagraphs(chapter.body)));
    manifest.push(`<item id="${id}" href="${name}" media-type="application/xhtml+xml"/>`);
    spine.push(`<itemref idref="${id}"/>`);
    navPoints.push(
      `<navPoint id="nav${index + 1}" playOrder="${index + 1}"><navLabel><text>${xml(title)}</text></navLabel><content src="${name}"/></navPoint>`,
    );
  });
  if (chapters.length === 0) {
    files["OEBPS/chap1.xhtml"] = strToU8(xhtml(book, []));
    manifest.push(`<item id="chap1" href="chap1.xhtml" media-type="application/xhtml+xml"/>`);
    spine.push(`<itemref idref="chap1"/>`);
  }
  const opf =
    `<?xml version="1.0" encoding="utf-8"?>` +
    `<package xmlns="http://www.idpf.org/2007/opf" unique-identifier="bookid" version="2.0">` +
    `<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">` +
    `<dc:title>${xml(book)}</dc:title><dc:language>en</dc:language>` +
    `<dc:identifier id="bookid">dreamcatcher-${xml(safeBase(book))}</dc:identifier>` +
    `</metadata><manifest>` +
    `<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>` +
    manifest.join("") +
    `</manifest><spine toc="ncx">${spine.join("")}</spine></package>`;
  const ncx =
    `<?xml version="1.0" encoding="utf-8"?>` +
    `<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">` +
    `<head><meta name="dtb:uid" content="dreamcatcher-${xml(safeBase(book))}"/></head>` +
    `<docTitle><text>${xml(book)}</text></docTitle><navMap>${navPoints.join("")}</navMap></ncx>`;
  const container =
    `<?xml version="1.0" encoding="utf-8"?>` +
    `<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">` +
    `<rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>` +
    `</container>`;
  files["META-INF/container.xml"] = strToU8(container);
  files["OEBPS/content.opf"] = strToU8(opf);
  files["OEBPS/toc.ncx"] = strToU8(ncx);
  return zipSync(files);
}

function toPdfText(s: string): string {
  const mapped = s
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[—–]/g, "-")
    .replace(/…/g, "...")
    .replace(/[^\n\x20-\x7E]/g, "?");
  let out = "";
  for (const ch of mapped) {
    if (ch === "\\") out += "\\\\";
    else if (ch === "(") out += "\\(";
    else if (ch === ")") out += "\\)";
    else out += ch;
  }
  return out;
}

function wrapLine(text: string, width: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [""];
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (next.length > width && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export function chaptersToPdf(projectName: string, chapters: readonly ManuscriptChapter[]): Uint8Array {
  type Draw = { text: string; size: number; font: "F1" | "F2" };
  const draws: Draw[] = [];
  const pushWrapped = (text: string, size: number, font: Draw["font"], width: number) => {
    for (const line of wrapLine(text, width)) draws.push({ text: line, size, font });
  };
  pushWrapped(projectName.trim() || "Untitled", 18, "F2", 60);
  draws.push({ text: "", size: 12, font: "F1" });
  chapters.forEach((chapter, index) => {
    pushWrapped(chapterTitle(chapter, index), 14, "F2", 70);
    const paragraphs = bodyToParagraphs(chapter.body);
    if (paragraphs.length === 0) draws.push({ text: "", size: 11, font: "F1" });
    paragraphs.forEach((p) => {
      pushWrapped(p, 11, "F1", 90);
      draws.push({ text: "", size: 11, font: "F1" });
    });
  });

  const pageSize = 44;
  const pages: Draw[][] = [];
  for (let i = 0; i < draws.length; i += pageSize) pages.push(draws.slice(i, i + pageSize));
  if (pages.length === 0) pages.push([]);

  const objects: string[] = [];
  const pageIds: number[] = [];
  // 1 catalog, 2 pages, 3 font, 4 font bold, then pairs of page + content
  objects[1] = "<< /Type /Catalog /Pages 2 0 R >>";
  objects[3] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>";
  objects[4] = "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>";
  let nextId = 5;
  for (const page of pages) {
    const pageId = nextId++;
    const contentId = nextId++;
    pageIds.push(pageId);
    let y = 740;
    const commands = ["BT"];
    for (const line of page) {
      commands.push(`/${line.font} ${line.size} Tf`);
      commands.push(`1 0 0 1 72 ${y} Tm`);
      commands.push(`(${toPdfText(line.text)}) Tj`);
      y -= line.font === "F2" ? 22 : 16;
    }
    commands.push("ET");
    const stream = commands.join("\n");
    objects[contentId] = `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
    objects[pageId] =
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] ` +
      `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`;
  }
  objects[2] =
    `<< /Type /Pages /Count ${pageIds.length} /Kids [${pageIds.map((id) => `${id} 0 R`).join(" ")}] >>`;

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (let id = 1; id < objects.length; id++) {
    offsets[id] = pdf.length;
    pdf += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length}\n`;
  pdf += "0000000000 65535 f \n";
  for (let id = 1; id < objects.length; id++) {
    pdf += `${String(offsets[id]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return strToU8(pdf);
}

export function buildManuscriptFile(
  format: ManuscriptExportFormat,
  projectName: string,
  chapters: readonly ManuscriptChapter[],
): { filename: string; bytes: Uint8Array } {
  const base = safeBase(projectName);
  if (format === "md") {
    return { filename: `${base}.md`, bytes: strToU8(chaptersToMarkdown(projectName, chapters)) };
  }
  if (format === "txt") {
    return { filename: `${base}.txt`, bytes: strToU8(chaptersToPlainText(projectName, chapters)) };
  }
  if (format === "docx") {
    return { filename: `${base}.docx`, bytes: chaptersToDocx(projectName, chapters) };
  }
  if (format === "pdf") {
    return { filename: `${base}.pdf`, bytes: chaptersToPdf(projectName, chapters) };
  }
  return { filename: `${base}.epub`, bytes: chaptersToEpub(projectName, chapters) };
}
