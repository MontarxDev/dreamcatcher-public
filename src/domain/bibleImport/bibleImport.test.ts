/** @vitest-environment happy-dom */
import { describe, expect, it, vi } from "vitest";
import { emptyStoryBibleData, newEmptyCharacter } from "@/domain/bible/types";
import { applyBibleImport, buildImportPreview } from "@/domain/bibleImport/applyImport";
import {
  FILL_BATCH_SIZE,
  NOTHING_FILLED_MESSAGE,
  buildFillPrompt,
  fieldsForType,
  fillEntriesWithOllama,
  isSameAsKnownText,
  mergeAiFields,
  parseAiFieldJson,
} from "@/domain/bibleImport/aiFill";
import { htmlToEntryText, parseEntryCsv, parseStructuredText } from "@/domain/bibleImport/parseEntries";
import { docxBytes, entriesFromFile, entriesFromFiles, odtBytes } from "@/domain/bibleImport/readFiles";
import type { ParsedEntry } from "@/domain/bibleImport/types";
import { useBibleStore } from "@/stores/bibleStore";

const backup = vi.hoisted(() => vi.fn(async () => {}));
const ollamaChat = vi.hoisted(() => vi.fn());
vi.mock("@/domain/backup/client", () => ({
  backupBeforeRisky: backup,
}));
vi.mock("@/ai/ollama", () => ({
  ollamaChat,
}));

const MARKDOWN = `# Characters

## Mira Voss
Role: Protagonist
Personality: Dry and watchful

## Tomas Reed
Role: Mentor
Personality: Gentle

## Nell Quinn
Role: Supporting
Personality: Loud

## Ivo Marsh
Role: Antagonist
Personality: Patient

# Places

## Old Harbor
Notes: Fog every morning

## Glass Market
Notes: Sells broken clocks

## North Pier
Notes: Creaks in the wind

# Items

## Lantern of Glass
Kind: artifact
Description: Never goes out

## Salt Knife
Kind: weapon
Description: Short and bright

# Lore

## The Pact
Summary: A promise the harbor keeps

## First Tide
Summary: The night the docks burned

## Second Tide
Summary: The morning the bells rang
`;

function fileOf(name: string, text: string): File {
  return new File([text], name, { type: "text/plain" });
}

