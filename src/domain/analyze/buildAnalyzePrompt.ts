import type { AnalyzeDepth, AnalyzeSurfaces } from "@/domain/analyze/types";

export const PASS_A_SYSTEM = `Extract structured story facts from THIS chunk of fiction only. Output valid JSON matching the schema. Use Known entities to resolve aliases. Groups (guilds, companies, orders, houses, crews) go in factions, never characters. Character role: Protagonist, Antagonist, Love Interest, Mentor, Sidekick or Supporting (a minor named person such as a harbormaster or a child is Supporting; use "Other" only for non-people). Do not invent ids. Geography (travels/journeys) only when travel is explicit. Leave unknowns as "" or []. overviewHints.genre/subgenre only if this chunk clearly shows it (no guessing). Output JSON only — no markdown.`;

export const PASS_B_SYSTEM = `You are synthesizing a Story Bible overview and writing-style guide from entity notes + short excerpts. styleSample must describe voice useful for continuing the story (diction, rhythm, POV, tense habits). If excerpts look spoken/dictated, describe the intended literary voice — do not catalogue dictation errors. Genre and subgenre: fill them ONLY when the notes/excerpts clearly show it (e.g. magic, dragons for fantasy); otherwise leave them "" — never guess a genre from a setting alone. Do not paste entire chapters. Output JSON only — no markdown.`;

export const PASS_C_SYSTEM = `Pack themes and travel journeys from the entity list. Prefer fewer high-confidence themes. Output JSON only — no markdown.`;

/** Full JSON sample — use on chunk 0 and repair only (token-heavy). */
export const CHUNK_SCHEMA_HINT = `{
  "characters": [{"name":"","aliases":[],"role":"Supporting","species":"","humanoidForm":null,"personality":"","appearance":"","relationships":[{"targetName":"","note":""}]}],
  "locations": [{"name":"","notes":""}],
  "factions": [{"name":"","type":"","notes":"","members":[]}],
  "beats": [{"title":"","summary":""}],
  "scenes": [{"title":"","pov":"","tense":"","location":"","beat":""}],
  "overviewHints": {"genre":"","subgenre":"","synopsisBeat":"","braindumpBeat":"","keyDetails":[]},
  "worldHints": {"magicRulesHint":"","timelineHint":""},
  "geography": {"travels":[{"fromName":"","toName":"","kind":"road","label":""}],"journeyStops":[{"locationName":"","note":""}]},
  "themes": [],
  "imagePrompts": [{"title":"","prompt":""}],
  "styleNotes": [],
  "chunkSummary": ""
}`;

/**
 * Abbreviated field roster for later Pass A chunks (same keys, far fewer tokens).
 * Models already saw the full sample on chunk 0.
 */
export const CHUNK_SCHEMA_ABBREV =
  "characters[{name,aliases,role,species,humanoidForm,personality,appearance,relationships[{targetName,note}]}], " +
  "locations[{name,notes}], factions[{name,type,notes,members[]}], beats[{title,summary}], scenes[{title,pov,tense,location,beat}], " +
  "overviewHints{genre,subgenre,synopsisBeat,braindumpBeat,keyDetails[]}, " +
  "worldHints{magicRulesHint,timelineHint}, " +
  "geography{travels[{fromName,toName,kind,label}],journeyStops[{locationName,note}]}, " +
  "themes[], imagePrompts[{title,prompt}], styleNotes[], chunkSummary";

/** Pass B synthesis schema — also used on repair. */
export const SYNTH_SCHEMA_HINT = `{
  "styleSample":"",
  "genre":"",
  "subgenre":"",
  "synopsis":"",
  "braindump":"",
  "keyDetails":[],
  "magicRules":"",
  "timeline":"",
  "draftExtraInstructions":"",
  "suggestedTones":[]
}`;

/** Pass C packaging schema — also used on repair. */
export const PACK_SCHEMA_HINT = `{
  "themes":[],
  "canvasNotes":[{"title":"","body":""}],
  "journeys":[{"title":"","stops":[{"locationName":"","note":""}]}]
}`;

export type PassASchemaDetail = "full" | "abbrev";

export function buildPassAPrompt(input: {
  depth: AnalyzeDepth;
  surfaces: AnalyzeSurfaces;
  entityBrief: string;
  digestBrief: string;
  chunkTitle: string;
  chunkText: string;
  /**
   * `full` — embed CHUNK_SCHEMA_HINT (chunk 0 / first extract).
   * `abbrev` — field roster only (later chunks; models already saw full sample).
   * Default `full` for callers that omit the flag.
   */
  schemaDetail?: PassASchemaDetail;
}): { system: string; user: string } {
  const focus: string[] = [];
  if (input.surfaces.bible) focus.push("characters, locations, factions, plot beats/scenes, overview hints, world hints");
  if (input.surfaces.style) focus.push("styleNotes");
  if (input.surfaces.worldMap) {
    if (input.depth === "deep") {
      focus.push("geography travels/journeyStops");
    } else {
      // Quick path: short travel edges when travel is explicit (connected map pins).
      focus.push("short geography travels when travel is explicit (fromName/toName)");
    }
  }
  if (input.surfaces.canvas && input.depth === "deep") {
    focus.push("themes, imagePrompts");
  }
  if (input.depth === "quick") {
    focus.push("Keep fields short; prefer relationships when clear; skip inventing geography");
  }

  const schemaDetail = input.schemaDetail ?? "full";
  const schemaBlock =
    schemaDetail === "full"
      ? `Schema:\n${CHUNK_SCHEMA_HINT}`
      : `Schema fields (same JSON shape as first chunk):\n${CHUNK_SCHEMA_ABBREV}`;

  const parts = [
    input.entityBrief,
    input.digestBrief,
    `Chapter/chunk: ${input.chunkTitle}\n(The title is a label only — never create characters or locations from title words; use names the TEXT itself mentions.)`,
    `Focus: ${focus.join("; ") || "general story facts"}`,
    schemaBlock,
    `TEXT:\n${input.chunkText}`,
    "Return JSON only.",
  ].filter(Boolean);

  return { system: PASS_A_SYSTEM, user: parts.join("\n\n") };
}

export function buildPassBPrompt(input: {
  entityBrief: string;
  styleNotes: string[];
  excerptsBlock: string;
  surfaces: AnalyzeSurfaces;
}): { system: string; user: string } {
  const parts = [
    input.entityBrief,
    input.styleNotes.length
      ? `Style notes from chunks:\n- ${input.styleNotes.join("\n- ")}`
      : "",
    input.excerptsBlock,
    `Include styleSample: ${input.surfaces.style ? "yes" : "no (leave styleSample empty)"}`,
    `Schema:\n${SYNTH_SCHEMA_HINT}`,
    "Return JSON only.",
  ].filter(Boolean);

  return { system: PASS_B_SYSTEM, user: parts.join("\n\n") };
}

export function buildPassCPrompt(input: {
  entityBrief: string;
  existingThemes: string[];
  locationNames: string[];
}): { system: string; user: string } {
  const parts = [
    input.entityBrief,
    input.existingThemes.length
      ? `Existing themes: ${input.existingThemes.join("; ")}`
      : "Themes sparse — propose a few.",
    input.locationNames.length
      ? `Locations: ${input.locationNames.join("; ")}`
      : "",
    `Schema:\n${PACK_SCHEMA_HINT}`,
    "Return JSON only.",
  ].filter(Boolean);

  return { system: PASS_C_SYSTEM, user: parts.join("\n\n") };
}
