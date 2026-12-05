import { jsonrepair } from "jsonrepair";
import { fillOrAppend, normalizeName } from "@/domain/analyze/normalizeName";
import { factionTypeForName } from "@/domain/bible/factionMigration";
import { groupNameHead, isGroupTypeHint } from "@/domain/bibleSync/groupNames";
import {
  emptyChunkExtract,
  type ExtractCharacter,
  type ExtractFaction,
  emptyPackagingExtract,
  emptySynthesisExtract,
  type ChunkExtract,
  type PackagingExtract,
  type SynthesisExtract,
  type WorldMapEdgeKind,
} from "@/domain/analyze/types";

function asString(v: unknown): string {
  return typeof v === "string" ? v : v == null ? "" : String(v);
}

function asStringArray(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return v.map(asString).filter((s) => s.trim());
}

function asBoolOrNull(v: unknown): boolean | null {
  if (v === true || v === false) return v;
  return null;
}

const EDGE_KINDS = new Set(["road", "sea", "portal", "other"]);

function asEdgeKind(v: unknown): WorldMapEdgeKind {
  const s = asString(v);
  return EDGE_KINDS.has(s) ? (s as WorldMapEdgeKind) : "other";
}

/** Strip markdown fences and extract first JSON object. */
export function extractJsonObject(raw: string): string {
  let text = raw.trim();
  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) text = fence[1].trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start >= 0 && end > start) {
    return text.slice(start, end + 1);
  }
  return text;
}

/**
 * A reply that hit the model's token cap ends mid-JSON ("…\"keyDetails\":[\"a\",\"Three slow lantern swin").
 * Keep everything that was complete: cut at the last comma outside a string and close the
 * open arrays/objects. A dangling half-written element or key is dropped, never invented.
 * Returns null when there is nothing to salvage.
 */
export function salvageTruncatedJson(raw: string): string | null {
  const start = raw.indexOf("{");
  if (start < 0) return null;
  const text = raw.slice(start);
  const stack: string[] = [];
  let inString = false;
  let escaped = false;
  let cut: { at: number; closers: string } | null = null;
  const closersOf = (st: string[]) => [...st].reverse().join("");
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") stack.push("}");
    else if (ch === "[") stack.push("]");
    else if (ch === "}" || ch === "]") stack.pop();
    else if (ch === ",") cut = { at: i, closers: closersOf(stack) };
  }
  if (stack.length === 0) return null; // balanced: not a truncation problem
  if (!inString) {
    // Cut exactly after a complete value (no trailing comma/colon): close and try.
    const body = text.trimEnd();
    if (!/[,:]$/.test(body)) {
      try {
        const whole = body + closersOf(stack);
        JSON.parse(whole);
        return whole;
      } catch {
        /* fall through to the comma cut */
      }
    }
  }
  return cut ? text.slice(0, cut.at) + cut.closers : null;
}

function repairedObject(candidate: string): unknown {
  const parsed: unknown = JSON.parse(jsonrepair(candidate));
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new SyntaxError("repaired JSON is not an object");
  }
  return parsed;
}