describe("bible import parsers", () => {
  it("reads markdown headings and fields into twelve entries", () => {
    const entries = parseStructuredText(MARKDOWN, "cast.md");
    expect(entries).toHaveLength(12);
    expect(entries.filter((e) => e.type === "character")).toHaveLength(4);
    expect(entries.filter((e) => e.type === "place")).toHaveLength(3);
    expect(entries.filter((e) => e.type === "item")).toHaveLength(2);
    expect(entries.filter((e) => e.type === "lore")).toHaveLength(3);
    const mira = entries.find((e) => e.name === "Mira Voss");
    expect(mira?.fields.role).toBe("Protagonist");
    expect(mira?.fields.personality).toBe("Dry and watchful");
  });

  it("reads Name: blocks from a plain text file", () => {
    const entries = parseStructuredText(
      "Name: Mira Voss\nRole: Protagonist\n\nName: Old Harbor\nType: place\nNotes: Fog\n",
      "notes.txt",
    );
    expect(entries.map((e) => [e.type, e.name])).toEqual([
      ["character", "Mira Voss"],
      ["place", "Old Harbor"],
    ]);
    expect(entries[1]?.fields.notes).toBe("Fog");
  });

  it("maps CSV columns onto entry fields", () => {
    const csv = "name,type,role,notes\nMira Voss,character,Protagonist,Dry\nOld Harbor,place,,Fog\nLantern,item,,Bright\nThe Pact,lore,,A promise\n";
    const entries = parseEntryCsv(csv, "bible.csv");
    expect(entries.map((e) => e.type)).toEqual(["character", "place", "item", "lore"]);
    expect(entries[0]?.fields.role).toBe("Protagonist");
    expect(entries[2]?.fields.notes).toBe("Bright");
  });

  it("reads a .docx file", async () => {
    const bytes = docxBytes(["# Mira Voss", "Role: Protagonist", "Personality: Dry"]);
    const file = new File([bytes], "people.docx");
    const entries = await entriesFromFile(file);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.name).toBe("Mira Voss");
    expect(entries[0]?.fields.role).toBe("Protagonist");
  });

  it("reads an .odt file", async () => {
    const bytes = odtBytes([
      { heading: true, text: "Old Harbor" },
      { text: "Notes: Fog every morning" },
    ]);
    const file = new File([bytes], "places.odt");
    const entries = await entriesFromFile(file);
    expect(entries).toHaveLength(1);
    expect(entries[0]?.type).toBe("place");
    expect(entries[0]?.name).toBe("Old Harbor");
    expect(entries[0]?.fields.notes).toBe("Fog every morning");
  });

  it("reads a folder of files and skips unrelated ones", async () => {
    const result = await entriesFromFiles([
      fileOf("characters.md", "## Mira Voss\nRole: Protagonist\n"),
      fileOf("places.txt", "Name: Old Harbor\nType: place\nNotes: Fog\n"),
      fileOf("photo.png", "nope"),
    ]);
    expect(result.entries.map((e) => e.name).sort()).toEqual(["Mira Voss", "Old Harbor"]);
    expect(result.skipped).toEqual(["photo.png"]);
  });

  it("turns HTML headings into entry text", () => {
    expect(htmlToEntryText("<h1>Mira Voss</h1><p>Role: Protagonist</p>")).toContain("# Mira Voss");
  });

  it("types a notes-only entry from its text, and otherwise as a character", () => {
    const entries = parseStructuredText(
      [
        "Name: Pell Venn",
        "Notes: Mara's older brother in the house.",
        "",
        "Name: Salt Knife",
        "Notes: A short bright blade.",
        "",
        "Name: The Pact",
        "Notes: An ancient legend the bells remember.",
        "",
        "Name: Fog Bell",
        "Notes: It rings at dawn.",
      ].join("\n"),
      "notes.txt",
    );
    expect(entries.map((e) => [e.name, e.type])).toEqual([
      ["Pell Venn", "character"],
      ["Salt Knife", "item"],
      ["The Pact", "lore"],
      ["Fog Bell", "character"],
    ]);
  });

  it("keeps a notes-only entry under a Places heading as a place", () => {
    const entries = parseStructuredText("# Places\n\n## Old Harbor\nNotes: Fog every morning\n", "cast.md");
    expect(entries[0]?.type).toBe("place");
  });
});

