/** @vitest-environment happy-dom */
import { deflateRawSync, crc32 } from "node:zlib";
import { describe, expect, it, vi } from "vitest";
import { IMPORT_FILE_ACCEPT } from "@/domain/import/importAnyFile";
import { parseManuscriptFile } from "@/domain/import/parseManuscript";

const CONTENT_XML = `<?xml version="1.0" encoding="UTF-8"?>
<office:document-content xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0" xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0" xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0" office:version="1.3">
  <office:body>
    <office:text>
      <text:h text:style-name="Heading_20_1" text:outline-level="1">Chapter 1</text:h>
      <text:p text:style-name="Text_20_body">The bell rang once.</text:p>
      <text:p text:style-name="Text_20_body">Mara <text:span text:style-name="T1">waited</text:span> on the pier.</text:p>
      <text:h text:style-name="Heading_20_1" text:outline-level="1">Chapter 2</text:h>
      <text:p text:style-name="Text_20_body">The tide turned.<text:line-break/>She counted two ships.</text:p>
      <text:h text:style-name="Heading_20_1" text:outline-level="1">Chapter 3</text:h>
      <text:p text:style-name="Text_20_body">She counted the lanterns.</text:p>
      <text:p text:style-name="Text_20_body">Then she<text:s text:c="2"/>went home.</text:p>
    </office:text>
  </office:body>
</office:document-content>
`;

const MANIFEST_XML = `<?xml version="1.0" encoding="UTF-8"?>
<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3">
  <manifest:file-entry manifest:full-path="/" manifest:media-type="application/vnd.oasis.opendocument.text"/>
  <manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml"/>
</manifest:manifest>
`;

function u16(n: number): Buffer {
  const b = Buffer.alloc(2);
  b.writeUInt16LE(n);
  return b;
}

function u32(n: number): Buffer {
  const b = Buffer.alloc(4);
  b.writeUInt32LE(n >>> 0);
  return b;
}

/** LibreOffice-style zip: mimetype stored first, the rest deflated. */
function odtBytes(): Buffer {
  const files: { name: string; data: Buffer; method: 0 | 8 }[] = [
    { name: "mimetype", data: Buffer.from("application/vnd.oasis.opendocument.text"), method: 0 },
    { name: "content.xml", data: Buffer.from(CONTENT_XML), method: 8 },
    { name: "META-INF/manifest.xml", data: Buffer.from(MANIFEST_XML), method: 8 },
  ];
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  let offset = 0;
  for (const file of files) {
    const name = Buffer.from(file.name);
    const crc = crc32(file.data);
    const compressed = file.method === 8 ? deflateRawSync(file.data) : file.data;
    const local = Buffer.concat([
      u32(0x04034b50),
      u16(20),
      u16(0),
      u16(file.method),
      u16(0),
      u16(0),
      u32(crc),
      u32(compressed.length),
      u32(file.data.length),
      u16(name.length),
      u16(0),
      name,
      compressed,
    ]);
    const central = Buffer.concat([
      u32(0x02014b50),
      u16(20),
      u16(20),
      u16(0),
      u16(file.method),
      u16(0),
      u16(0),
      u32(crc),
      u32(compressed.length),
      u32(file.data.length),
      u16(name.length),
      u16(0),
      u16(0),
      u16(0),
      u16(0),
      u32(0),
      u32(offset),
      name,
    ]);
    offset += local.length;
    locals.push(local);
    centrals.push(central);
  }
  const centralDir = Buffer.concat(centrals);
  const eocd = Buffer.concat([
    u32(0x06054b50),
    u16(0),
    u16(0),
    u16(files.length),
    u16(files.length),
    u32(centralDir.length),
    u32(offset),
    u16(0),
  ]);
  return Buffer.concat([...locals, centralDir, eocd]);
}

describe("odt manuscript import", () => {
  it("accepts .odt in the shared file picker", () => {
    expect(IMPORT_FILE_ACCEPT).toContain(".odt");
    expect(IMPORT_FILE_ACCEPT).toContain("application/vnd.oasis.opendocument.text");
  });

  it("imports three Chapter N headings with paragraphs intact and no network", async () => {
    const calls: string[] = [];
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      calls.push(String(input));
      return Promise.reject(new Error("network"));
    });
    try {
      const file = new File([odtBytes()], "three-chapters.odt", {
        type: "application/vnd.oasis.opendocument.text",
      });
      const parsed = await parseManuscriptFile(file);
      expect(parsed.format).toBe("odt");
      expect(parsed.explicitChapterHeadings).toBe(3);
      expect(parsed.confidence).toBe("clear");
      expect(parsed.chapters.map((c) => c.title)).toEqual([
        "Chapter 1",
        "Chapter 2",
        "Chapter 3",
      ]);
      expect(parsed.chapters[0]!.html).toContain("<p>The bell rang once.</p>");
      expect(parsed.chapters[0]!.html).toContain("<p>Mara waited on the pier.</p>");
      expect(parsed.chapters[1]!.html).toContain("The tide turned.");
      expect(parsed.chapters[1]!.html).toContain("She counted two ships.");
      expect(parsed.chapters[2]!.html).toContain("<p>She counted the lanterns.</p>");
      expect(parsed.chapters[2]!.html).toContain("<p>Then she  went home.</p>");
      expect(calls).toEqual([]);
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
