import { normalizeName } from "@/domain/analyze/normalizeName";
import {
  defaultAlwaysIncludeForRole,
  newId,
  type BibleCharacter,
  type BibleItem,
  type BibleLore,
  type BibleLocation,
  type StoryBibleData,
} from "@/domain/bible/types";
import type {
  ImportAction,
  ImportPreviewRow,
  ImportSummary,
  ParsedEntry,
} from "@/domain/bibleImport/types";

type Existing = {
  id: string;
  name: string;
  type: ParsedEntry["type"];
  aliases: string[];
};

function existingCards(data: StoryBibleData): Existing[] {
  const out: Existing[] = [];
  for (const c of data.characters) {
    out.push({ id: c.id, name: c.name, type: "character", aliases: c.aliases ?? [] });
  }
  for (const l of data.world.locations) {
    out.push({ id: l.id, name: l.name, type: "place", aliases: l.aliases ?? [] });
  }
  for (const item of data.items) {
    out.push({ id: item.id, name: item.name, type: "item", aliases: item.aliases ?? [] });
  }
  for (const lore of data.lore) {
    out.push({ id: lore.id, name: lore.name, type: "lore", aliases: lore.aliases ?? [] });
  }
  return out;
}

function sameName(a: string, b: string): boolean {
  const na = normalizeName(a);
  const nb = normalizeName(b);
  return Boolean(na) && na === nb;
}

function matches(entry: ParsedEntry, card: { name: string; aliases: string[] }): boolean {
  if (sameName(entry.name, card.name)) return true;
  return card.aliases.some((alias) => sameName(entry.name, alias));
}

/**
 * Duplicate means the same type and the same name (or an alias), in the Bible
 * or earlier in this batch. Default action is skip, so nothing is overwritten
 * until the writer picks merge or keep both.
 */
export function buildImportPreview(data: StoryBibleData, entries: ParsedEntry[]): ImportPreviewRow[] {
  const cards = existingCards(data);
  const rows: ImportPreviewRow[] = [];
  entries.forEach((entry, index) => {
    const hit = cards.find((c) => c.type === entry.type && matches(entry, c));
    const batch = rows.find((r) => r.entry.type === entry.type && matches(entry, {
      name: r.entry.name,
      aliases: splitList(r.entry.fields.aliases),
    }));
    const duplicateId = hit?.id ?? (batch ? `batch:${batch.id}` : undefined);
    const duplicateName = hit?.name ?? batch?.entry.name;
    const action: ImportAction = duplicateId ? "skip" : "add";
    rows.push({
      id: `row-${index + 1}`,
      include: action !== "skip",
      entry,
      duplicateId,
      duplicateName,
      action,
    });
  });
  return rows;
}