describe("duplicate detection and undo", () => {
  function bibleWithMira() {
    const data = emptyStoryBibleData();
    const mira = newEmptyCharacter({ name: "Mira Voss", role: "Protagonist", personality: "Keep me" });
    mira.id = "char-mira";
    const kept = newEmptyCharacter({ name: "Kept Ellis", role: "Supporting", personality: "Stays" });
    kept.id = "char-kept";
    data.characters = [mira, kept];
    data.items = [{ id: "item-old", name: "Old Lantern", kind: "lamp", description: "Dim", notes: "" }];
    return data;
  }

  it("marks a same-name card as a duplicate and skips it unless merge is chosen", () => {
    const data = bibleWithMira();
    const entries = parseStructuredText(MARKDOWN, "cast.md");
    const rows = buildImportPreview(data, entries);
    expect(rows.length).toBeGreaterThanOrEqual(10);
    const mira = rows.find((r) => r.entry.name === "Mira Voss")!;
    expect(mira.duplicateId).toBe("char-mira");
    expect(mira.duplicateName).toBe("Mira Voss");
    expect(mira.action).toBe("skip");
    expect(mira.include).toBe(false);

    const skipped = applyBibleImport(data, rows);
    expect(skipped.data.characters.find((c) => c.id === "char-mira")?.personality).toBe("Keep me");
    expect(skipped.data.characters.find((c) => c.id === "char-kept")?.name).toBe("Kept Ellis");
    expect(skipped.data.items.find((i) => i.id === "item-old")?.description).toBe("Dim");
    expect(skipped.summary.added).toBe(rows.filter((r) => r.include).length);

    const mergedRows = rows.map((r) =>
      r.entry.name === "Mira Voss" ? { ...r, include: true, action: "merge" as const } : r,
    );
    const merged = applyBibleImport(data, mergedRows);
    expect(merged.data.characters.find((c) => c.id === "char-mira")?.personality).toBe("Dry and watchful");
    expect(merged.data.characters.find((c) => c.id === "char-kept")?.personality).toBe("Stays");
    expect(merged.data.characters.filter((c) => c.name === "Mira Voss")).toHaveLength(1);
    expect(merged.summary.merged).toBe(1);

    const both = applyBibleImport(data, rows.map((r) =>
      r.entry.name === "Mira Voss" ? { ...r, include: true, action: "keep-both" as const } : r,
    ));
    expect(both.data.characters.filter((c) => c.name === "Mira Voss")).toHaveLength(2);
    expect(both.data.characters.find((c) => c.id === "char-mira")?.personality).toBe("Keep me");
  });

  it("does not delete an existing entry that the file never mentions", () => {
    const data = bibleWithMira();
    const rows = buildImportPreview(data, [
      { type: "item", name: "Salt Knife", fields: { description: "Sharp" }, sourceFile: "items.md" },
    ]);
    const applied = applyBibleImport(data, rows);
    expect(applied.data.items.map((i) => i.name).sort()).toEqual(["Old Lantern", "Salt Knife"]);
    expect(applied.data.characters).toHaveLength(2);
  });

  it("undo restores the Bible from before the import, after a backup snapshot", async () => {
    backup.mockClear();
    const before = bibleWithMira();
    useBibleStore.setState({ data: before, undoStack: [], projectId: "p1" });
    const rows = buildImportPreview(before, parseStructuredText(MARKDOWN, "cast.md"));
    const { commitBibleImport } = await import("@/domain/bibleImport/commitImport");
    const summary = await commitBibleImport(rows);
    expect(backup).toHaveBeenCalledWith("import");
    expect(summary.added).toBeGreaterThanOrEqual(10);
    expect(useBibleStore.getState().data.characters.length).toBeGreaterThan(before.characters.length);
    expect(useBibleStore.getState().undoBible()).toBe("Import Story Bible entries");
    const restored = useBibleStore.getState().data;
    expect(restored.characters.map((c) => c.id)).toEqual(["char-mira", "char-kept"]);
    expect(restored.items.map((i) => i.id)).toEqual(["item-old"]);
    expect(restored.world.locations).toHaveLength(0);
    expect(useBibleStore.getState().undoBible()).toBeNull();
  });
});

