import { titleFreeVariant } from "@/domain/bibleSync/names";
import type {
  BibleCharacter,
  BibleFaction,
  BibleLocation,
  StoryBibleData,
} from "@/domain/bible/types";

/** Soft cap for native title tooltips. */
export const HOVER_BLURB_MAX = 160;

/** Soft cap for the personality snippet before joining. */
const PERSONALITY_SNIPPET_MAX = 80;

/** Normalize runs of whitespace to a single space and trim. */
export function normalizeWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/**
 * Truncate to maxLen code units. If truncated and non-empty, append `…`
 * (ellipsis counts toward the cap).
 */
export function truncateWithEllipsis(
  text: string,
  maxLen: number = HOVER_BLURB_MAX,
): string {
  const t = normalizeWhitespace(text);
  if (t.length <= maxLen) return t;
  if (maxLen <= 1) return "…".slice(0, maxLen);
  return `${t.slice(0, maxLen - 1)}…`;
}

/** First sentence (through `.` `!` `?`) or first ~80 chars. */
export function personalitySnippet(personality: string): string {
  const t = normalizeWhitespace(personality);
  if (!t) return "";
  const sentenceEnd = t.search(/[.!?]/);
  if (sentenceEnd >= 0) {
    return normalizeWhitespace(t.slice(0, sentenceEnd + 1));
  }
  if (t.length <= PERSONALITY_SNIPPET_MAX) return t;
  return truncateWithEllipsis(t, PERSONALITY_SNIPPET_MAX);
}

function firstRelationshipNote(c: BibleCharacter): string {
  for (const link of c.relationshipLinks ?? []) {
    const note = normalizeWhitespace(link.note ?? "");
    if (note) return note;
  }
  return "";
}

function isHumanSpecies(species: string): boolean {
  return normalizeWhitespace(species).toLowerCase() === "human";
}

/**
 * Stitch a character hover blurb from existing Bible fields (no AI).
 * Sparse (only role or nothing) → `{Role} in Story Bible` / `Story Bible character`.
 */
export function blurbForCharacter(c: BibleCharacter): string {
  const role = normalizeWhitespace(c.role ?? "");
  const speciesRaw = normalizeWhitespace(c.species ?? "");
  const species =
    speciesRaw && !isHumanSpecies(speciesRaw) ? speciesRaw : "";
  const personality = personalitySnippet(c.personality ?? "");
  const relNote = firstRelationshipNote(c);

  const hasExtra = Boolean(species || personality || relNote);
  if (!hasExtra) {
    if (role) return truncateWithEllipsis(`${role} in Story Bible`);
    return "Story Bible character";
  }

  const parts: string[] = [];
  if (role) parts.push(role);
  if (species) parts.push(species);
  if (personality) parts.push(personality);
  if (relNote) parts.push(relNote);

  return truncateWithEllipsis(parts.join("; "));
}

export function blurbForFaction(f: BibleFaction): string {
  const type = normalizeWhitespace(f.type ?? "");
  const head = type ? `Faction (${type})` : "Faction";
  const desc = normalizeWhitespace(f.description ?? "");
  if (desc) return truncateWithEllipsis(`${head} — ${desc}`);
  return type ? head : "Faction in Story Bible";
}

export function blurbForLocation(l: BibleLocation): string {
  const notes = normalizeWhitespace(l.notes ?? "");
  if (!notes) return "Location in Story Bible";
  return truncateWithEllipsis(notes);
}

/**
 * Case-insensitive map from character, location and faction names/aliases → blurb.
 * Later inserts of the same key (lowercase) do not overwrite the first.
 */