export function parseJsonLoose(raw: string): unknown {
  const sliced = extractJsonObject(raw);
  try {
    return JSON.parse(sliced);
  } catch (err) {
    // Truncation is cut first: jsonrepair would invent null or close a
    // half-written string. Trailing commas, unquoted keys, and fences are
    // repaired from the extracted object.
    const attempts: string[] = [];
    const cut = salvageTruncatedJson(raw.replace(/^[\s\S]*?```(?:json)?\s*(?=\{)/i, ""));
    if (cut) attempts.push(cut);
    if (!attempts.includes(sliced)) attempts.push(sliced);
    let last: unknown = err;
    for (const candidate of attempts) {
      if (!candidate.includes("{")) continue;
      try {
        return repairedObject(candidate);
      } catch (repairErr) {
        last = repairErr;
      }
    }
    throw last instanceof Error ? last : err;
  }
}

/**
 * Groups never become Characters (same rule as bibleSync): a character whose
 * name reads as a group ("Old Guild", "Order of the Heron") or whose role is a
 * group hint ("faction", "organization") moves to `factions`, merged by name
 * with any faction the model already listed.
 */
export function routeGroupCharacters(
  characters: ExtractCharacter[],
  factions: ExtractFaction[],
): { characters: ExtractCharacter[]; factions: ExtractFaction[] } {
  const keptChars: ExtractCharacter[] = [];
  const outFactions = factions.map((f) => ({ ...f, aliases: [...f.aliases], members: [...f.members] }));
  for (const c of characters) {
    const isGroup = !!c.name.trim() && (groupNameHead(c.name) !== null || isGroupTypeHint(c.role));
    if (!isGroup) {
      keptChars.push(c);
      continue;
    }
    const key = normalizeName(c.name);
    const existing = outFactions.find(
      (f) => normalizeName(f.name) === key || f.aliases.some((a) => normalizeName(a) === key),
    );
    if (existing) {
      existing.notes = fillOrAppend(existing.notes, c.personality);
      if (!existing.type.trim()) existing.type = factionTypeForName(c.name);
      for (const a of c.aliases) {
        if (a.trim() && !existing.aliases.some((x) => normalizeName(x) === normalizeName(a))) {
          existing.aliases.push(a.trim());
        }
      }
    } else {
      outFactions.push({
        name: c.name.trim(),
        aliases: c.aliases.map((a) => a.trim()).filter(Boolean),
        type: factionTypeForName(c.name),
        notes: c.personality.trim(),
        members: [],
      });
    }
  }
  // "Mara → Iron Company: sworn member" is membership, not a character link.
  const bare = (n: string) => normalizeName(n.trim().replace(/^the\s+/i, ""));
  const chars = keptChars.map((c) => {
    const rels = c.relationships.filter((r) => {
      if (!MEMBER_NOTE_RE.test(r.note)) return true;
      const f = outFactions.find((x) =>
        [x.name, ...x.aliases].some((n) => bare(n) === bare(r.targetName)),
      );
      if (!f) return true;
      if (!f.members.some((m) => normalizeName(m) === normalizeName(c.name))) {
        f.members.push(c.name.trim());
      }
      return false;
    });
    return rels.length === c.relationships.length ? c : { ...c, relationships: rels };
  });
  return { characters: chars, factions: outFactions };
}

export const MEMBER_NOTE_RE =
  /\b(?:member|joined|belongs?|serves?|works? for|recruit(?:ed)?|leader|leads|captain|agent|founder|initiate|sworn)\b/i;

export function parseChunkExtract(raw: string): ChunkExtract {
  const base = emptyChunkExtract();
  let data: unknown;
  try {
    data = parseJsonLoose(raw);
  } catch {
    return base;
  }
  if (!data || typeof data !== "object") return base;
  const o = data as Record<string, unknown>;

  const characters = Array.isArray(o.characters)
    ? o.characters.map((c) => {
        const x = (c ?? {}) as Record<string, unknown>;
        const relationships = Array.isArray(x.relationships)
          ? x.relationships.map((r) => {
              const rr = (r ?? {}) as Record<string, unknown>;
              return {
                targetName: asString(rr.targetName),
                note: asString(rr.note),
              };
            })
          : [];
        return {
          name: asString(x.name),
          aliases: asStringArray(x.aliases),
          role: asString(x.role) || "Other",
          species: asString(x.species),
          humanoidForm: asBoolOrNull(x.humanoidForm),
          personality: asString(x.personality),
          appearance: asString(x.appearance),
          relationships,
        };
      })
    : [];

  const locations = Array.isArray(o.locations)
    ? o.locations.map((l) => {
        const x = (l ?? {}) as Record<string, unknown>;
        return { name: asString(x.name), notes: asString(x.notes) };
      })
    : [];

  const parsedFactions: ExtractFaction[] = Array.isArray(o.factions)
    ? o.factions
        .map((f) => {
          const x = (f ?? {}) as Record<string, unknown>;
          const name = asString(x.name).trim();
          return {
            name,
            aliases: asStringArray(x.aliases).map((a) => a.trim()),
            type: asString(x.type).trim() || (name ? factionTypeForName(name) : ""),
            notes: asString(x.notes || x.description).trim(),
            members: asStringArray(x.members).map((m) => m.trim()),
          };
        })
        .filter((f) => f.name)
    : [];
  const routed = routeGroupCharacters(characters, parsedFactions);

  const beats = Array.isArray(o.beats)
    ? o.beats.map((b) => {
        const x = (b ?? {}) as Record<string, unknown>;
        return { title: asString(x.title), summary: asString(x.summary) };
      })
    : [];

  const scenes = Array.isArray(o.scenes)
    ? o.scenes.map((s) => {
        const x = (s ?? {}) as Record<string, unknown>;
        return {
          title: asString(x.title),
          pov: asString(x.pov),
          tense: asString(x.tense),
          location: asString(x.location),
          beat: asString(x.beat),
        };
      })
    : [];

  const oh = (o.overviewHints ?? {}) as Record<string, unknown>;
  const wh = (o.worldHints ?? {}) as Record<string, unknown>;
  const geo = (o.geography ?? {}) as Record<string, unknown>;

  const travels = Array.isArray(geo.travels)
    ? geo.travels.map((t) => {
        const x = (t ?? {}) as Record<string, unknown>;
        return {
          fromName: asString(x.fromName),
          toName: asString(x.toName),
          kind: asEdgeKind(x.kind),
          label: asString(x.label),
        };
      })
    : [];

  const journeyStops = Array.isArray(geo.journeyStops)
    ? geo.journeyStops.map((j) => {
        const x = (j ?? {}) as Record<string, unknown>;
        return {
          locationName: asString(x.locationName),
          note: asString(x.note),
        };
      })
    : [];

  const imagePrompts = Array.isArray(o.imagePrompts)
    ? o.imagePrompts.map((i) => {
        const x = (i ?? {}) as Record<string, unknown>;
        return { title: asString(x.title), prompt: asString(x.prompt) };
      })
    : [];

  return {
    characters: routed.characters,
    locations,
    factions: routed.factions,
    beats,
    scenes,
    overviewHints: {
      genre: asString(oh.genre),
      subgenre: asString(oh.subgenre),
      synopsisBeat: asString(oh.synopsisBeat),
      braindumpBeat: asString(oh.braindumpBeat),
      keyDetails: asStringArray(oh.keyDetails),
    },
    worldHints: {
      magicRulesHint: asString(wh.magicRulesHint),
      timelineHint: asString(wh.timelineHint),
    },
    geography: { travels, journeyStops },
    themes: asStringArray(o.themes),
    imagePrompts,
    styleNotes: asStringArray(o.styleNotes),
    chunkSummary: asString(o.chunkSummary),
  };
}

export function parseSynthesisExtract(raw: string): SynthesisExtract {
  const base = emptySynthesisExtract();
  let data: unknown;
  try {
    data = parseJsonLoose(raw);
  } catch {
    return base;
  }
  if (!data || typeof data !== "object") return base;
  const o = data as Record<string, unknown>;
  return {
    styleSample: asString(o.styleSample),
    genre: asString(o.genre),
    subgenre: asString(o.subgenre),
    synopsis: asString(o.synopsis),
    braindump: asString(o.braindump),
    keyDetails: asStringArray(o.keyDetails),
    magicRules: asString(o.magicRules),
    timeline: asString(o.timeline),
    draftExtraInstructions: asString(o.draftExtraInstructions),
    suggestedTones: asStringArray(o.suggestedTones),
  };
}

export function parsePackagingExtract(raw: string): PackagingExtract {
  const base = emptyPackagingExtract();
  let data: unknown;
  try {
    data = parseJsonLoose(raw);
  } catch {
    return base;
  }
  if (!data || typeof data !== "object") return base;
  const o = data as Record<string, unknown>;
  const canvasNotes = Array.isArray(o.canvasNotes)
    ? o.canvasNotes.map((n) => {
        const x = (n ?? {}) as Record<string, unknown>;
        return { title: asString(x.title), body: asString(x.body) };
      })
    : [];
  const journeys = Array.isArray(o.journeys)
    ? o.journeys.map((j) => {
        const x = (j ?? {}) as Record<string, unknown>;
        const stops = Array.isArray(x.stops)
          ? x.stops.map((s) => {
              const ss = (s ?? {}) as Record<string, unknown>;
              return {
                locationName: asString(ss.locationName),
                note: asString(ss.note),
              };
            })
          : [];
        return { title: asString(x.title), stops };
      })
    : [];
  return {
    themes: asStringArray(o.themes),
    canvasNotes,
    journeys,
  };
}
