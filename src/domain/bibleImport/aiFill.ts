import { localChat, localModelFor } from "@/ai/localEngine";
import { aiOfflineHint } from "@/ai/canUseAi";
import { htmlToPlain } from "@/domain/analyze/htmlToPlain";
import type { ImportEntryType, ParsedEntry } from "@/domain/bibleImport/types";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { useSettingsStore } from "@/stores/settingsStore";

/** Fields the local model may fill for each entry type. */
const FIELDS_BY_TYPE: Record<ImportEntryType, readonly string[]> = {
  character: ["role", "personality", "appearance", "species", "aliases", "notes"],
  place: ["description", "notes", "aliases"],
  item: ["kind", "description", "notes", "aliases"],
  lore: ["summary", "notes", "aliases"],
};

export const FILL_BATCH_SIZE = 8;
export const NOTHING_FILLED_MESSAGE = "The local model didn't find anything to add";

export function fieldsForType(type: ImportEntryType): readonly string[] {
  return FIELDS_BY_TYPE[type];
}

function emptyFields(entry: ParsedEntry): string[] {
  return fieldsForType(entry.type).filter((key) => !entry.fields[key]?.trim());
}

function entryText(entry: ParsedEntry): string {
  const known = Object.entries(entry.fields)
    .filter(([, value]) => value.trim())
    .map(([key, value]) => `${key}: ${value.trim()}`);
  return known.join("\n");
}

/**
 * Ask only for empty fields that belong to the entry's type. The manuscript
 * excerpt is context the model may infer from. Empty strings are not an answer.
 */
export function buildFillPrompt(entries: ParsedEntry[], context = ""): string {
  const payload = entries.map((entry) => ({
    name: entry.name,
    type: entry.type,
    text: entryText(entry),
    ask: emptyFields(entry),
  }));
  return [
    "Infer Story Bible fields a writer can review. Use the entry text and the manuscript.",
    'Return JSON only: {"entries":[{"name":"the same name","fields":{"role":"a short value"}}]}.',
    "Include a field only when the text supports it. Omit a field you cannot support. Never use an empty string.",
    "Do not change the name. Do not add a key that is not in that entry's ask list.",
    context.trim() ? `Manuscript:\n${context.trim()}` : "",
    "Entries to fill:",
    JSON.stringify(payload),
  ]
    .filter(Boolean)
    .join("\n");
}

type FieldFill = { name: string; fields: Record<string, string> };

export function parseAiFieldJson(text: string): FieldFill[] {
  const trimmed = text.trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    const objStart = trimmed.indexOf("{");
    const objEnd = trimmed.lastIndexOf("}");
    const arrStart = trimmed.indexOf("[");
    const arrEnd = trimmed.lastIndexOf("]");
    const useObject = objStart >= 0 && (arrStart < 0 || objStart < arrStart);
    const start = useObject ? objStart : arrStart;
    const end = useObject ? objEnd : arrEnd;
    if (start < 0 || end < start) {
      throw new Error("The local model did not return a JSON list of fields.");
    }
    parsed = JSON.parse(trimmed.slice(start, end + 1));
  }
  const rows = Array.isArray(parsed)
    ? parsed
    : parsed && typeof parsed === "object" && Array.isArray((parsed as { entries?: unknown }).entries)
      ? (parsed as { entries: unknown[] }).entries
      : null;
  if (!rows) {
    throw new Error("The local model did not return a JSON list of fields.");
  }
  return rows.flatMap((row) => {
    if (!row || typeof row !== "object") return [];
    const rec = row as { name?: unknown; fields?: unknown };
    if (typeof rec.name !== "string" || !rec.fields || typeof rec.fields !== "object") return [];
    const fields: Record<string, string> = {};
    for (const [key, value] of Object.entries(rec.fields as Record<string, unknown>)) {
      if (typeof value === "string" && value.trim()) fields[key] = value.trim();
    }
    return [{ name: rec.name, fields }];
  });
}