export function buildHoverLookup(
  bible: StoryBibleData,
): Map<string, string> {
  const map = new Map<string, string>();
  const put = (name: string, blurb: string) => {
    const key = name.trim().toLowerCase();
    if (key.length < 2) return;
    if (!map.has(key)) map.set(key, blurb);
  };

  for (const c of bible.characters) {
    const blurb = blurbForCharacter(c);
    put(c.name, blurb);
    for (const a of c.aliases ?? []) {
      put(a, blurb);
    }
  }
  for (const l of bible.world.locations) {
    const blurb = blurbForLocation(l);
    put(l.name, blurb);
    for (const a of l.aliases ?? []) {
      put(a, blurb);
    }
  }
  for (const f of bible.factions ?? []) {
    const blurb = blurbForFaction(f);
    put(f.name, blurb);
    for (const a of f.aliases ?? []) {
      put(a, blurb);
    }
  }
  // Unified title rule: the title-free form ("Hook" for "Captain Hook")
  // points at the card too — unless two cards share it ("Mr./Mrs. Hale")
  // or an explicit name/alias already owns it.
  const bare = new Map<string, string[]>();
  for (const c of bible.characters) {
    const v = titleFreeVariant(c.name);
    if (!v) continue;
    const key = v.trim().toLowerCase();
    bare.set(key, [...(bare.get(key) ?? []), blurbForCharacter(c)]);
  }
  for (const [key, blurbs] of bare) {
    if (blurbs.length === 1) put(key, blurbs[0]!);
  }
  return map;
}

/** Resolve blurb for matched manuscript text (case-insensitive). */
export function blurbForMatchedName(
  bible: StoryBibleData,
  matchedText: string,
): string | undefined {
  return buildHoverLookup(bible).get(matchedText.trim().toLowerCase());
}

/** Rich hover / keyboard card for a manuscript name (QA r4). No AI. */
export type BibleHoverCard = {
  kind: "Character" | "Location" | "Faction";
  name: string;
  /** One-line subtitle (role · species / faction type). */
  subtitle: string;
  /** Up to 4 short fact lines from existing fields. */
  facts: string[];
  aliases: string[];
  tab: "characters" | "world" | "factions";
};

const clip = (t: string, n = 140) => truncateWithEllipsis(t ?? "", n);

export function hoverCardForMatchedName(
  bible: StoryBibleData,
  matchedText: string,
): BibleHoverCard | null {
  const key = matchedText.trim().toLowerCase();
  if (!key) return null;
  const hit = (name: string, aliases?: string[]) =>
    name.trim().toLowerCase() === key ||
    (aliases ?? []).some((a) => a.trim().toLowerCase() === key) ||
    (titleFreeVariant(name) ?? "").trim().toLowerCase() === key;
  const c = bible.characters.find((x) => hit(x.name, x.aliases));
  if (c) {
    const facts: string[] = [];
    const p = personalitySnippet(c.personality ?? "");
    if (p) facts.push(p);
    if (normalizeWhitespace(c.appearance ?? "")) facts.push(`Looks: ${clip(c.appearance, 110)}`);
    const byId = new Map(bible.characters.map((x) => [x.id, x.name]));
    for (const l of c.relationshipLinks ?? []) {
      const note = normalizeWhitespace(l.note ?? "");
      if (!note) continue;
      const who = l.targetId ? byId.get(l.targetId) : "";
      facts.push(clip(who ? `${who}: ${note}` : note, 110));
      if (facts.length >= 4) break;
    }
    const species = normalizeWhitespace(c.species ?? "");
    return {
      kind: "Character",
      name: c.name,
      subtitle: [normalizeWhitespace(c.role ?? ""), species].filter(Boolean).join(" · "),
      facts: facts.slice(0, 4),
      aliases: (c.aliases ?? []).filter((a) => a.trim()).slice(0, 4),
      tab: "characters",
    };
  }
  const l = bible.world.locations.find((x) => hit(x.name, x.aliases));
  if (l) {
    const notes = normalizeWhitespace(l.notes ?? "");
    return { kind: "Location", name: l.name, subtitle: "Location", facts: notes ? [clip(notes, 220)] : [], aliases: (l.aliases ?? []).slice(0, 4), tab: "world" };
  }
  const f = (bible.factions ?? []).find((x) => hit(x.name, x.aliases));
  if (f) {
    const d = normalizeWhitespace(f.description ?? "");
    return { kind: "Faction", name: f.name, subtitle: normalizeWhitespace(f.type ?? "") || "Faction", facts: d ? [clip(d, 220)] : [], aliases: (f.aliases ?? []).slice(0, 4), tab: "factions" };
  }
  return null;
}