describe("local field fill", () => {
  const entries: ParsedEntry[] = [
    {
      type: "character",
      name: "Mira Voss",
      fields: { role: "Protagonist", personality: "Already set" },
      sourceFile: "a.md",
    },
  ];

  it("fills empty fields and leaves text that was already there", () => {
    const next = mergeAiFields(entries, JSON.stringify([
      { name: "Mira Voss", fields: { personality: "Overwrite", appearance: "Scar on the brow" } },
    ]));
    expect(next[0]?.fields.personality).toBe("Already set");
    expect(next[0]?.fields.appearance).toBe("Scar on the brow");
    expect(next[0]?.fields.role).toBe("Protagonist");
  });

  it("rejects a reply that is not JSON", () => {
    expect(() => parseAiFieldJson("sorry, no")).toThrow(/JSON list/);
  });

  it("refuses to call the model when Ollama is off", async () => {
    ollamaChat.mockClear();
    const { useOllamaStatusStore } = await import("@/stores/ollamaStatusStore");
    useOllamaStatusStore.setState({ connected: false });
    await expect(fillEntriesWithOllama(entries)).rejects.toThrow(/Ollama/);
    expect(ollamaChat).not.toHaveBeenCalled();
  });

  it("asks a place only for place fields and marks an inferred value", () => {
    const pell = {
      type: "place" as const,
      name: "Pell Venn",
      fields: { notes: "Mara's older brother in the harbor house." },
      sourceFile: "cast.md",
    };
    expect(fieldsForType("place")).not.toContain("personality");
    expect(fieldsForType("character")).not.toContain("kind");
    const prompt = buildFillPrompt([pell], "Mara waited for her brother Pell.");
    const payload = JSON.parse(prompt.slice(prompt.lastIndexOf("\n[") + 1)) as Array<{ ask: string[] }>;
    expect(payload[0]?.ask).toEqual(["description", "aliases"]);
    expect(payload[0]?.ask).not.toContain("personality");
    expect(payload[0]?.ask).not.toContain("kind");
    expect(prompt).toContain("Mara waited for her brother Pell.");
    expect(prompt).toMatch(/omit|never use an empty string/i);

    const next = mergeAiFields([pell], JSON.stringify({
      entries: [{
        name: "Pell Venn",
        fields: { description: "", personality: "Quiet", notes: "Replaced", aliases: "Pell" },
      }],
    }));
    expect(next[0]?.fields.notes).toBe("Mara's older brother in the harbor house.");
    expect(next[0]?.fields.personality).toBeUndefined();
    expect(next[0]?.fields.description).toBeUndefined();
    expect(next[0]?.inferred).toEqual(["aliases"]);
  });

  it("does not copy one field into another and call it inferred", () => {
    const pell = {
      type: "place" as const,
      name: "Old Harbor",
      fields: { notes: "Fog every morning" },
      sourceFile: "places.md",
    };
    expect(isSameAsKnownText(pell, "Fog every morning")).toBe(true);
    expect(isSameAsKnownText(pell, "  fog   every morning ")).toBe(true);
    expect(isSameAsKnownText(pell, "Old Harbor")).toBe(true);
    expect(isSameAsKnownText(pell, "old harbor")).toBe(true);
    const next = mergeAiFields([pell], JSON.stringify({
      entries: [{
        name: "Old Harbor",
        fields: { description: "Fog every morning", aliases: "The Harbor" },
      }],
    }));
    expect(next[0]?.fields.description).toBeUndefined();
    expect(next[0]?.fields.notes).toBe("Fog every morning");
    expect(next[0]?.inferred).toEqual(["aliases"]);
    const named = mergeAiFields([pell], JSON.stringify({
      entries: [{ name: "Old Harbor", fields: { description: "Old Harbor" } }],
    }));
    expect(named[0]?.fields.description).toBeUndefined();
    expect(named[0]?.inferred ?? []).not.toContain("description");
  });

  it("says so when the model adds nothing", async () => {
    const { useOllamaStatusStore } = await import("@/stores/ollamaStatusStore");
    useOllamaStatusStore.setState({ connected: true });
    ollamaChat.mockResolvedValue({
      kind: "text",
      text: JSON.stringify({ entries: [{ name: "Mira Voss", fields: { appearance: "" } }] }),
    });
    await expect(fillEntriesWithOllama(entries)).rejects.toThrow(NOTHING_FILLED_MESSAGE);
  });

  it("fills in batches of eight, reports progress, and can be cancelled", async () => {
    const { useOllamaStatusStore } = await import("@/stores/ollamaStatusStore");
    useOllamaStatusStore.setState({ connected: true });
    const many = Array.from({ length: 17 }, (_, i) => ({
      type: "character" as const,
      name: `Person ${i + 1}`,
      fields: { notes: `Note ${i + 1}` },
      sourceFile: "cast.md",
    }));
    const sizes: number[] = [];
    ollamaChat.mockImplementation(async (_url: string, _model: string, input: { prompt: string; options?: { jsonFormat?: boolean } }) => {
      expect(input.options?.jsonFormat).toBe(true);
      const payload = JSON.parse(input.prompt.slice(input.prompt.lastIndexOf("\n[") + 1)) as Array<{ name: string }>;
      sizes.push(payload.length);
      expect(payload.length).toBeLessThanOrEqual(FILL_BATCH_SIZE);
      return {
        kind: "text",
        text: JSON.stringify({
          entries: payload.map((row) => ({ name: row.name, fields: { role: "Supporting" } })),
        }),
      };
    });
    const progress: string[] = [];
    const filled = await fillEntriesWithOllama(many, {
      onProgress: ({ done, total }) => progress.push(`${done}/${total}`),
    });
    expect(sizes).toEqual([8, 8, 1]);
    expect(progress[0]).toBe("0/17");
    expect(progress).toEqual(["0/17", "8/17", "16/17", "17/17"]);
    expect(filled.every((e) => e.fields.role === "Supporting" && e.inferred?.includes("role"))).toBe(true);

    const ctrl = new AbortController();
    let calls = 0;
    ollamaChat.mockImplementation(async () => {
      calls += 1;
      if (calls === 1) ctrl.abort();
      return {
        kind: "text",
        text: JSON.stringify({ entries: [{ name: "Person 1", fields: { role: "Mentor" } }] }),
      };
    });
    await expect(fillEntriesWithOllama(many, { signal: ctrl.signal })).rejects.toMatchObject({
      name: "FillCancelled",
    });
    expect(calls).toBe(1);
  });
});