function normalizeFieldText(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * True when the model repeated the entry name or text the writer already
 * typed. That copy is not an inference and must not be labeled as one.
 */
export function isSameAsKnownText(entry: ParsedEntry, value: string): boolean {
  const norm = normalizeFieldText(value);
  if (!norm) return true;
  if (normalizeFieldText(entry.name) === norm) return true;
  return Object.values(entry.fields).some((existing) => normalizeFieldText(existing) === norm);
}

/** Copy model text into empty, type-appropriate fields. Existing text stays. */
export function mergeAiFields(entries: ParsedEntry[], raw: string): ParsedEntry[] {
  const fills = parseAiFieldJson(raw);
  return entries.map((entry) => {
    const hit = fills.find((f) => f.name.trim().toLowerCase() === entry.name.trim().toLowerCase());
    if (!hit) return entry;
    const fields = { ...entry.fields };
    const inferred = new Set(entry.inferred ?? []);
    for (const key of fieldsForType(entry.type)) {
      if (fields[key]?.trim()) continue;
      const value = hit.fields[key];
      if (!value?.trim() || isSameAsKnownText({ ...entry, fields }, value)) continue;
      fields[key] = value.trim();
      inferred.add(key);
    }
    return { ...entry, fields, inferred: [...inferred] };
  });
}

export type FillProgress = { done: number; total: number };

export class FillCancelled extends Error {
  readonly entries: ParsedEntry[];

  constructor(entries: ParsedEntry[]) {
    super("Fill cancelled.");
    this.name = "FillCancelled";
    this.entries = entries;
  }
}

function filledCount(before: ParsedEntry[], after: ParsedEntry[]): number {
  let n = 0;
  after.forEach((entry, i) => {
    const prev = new Set(before[i]?.inferred ?? []);
    for (const key of entry.inferred ?? []) {
      if (!prev.has(key)) n += 1;
    }
  });
  return n;
}

function isAbort(err: unknown): boolean {
  return err instanceof DOMException && err.name === "AbortError";
}

/**
 * Plain text from the open project, capped so a fill request stays small.
 * Folders and binned chapters are skipped.
 */
export function manuscriptExcerpt(
  docs: Array<{ kind?: string; deletedAt?: string | null; body?: string | null }>,
  maxChars = 4000,
): string {
  const parts: string[] = [];
  let used = 0;
  for (const doc of docs) {
    if (doc.kind === "folder" || doc.deletedAt) continue;
    const plain = htmlToPlain(doc.body ?? "").trim();
    if (!plain) continue;
    const room = maxChars - used;
    if (room <= 0) break;
    const slice = plain.slice(0, room);
    parts.push(slice);
    used += slice.length;
  }
  return parts.join("\n\n");
}

/**
 * Ask the local model, eight entries at a time, only for empty fields that
 * fit each type. Calls Ollama directly (JSON mode) and never a cloud route.
 */
export async function fillEntriesWithOllama(
  entries: ParsedEntry[],
  opts?: {
    context?: string;
    signal?: AbortSignal;
    onProgress?: (progress: FillProgress) => void;
  },
): Promise<ParsedEntry[]> {
  if (!useOllamaStatusStore.getState().connected) {
    throw new Error(aiOfflineHint());
  }
  const settings = useSettingsStore.getState();
  const merged: ParsedEntry[] = entries.map((entry) => ({
    ...entry,
    fields: { ...entry.fields },
    inferred: [...(entry.inferred ?? [])],
  }));
  const total = merged.length;
  let added = 0;
  // The first batch has started. Callers can show "Filling…" before the model returns.
  if (total > 0) opts?.onProgress?.({ done: 0, total });
  for (let cursor = 0; cursor < total; cursor += FILL_BATCH_SIZE) {
    if (opts?.signal?.aborted) throw new FillCancelled(merged);
    const batch = merged.slice(cursor, cursor + FILL_BATCH_SIZE);
    const worth = batch.some((entry) => emptyFields(entry).length > 0);
    if (worth) {
      let result;
      try {
        result = await localChat(settings, localModelFor(settings, useOllamaStatusStore.getState().models), {
          tool: "bible-import",
          system: "You fill Story Bible fields from the writer's own text. JSON only. Omit fields you cannot support.",
          prompt: buildFillPrompt(batch, opts?.context ?? ""),
          options: {
            temperature: 0.2,
            maxTokens: 1200,
            stream: false,
            jsonFormat: true,
            signal: opts?.signal,
          },
        });
      } catch (err) {
        if (isAbort(err) || opts?.signal?.aborted) throw new FillCancelled(merged);
        throw err;
      }
      if (opts?.signal?.aborted) throw new FillCancelled(merged);
      if (result.kind !== "text") {
        throw new Error("The local model did not return text.");
      }
      const filled = mergeAiFields(batch, result.text);
      added += filledCount(batch, filled);
      merged.splice(cursor, filled.length, ...filled);
    }
    opts?.onProgress?.({ done: Math.min(cursor + FILL_BATCH_SIZE, total), total });
  }
  if (added === 0) throw new Error(NOTHING_FILLED_MESSAGE);
  return merged;
}