function splitList(value: string | undefined): string[] {
  return (value ?? "")
    .split(/[;|,]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function fill(current: string, incoming: string | undefined, replace: boolean): string {
  const next = incoming?.trim() ?? "";
  if (!next) return current;
  if (!current.trim() || replace) return next;
  return current;
}

function mergeAliases(current: string[] | undefined, incoming: string | undefined, replace: boolean): string[] {
  const added = splitList(incoming);
  if (replace && added.length) return added;
  const out = [...(current ?? [])];
  const seen = new Set(out.map((a) => normalizeName(a)));
  for (const alias of added) {
    const key = normalizeName(alias);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(alias);
  }
  return out;
}

function characterFrom(entry: ParsedEntry, id = newId("char")): BibleCharacter {
  const role = entry.fields.role?.trim() || "Supporting";
  const note = entry.fields.notes?.trim() ?? "";
  return {
    id,
    name: entry.name,
    aliases: splitList(entry.fields.aliases),
    role,
    species: entry.fields.species?.trim() ?? "",
    humanoidForm: false,
    personality: entry.fields.personality?.trim() ?? "",
    appearance: entry.fields.appearance?.trim() ?? "",
    relationshipLinks: note ? [{ targetId: "", note }] : [],
    alwaysInclude: defaultAlwaysIncludeForRole(role),
    protected: false,
    portraitImageIds: [],
  };
}

function placeFrom(entry: ParsedEntry, id = newId("loc")): BibleLocation {
  const aliases = splitList(entry.fields.aliases);
  const notes = [entry.fields.notes, entry.fields.description].filter((s) => s?.trim()).join("\n");
  return {
    id,
    name: entry.name,
    ...(aliases.length ? { aliases } : {}),
    notes,
  };
}

function itemFrom(entry: ParsedEntry, id = newId("item")): BibleItem {
  const aliases = splitList(entry.fields.aliases);
  return {
    id,
    name: entry.name,
    ...(aliases.length ? { aliases } : {}),
    kind: entry.fields.kind?.trim() ?? "",
    description: entry.fields.description?.trim() ?? "",
    notes: entry.fields.notes?.trim() ?? "",
  };
}

function loreFrom(entry: ParsedEntry, id = newId("lore")): BibleLore {
  const aliases = splitList(entry.fields.aliases);
  return {
    id,
    name: entry.name,
    ...(aliases.length ? { aliases } : {}),
    summary: entry.fields.summary?.trim() || entry.fields.description?.trim() || "",
    notes: entry.fields.notes?.trim() ?? "",
  };
}

function mergeCharacter(card: BibleCharacter, entry: ParsedEntry): BibleCharacter {
  const note = entry.fields.notes?.trim() ?? "";
  const links = card.relationshipLinks.map((l) => ({ ...l }));
  if (note) {
    const general = links.find((l) => l.targetId === "");
    if (general) general.note = note;
    else links.push({ targetId: "", note });
  }
  const role = fill(card.role, entry.fields.role, true);
  return {
    ...card,
    name: card.name.trim() ? card.name : entry.name,
    aliases: mergeAliases(card.aliases, entry.fields.aliases, false),
    role,
    species: fill(card.species, entry.fields.species, true),
    personality: fill(card.personality, entry.fields.personality, true),
    appearance: fill(card.appearance, entry.fields.appearance, true),
    relationshipLinks: links,
    alwaysInclude: card.alwaysInclude,
  };
}

function mergePlace(card: BibleLocation, entry: ParsedEntry): BibleLocation {
  const aliases = mergeAliases(card.aliases, entry.fields.aliases, false);
  const incoming = [entry.fields.notes, entry.fields.description].filter((s) => s?.trim()).join("\n");
  return {
    ...card,
    ...(aliases.length ? { aliases } : {}),
    notes: fill(card.notes, incoming, true),
  };
}

function mergeItem(card: BibleItem, entry: ParsedEntry): BibleItem {
  const aliases = mergeAliases(card.aliases, entry.fields.aliases, false);
  return {
    ...card,
    ...(aliases.length ? { aliases } : {}),
    kind: fill(card.kind, entry.fields.kind, true),
    description: fill(card.description, entry.fields.description, true),
    notes: fill(card.notes, entry.fields.notes, true),
  };
}

function mergeLore(card: BibleLore, entry: ParsedEntry): BibleLore {
  const aliases = mergeAliases(card.aliases, entry.fields.aliases, false);
  return {
    ...card,
    ...(aliases.length ? { aliases } : {}),
    summary: fill(card.summary, entry.fields.summary || entry.fields.description, true),
    notes: fill(card.notes, entry.fields.notes, true),
  };
}

function append(data: StoryBibleData, entry: ParsedEntry): StoryBibleData {
  if (entry.type === "character") {
    return { ...data, characters: [...data.characters, characterFrom(entry)] };
  }
  if (entry.type === "place") {
    return {
      ...data,
      world: { ...data.world, locations: [...data.world.locations, placeFrom(entry)] },
    };
  }
  if (entry.type === "item") return { ...data, items: [...data.items, itemFrom(entry)] };
  return { ...data, lore: [...data.lore, loreFrom(entry)] };
}

/**
 * Apply checked rows. Skip and unchecked rows change nothing. Merge updates
 * the named card and leaves every other card in place. Keep both adds a new
 * card beside the existing one.
 */
export function applyBibleImport(
  data: StoryBibleData,
  rows: ImportPreviewRow[],
): { data: StoryBibleData; summary: ImportSummary } {
  let next = data;
  const summary: ImportSummary = { added: 0, merged: 0, skipped: 0 };
  const addedIds = new Map<string, string>();

  for (const row of rows) {
    if (!row.include || row.action === "skip") {
      summary.skipped += 1;
      continue;
    }
    if (row.action === "merge" && row.duplicateId && !row.duplicateId.startsWith("batch:")) {
      next = mergeInto(next, row.duplicateId, row.entry);
      summary.merged += 1;
      continue;
    }
    if (row.action === "merge" && row.duplicateId?.startsWith("batch:")) {
      const target = addedIds.get(row.duplicateId.slice("batch:".length));
      if (target) {
        next = mergeInto(next, target, row.entry);
        summary.merged += 1;
        continue;
      }
    }
    const before = next;
    next = append(next, row.entry);
    const created = newestId(before, next);
    if (created) addedIds.set(row.id, created);
    summary.added += 1;
  }
  return { data: next, summary };
}

function newestId(before: StoryBibleData, after: StoryBibleData): string | null {
  const ids = new Set([
    ...before.characters.map((c) => c.id),
    ...before.world.locations.map((l) => l.id),
    ...before.items.map((i) => i.id),
    ...before.lore.map((l) => l.id),
  ]);
  const created = [
    ...after.characters,
    ...after.world.locations,
    ...after.items,
    ...after.lore,
  ].find((c) => !ids.has(c.id));
  return created?.id ?? null;
}

function mergeInto(data: StoryBibleData, id: string, entry: ParsedEntry): StoryBibleData {
  if (entry.type === "character") {
    return {
      ...data,
      characters: data.characters.map((c) => (c.id === id ? mergeCharacter(c, entry) : c)),
    };
  }
  if (entry.type === "place") {
    return {
      ...data,
      world: {
        ...data.world,
        locations: data.world.locations.map((l) => (l.id === id ? mergePlace(l, entry) : l)),
      },
    };
  }
  if (entry.type === "item") {
    return { ...data, items: data.items.map((item) => (item.id === id ? mergeItem(item, entry) : item)) };
  }
  return { ...data, lore: data.lore.map((lore) => (lore.id === id ? mergeLore(lore, entry) : lore)) };
}
