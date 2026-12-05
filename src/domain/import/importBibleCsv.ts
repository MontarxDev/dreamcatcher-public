import { matchFactionName } from "@/domain/analyze/nameOverlap";
import { matchName } from "@/domain/analyze/normalizeName";
import {
  factionTypeForName,
  isLegacyFactionLocation,
  stripLegacyFactionNote,
} from "@/domain/bible/factionMigration";
import { setFactionRelation } from "@/domain/bible/factionLinks";
import {
  newEmptyCharacter,
  newEmptyFaction,
  newId,
  type StoryBibleData,
} from "@/domain/bible/types";
import { groupNameHead } from "@/domain/bibleSync/groupNames";
import { useBibleStore } from "@/stores/bibleStore";

export type CsvKind = "characters" | "locations" | "factions";

export type CsvImportResult = {
  added: number;
  skipped: number;
  byKind: Record<CsvKind, number>;
  /** Member names that matched no Character card (not linked). */
  unknownMembers: string[];
};

/**
 * RFC 4180-ish CSV: quoted fields may hold commas, doubled quotes and
 * newlines; a leading BOM and CRLF line ends are accepted. Blank rows are
 * dropped; cells are trimmed.
 */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let inQ = false;
  const endCell = () => {
    row.push(cur.trim());
    cur = "";
  };
  const endRow = () => {
    endCell();
    if (row.some((c) => c !== "")) rows.push(row);
    row = [];
  };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQ) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cur += '"';
          i++;
        } else inQ = false;
      } else cur += ch;
      continue;
    }
    if (ch === '"') inQ = true;
    else if (ch === ",") endCell();
    else if (ch === "\n") endRow();
    else if (ch === "\r") {
      if (src[i + 1] !== "\n") endRow();
    } else cur += ch;
  }
  if (cur !== "" || row.length) endRow();
  return rows;
}

const KIND_WORDS: Record<string, CsvKind> = {
  character: "characters",
  characters: "characters",
  people: "characters",
  location: "locations",
  locations: "locations",
  place: "locations",
  places: "locations",
  world: "locations",
  faction: "factions",
  factions: "factions",
  group: "factions",
  groups: "factions",
  organization: "factions",
  organizations: "factions",
};

function kindWord(v: string): CsvKind | null {
  return KIND_WORDS[v.trim().toLowerCase()] ?? null;
}

