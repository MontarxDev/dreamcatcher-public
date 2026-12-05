import { parseCsv } from "@/domain/import/importBibleCsv";
import type { ImportEntryType, ParsedEntry } from "@/domain/bibleImport/types";

const TYPE_HEADINGS: Record<string, ImportEntryType> = {
  character: "character",
  characters: "character",
  people: "character",
  person: "character",
  cast: "character",
  place: "place",
  places: "place",
  location: "place",
  locations: "place",
  world: "place",
  item: "item",
  items: "item",
  object: "item",
  objects: "item",
  artifact: "item",
  artifacts: "item",
  lore: "lore",
  history: "lore",
  myth: "lore",
  myths: "lore",
};

const FIELD_KEYS: Record<string, string> = {
  name: "name",
  role: "role",
  personality: "personality",
  appearance: "appearance",
  species: "species",
  aliases: "aliases",
  alias: "aliases",
  notes: "notes",
  note: "notes",
  description: "description",
  summary: "summary",
  kind: "kind",
  type: "type",
  relationships: "notes",
  relationship: "notes",
};

export function typeFromFilename(filename: string): ImportEntryType | null {
  const base = filename.replace(/^.*[/\\]/, "").replace(/\.[^.]+$/, "").toLowerCase();
  const token = base.split(/[^a-z]+/).find(Boolean) ?? "";
  return TYPE_HEADINGS[token] ?? TYPE_HEADINGS[base] ?? null;
}

function entryTypeFromValue(value: string): ImportEntryType | null {
  return TYPE_HEADINGS[value.trim().toLowerCase()] ?? null;
}

function fieldKey(label: string): string | null {
  return FIELD_KEYS[label.trim().toLowerCase()] ?? null;
}

type BufferEntry = {
  name: string;
  type: ImportEntryType | null;
  fields: Record<string, string>;
  body: string[];
};

const CONTENT_CUES: Array<[ImportEntryType, RegExp]> = [
  ["character", /\b(he|she|they|him|her|his|hers|brother|sister|daughter|son|mother|father|wife|husband|protagonist|antagonist|keeper|captain)\b/gi],
  ["place", /\b(city|town|village|harbor|harbour|forest|castle|kingdom|island|street|mountain|river|tavern|inn|dock|pier|market)\b/gi],
  ["item", /\b(sword|knife|blade|ring|lantern|artifact|weapon|armor|armour|amulet|potion|relic)\b/gi],
  ["lore", /\b(legend|myth|prophecy|ancient|ritual|goddess|\bgod\b|history)\b/gi],
];

/** A notes-only entry is typed from what it says. A tie, or no cue, is null. */
export function inferTypeFromNotes(text: string): ImportEntryType | null {
  let best: ImportEntryType | null = null;
  let bestN = 0;
  let tie = false;
  for (const [type, re] of CONTENT_CUES) {
    const n = text.match(re)?.length ?? 0;
    if (n === 0) continue;
    if (n > bestN) {
      best = type;
      bestN = n;
      tie = false;
    } else if (n === bestN) {
      tie = true;
    }
  }
  if (!best || tie) return null;
  return best;
}

function resolveType(buf: BufferEntry, fallback: ImportEntryType | null): ImportEntryType {
  const explicit = buf.fields.type ? entryTypeFromValue(buf.fields.type) : null;
  if (explicit) return explicit;
  if (buf.type) return buf.type;
  if (buf.fields.role || buf.fields.personality || buf.fields.appearance || buf.fields.species) {
    return "character";
  }
  if (buf.fields.kind) return "item";
  if (buf.fields.summary) return "lore";
  if (fallback) return fallback;
  const notes = [buf.fields.notes, ...buf.body].filter((part) => part.trim()).join("\n");
  return inferTypeFromNotes(notes) ?? "character";
}