/** "[Factions]", "# Factions", "Factions:" alone on a row start a section. */
function sectionMarker(row: string[]): CsvKind | null {
  const cells = row.filter((c) => c !== "");
  if (cells.length !== 1 || row[0] === "") return null;
  const m = cells[0]!.match(/^(?:#+\s*|\[\s*)?([a-z]+)\s*\]?\s*:?$/i);
  return m ? kindWord(m[1]!) : null;
}

/** Which Bible section a header row describes (old detection kept). */
export function detectCsvKind(headers: string[]): CsvKind {
  const h = headers.map((x) => x.trim().toLowerCase());
  const has = (k: string) => h.includes(k);
  if (has("faction") || has("goals") || has("members") || has("allies") || has("rivals")) {
    return "factions";
  }
  if (h.some((x) => x.includes("location")) || (has("notes") && !has("role"))) return "locations";
  if (has("description") && !has("role") && !has("personality")) return "locations";
  return "characters";
}

const SECTION_COLUMNS = ["section", "kind", "category"];

function splitList(v: string | undefined): string[] {
  return (v ?? "")
    .split(/[;|]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Import characters, locations and factions from CSV into the Story Bible
 * (non-destructive: existing names are skipped, nothing is overwritten).
 * - Characters: name,role,personality,appearance[,aliases]
 * - Locations: name,notes[,aliases]
 * - Factions: name,type,description,goals,members,aliases,allies,rivals
 *   (lists separated by ";" or "|"; members link existing / imported
 *   Character cards, allies / rivals link Faction cards)
 * A `section` (or `kind` / `category`) column mixes kinds per row; marker
 * rows ("[Factions]", "# Factions", "Factions:") start a block with its own
 * header row. Without either, the kind comes from `kind` or the header.
 * Group names ("Old Guild") and legacy "Faction / organization" World rows
 * become Faction cards, as everywhere else.
 */
export function importBibleCsv(
  csvText: string,
  kind: CsvKind | "auto" = "auto",
): CsvImportResult {
  const rows = parseCsv(csvText);
  const store = useBibleStore.getState();
  const data = structuredClone(store.data) as StoryBibleData;
  data.factions = data.factions ?? [];
  const result: CsvImportResult = {
    added: 0,
    skipped: 0,
    byKind: { characters: 0, locations: 0, factions: 0 },
    unknownMembers: [],
  };
  const pendingLinks: Array<{
    factionId: string;
    members: string[];
    allies: string[];
    rivals: string[];
  }> = [];
  let dataRows = 0;

  const addFaction = (row: Record<string, string>, fallbackDesc = "") => {
    const name = (row.name || row.faction || row.group || "").trim();
    if (!name) return void result.skipped++;
    const cands = data.factions.map((f) => ({ id: f.id, name: f.name, aliases: f.aliases ?? [] }));
    if (matchFactionName(name, cands)) return void result.skipped++;
    const aliases = splitList(row.aliases);
    const f = newEmptyFaction({
      name,
      type: (row.type || "").trim() || factionTypeForName(name),
      description: (row.description || row.notes || fallbackDesc).trim(),
      goals: (row.goals || "").trim(),
      ...(aliases.length ? { aliases } : {}),
    });
    data.factions.push(f);
    pendingLinks.push({
      factionId: f.id,
      members: splitList(row.members),
      allies: splitList(row.allies),
      rivals: splitList(row.rivals),
    });
    result.added++;
    result.byKind.factions++;
  };

  const addCharacter = (row: Record<string, string>) => {
    const name = (row.name || row.character || "").trim();
    if (!name) return void result.skipped++;
    if (groupNameHead(name)) {
      return addFaction({ name, description: row.personality || row.notes || row.description || "", aliases: row.aliases ?? "" });
    }
    if (data.characters.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      return void result.skipped++;
    }
    const aliases = splitList(row.aliases);
    data.characters.push(
      newEmptyCharacter({
        name,
        role: (row.role || "Supporting").trim() || "Supporting",
        personality: (row.personality || row.notes || "").trim(),
        appearance: (row.appearance || "").trim(),
        ...(aliases.length ? { aliases } : {}),
      }),
    );
    result.added++;
    result.byKind.characters++;
  };

  const addLocation = (row: Record<string, string>) => {
    const name = (row.name || row.location || "").trim();
    if (!name) return void result.skipped++;
    const notes = (row.notes || row.description || "").trim();
    if (isLegacyFactionLocation({ notes })) {
      return addFaction({ name, aliases: row.aliases ?? "" }, stripLegacyFactionNote(notes));
    }
    if (data.world.locations.some((l) => l.name.toLowerCase() === name.toLowerCase())) {
      return void result.skipped++;
    }
    const aliases = splitList(row.aliases);
    data.world.locations.push({
      id: newId("loc"),
      name,
      notes,
      ...(aliases.length ? { aliases } : {}),
    });
    result.added++;
    result.byKind.locations++;
  };

  let headers: string[] | null = null;
  let blockKind: CsvKind | null = null;
  for (const cells of rows) {
    const marker = sectionMarker(cells);
    if (marker) {
      blockKind = marker;
      headers = null;
      continue;
    }
    if (!headers) {
      headers = cells.map((c) => c.toLowerCase());
      continue;
    }
    const row: Record<string, string> = {};
    headers.forEach((h, idx) => {
      if (h && row[h] === undefined) row[h] = cells[idx] ?? "";
    });
    dataRows++;
    const sectionCol = SECTION_COLUMNS.find((c) => headers!.includes(c));
    const rowKind =
      (sectionCol ? kindWord(row[sectionCol] ?? "") : null) ??
      blockKind ??
      (kind !== "auto" ? kind : sectionCol ? "characters" : detectCsvKind(headers));
    if (rowKind === "factions") addFaction(row);
    else if (rowKind === "locations") addLocation(row);
    else addCharacter(row);
  }
  if (dataRows === 0) throw new Error("CSV needs a header row and at least one data row.");

  // Links last so members / allies may name rows further down the file.
  let next = data;
  const charCands = () =>
    next.characters.map((c) => ({ id: c.id, name: c.name, aliases: c.aliases ?? [] }));
  const facCands = () =>
    next.factions.map((f) => ({ id: f.id, name: f.name, aliases: f.aliases ?? [] }));
  for (const link of pendingLinks) {
    const f = next.factions.find((x) => x.id === link.factionId)!;
    for (const m of link.members) {
      const c = matchName(m, charCands());
      if (!c) {
        if (!result.unknownMembers.includes(m)) result.unknownMembers.push(m);
      } else if (!f.memberIds.includes(c.id)) f.memberIds.push(c.id);
    }
    for (const [names, rel] of [
      [link.allies, "ally"],
      [link.rivals, "rival"],
    ] as const) {
      for (const n of names) {
        const other = matchFactionName(n, facCands());
        if (other && other.id !== f.id) next = setFactionRelation(next, f.id, other.id, rel);
      }
    }
  }

  store.setData(next);
  return result;
}

const KIND_LABEL: Record<CsvKind, [string, string]> = {
  characters: ["character", "characters"],
  locations: ["location", "locations"],
  factions: ["faction", "factions"],
};

/** One-line result note ("CSV: added 2 characters, 1 faction; skipped 1."). */
export function csvImportSummary(r: CsvImportResult): string {
  const parts = (Object.keys(KIND_LABEL) as CsvKind[])
    .filter((k) => r.byKind[k] > 0)
    .map((k) => `${r.byKind[k]} ${KIND_LABEL[k][r.byKind[k] === 1 ? 0 : 1]}`);
  let out = parts.length
    ? `CSV: added ${parts.join(", ")}; skipped ${r.skipped}.`
    : `CSV: nothing new added; skipped ${r.skipped}.`;
  if (r.unknownMembers.length) {
    out += ` Unknown members (add them as Characters first): ${r.unknownMembers.join(", ")}.`;
  }
  return out;
}