function flush(buf: BufferEntry | null, fallback: ImportEntryType | null, sourceFile: string, out: ParsedEntry[]) {
  if (!buf) return;
  const name = (buf.fields.name || buf.name).trim();
  const body = buf.body.join("\n").trim();
  if (!name && !body && Object.keys(buf.fields).length === 0) return;
  const type = resolveType(buf, fallback);
  const fields: Record<string, string> = {};
  for (const [key, value] of Object.entries(buf.fields)) {
    if (key === "name" || key === "type") continue;
    if (value.trim()) fields[key] = value.trim();
  }
  if (body) {
    const slot = type === "character"
      ? (fields.personality ? "notes" : "personality")
      : type === "place"
        ? "notes"
        : type === "item"
          ? (fields.description ? "notes" : "description")
          : (fields.summary ? "notes" : "summary");
    fields[slot] = fields[slot] ? `${fields[slot]}\n${body}` : body;
  }
  if (!name) return;
  out.push({ type, name, fields, sourceFile });
}

/**
 * Headings start entries. A heading that is only a type word ("Characters",
 * "Places") sets the section. `Label: value` lines fill fields. A new
 * `Name:` line starts another entry.
 */
export function parseStructuredText(text: string, sourceFile = ""): ParsedEntry[] {
  const fallback = typeFromFilename(sourceFile);
  const out: ParsedEntry[] = [];
  let section: ImportEntryType | null = fallback;
  let buf: BufferEntry | null = null;

  const open = (name: string): BufferEntry => {
    flush(buf, section, sourceFile, out);
    return { name, type: section, fields: {}, body: [] };
  };

  for (const rawLine of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) {
      if (buf && buf.body.length) buf.body.push("");
      continue;
    }
    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      const title = heading[2]!.trim();
      const asType = entryTypeFromValue(title);
      if (asType && title.split(/\s+/).length <= 2) {
        flush(buf, section, sourceFile, out);
        buf = null;
        section = asType;
        continue;
      }
      buf = open(title);
      continue;
    }
    const field = line.match(/^([A-Za-z][A-Za-z /]{0,30}):\s*(.*)$/);
    if (field) {
      const key = fieldKey(field[1]!);
      const value = field[2] ?? "";
      if (key === "name") {
        const started = buf && (buf.name || buf.body.some((b) => b.trim()) || Object.keys(buf.fields).length);
        if (!buf || started) buf = open(value.trim());
        buf.name = value.trim();
        buf.fields.name = value.trim();
        continue;
      }
      if (!buf) buf = open("");
      if (key) {
        buf.fields[key] = buf.fields[key] ? `${buf.fields[key]}; ${value.trim()}` : value.trim();
      } else {
        buf.body.push(line);
      }
      continue;
    }
    if (!buf) buf = open(line);
    else buf.body.push(line);
  }
  flush(buf, section, sourceFile, out);
  return out;
}

const CSV_TYPE: Record<string, ImportEntryType> = TYPE_HEADINGS;

function csvHeaderKey(header: string): string {
  const h = header.trim().toLowerCase();
  if (h === "name" || h === "title") return "name";
  if (h === "type" || h === "category" || h === "section") return "type";
  if (h === "item kind" || h === "object") return "kind";
  return fieldKey(h) ?? h;
}

/** First row is the header. A type/category column, or the file name, sets the entry type. */
export function parseEntryCsv(text: string, sourceFile = ""): ParsedEntry[] {
  const rows = parseCsv(text);
  if (rows.length < 2) return [];
  const headers = rows[0]!.map(csvHeaderKey);
  const fallback = typeFromFilename(sourceFile);
  const out: ParsedEntry[] = [];
  for (const row of rows.slice(1)) {
    const fields: Record<string, string> = {};
    headers.forEach((key, i) => {
      const value = (row[i] ?? "").trim();
      if (!key || !value) return;
      fields[key] = value;
    });
    const name = fields.name?.trim() ?? "";
    if (!name) continue;
    const typed = fields.type ? CSV_TYPE[fields.type.trim().toLowerCase()] : null;
    const type =
      typed ??
      (fields.role || fields.personality || fields.appearance || fields.species
        ? "character"
        : fields.kind
          ? "item"
          : fields.summary
            ? "lore"
            : fallback ?? inferTypeFromNotes(fields.notes ?? "") ?? "character");
    delete fields.name;
    delete fields.type;
    out.push({ type, name, fields, sourceFile });
  }
  return out;
}

/** Turn HTML headings into the `# title` lines the text parser already understands. */
export function htmlToEntryText(html: string): string {
  return html
    .replace(/<h([1-6])[^>]*>/gi, "\n# ")
    .replace(/<\/h[1-6]>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
