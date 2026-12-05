import {
  isAiFieldHidden,
  isAlwaysOnCharacter,
  type BibleChiclet,
  type BibleCharacter,
  type BibleFaction,
  type BibleLocation,
  type StoryBibleData,
} from "@/domain/bible/types";
import { currentChapterPosition, progressionNote, type ChapterPosition } from "@/domain/bible/progressions";
import { hiddenFromAiAt, itemStateAt, itemStateNote } from "@/domain/bible/chapterGates";
import { isEntityMentioned } from "@/domain/prompt/mentionMatch";
import { titleFreeVariant } from "@/domain/bibleSync/names";

export type FormatBibleOptions = {
  /** Chapter being written, for chapter-scoped Bible changes (default: the open chapter). */
  chapterPosition?: ChapterPosition | null;
  /** When false, returns empty string (Bible not used). */
  enabled?: boolean;
  /** Chiclet ids to exclude for this generation only. */
  excludeIds?: string[];
  /**
   * `full` — style, premise, synopsis + facts (default).
   * `slim` — cast/world/key facts only (use when long manuscript lookback
   * already carries voice; Write uses slim when lookback ≥400 words within
   * the 1500–2000 coherence window so style is not duplicated).
   */
  mode?: "full" | "slim";
  /** Hard cap on total words in the finished block (default 1500). */
  maxWords?: number;
  /**
   * Selection + lookback (or other manuscript context). Used to mention-gate
   * Supporting cast and large location lists (Q5). When omitted/empty, only
   * alwaysInclude / main-cast characters inject.
   */
  contextText?: string;
};

/** Result of formatting: block text + chiclets for entities actually injected. */
export type FormatBibleResult = {
  block: string;
  chiclets: BibleChiclet[];
};

/** Field budgets (words unless noted). */
const BUDGET = {
  styleWords: 400,
  braindumpWords: 200,
  synopsisWords: 200,
  magicRulesWords: 200,
  timelineWords: 150,
  keyDetailsTotalWords: 150,
  keyDetailLineChars: 150,
  personalityChars: 80,
  appearanceChars: 60,
  relNoteChars: 60,
  maxRelsPerChar: 3,
  maxAliases: 3,
  locationNotesChars: 80,
  beatSummaryChars: 80,
  outlineSummaryChars: 100,
  maxBeats: 20,
  maxOutline: 30,
  maxCharacters: 40,
  maxLocations: 30,
  defaultMaxWords: 1500,
  slimMaxWords: 900,
  /** Prefer mention-gate locations when the list is this large or bigger. */
  locationMentionGateMin: 8,
  /** Factions: only relevant ones (named / member present), at most this many. */
  maxFactions: 6,
  factionDescriptionChars: 80,
  factionGoalsChars: 60,
  maxFactionMembers: 4,
  maxFactionLinks: 3,
} as const;

function clipWords(s: string, maxWords: number): string {
  const t = s.trim();
  if (!t) return "";
  const words = t.split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) return t;
  return `${words.slice(0, maxWords).join(" ")}…`;
}

/** Prefix of the style line; tests and Chat detect it to know a style was sent. */
/** Tester round (item 12): Bible facts are canon, not suggestions. */
export const CANON_LINE =
  "(Canon: these facts are true in this story. Never contradict them — what people wear and own, who is related to whom, what has already happened.)";

export const STYLE_LINE_PREFIX = "You are writing in the style of:";

/**
 * The one place the user's Style/Voice text becomes a prompt line. Returns ""
 * when no style is written. Callers that do not use the full Bible block
 * (Related Words, Chapter titles, ...) reuse this with a tiny word cap.
 */
export function formatStyleLine(
  data: StoryBibleData,
  maxWords: number,
): string {
  const sample = data.overview.styleSample?.trim() ?? "";
  if (!sample) return "";
  return `${STYLE_LINE_PREFIX} ${clipWords(sample, maxWords)}`;
}

function clipChars(s: string, maxChars: number): string {
  const t = s.trim();
  if (!t) return "";
  if (t.length <= maxChars) return t;
  return `${t.slice(0, Math.max(0, maxChars - 1))}…`;
}

function enforceWordBudget(block: string, maxWords: number): string {
  const words = block.split(/\s+/).filter(Boolean);
  if (words.length <= maxWords) return block;
  return `${words.slice(0, maxWords).join(" ")}…`;
}

/**
 * Build removable “Looked at” chiclets from full bible contents (no mention-gate).
 * Prefer formatBibleForPromptWithChiclets for History honesty.
 */
export function buildBibleChiclets(data: StoryBibleData): BibleChiclet[] {
  const chiclets: BibleChiclet[] = [];

  if (data.overview.styleSample.trim()) {
    chiclets.push({
      id: "style",
      label: "Style sample",
      kind: "style",
    });
  }
  if (data.overview.braindump.trim()) {
    chiclets.push({
      id: "premise",
      label: "Premise",
      kind: "premise",
    });
  }
  if (data.overview.genre.trim()) {
    chiclets.push({
      id: "genre",
      label: `Genre: ${data.overview.genre.trim()}`,
      kind: "genre",
    });
  }
  for (const character of data.characters) {
    if (!character.name.trim()) continue;
    chiclets.push({
      id: `character:${character.id}`,
      label: character.name.trim(),
      kind: "character",
    });
  }
  for (const location of data.world.locations) {
    if (!location.name.trim()) continue;
    chiclets.push({
      id: `location:${location.id}`,
      label: location.name.trim(),
      kind: "location",
    });
  }
  for (const faction of data.factions ?? []) {
    if (!faction.name.trim()) continue;
    chiclets.push({
      id: `faction:${faction.id}`,
      label: faction.name.trim(),
      kind: "faction",
    });
  }
  if (data.world.magicRules.trim()) {
    chiclets.push({
      id: "world-rules",
      label: "World rules",
      kind: "world",
    });
  }
  if (data.world.timeline.trim()) {
    chiclets.push({
      id: "timeline",
      label: "Timeline",
      kind: "timeline",
    });
  }
  if (data.keyDetails.trim()) {
    // Split key details into short chips when they look like "Tone: x"
    const lines = data.keyDetails
      .split(/\n|;/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) {
      chiclets.push({ id: "key-details", label: "Key details", kind: "keyDetail" });
    } else {
      lines.forEach((line, index) => {
        chiclets.push({
          id: `key-details:${index}`,
          label: line.length > 40 ? `${line.slice(0, 37)}…` : line,
          kind: "keyDetail",
        });
      });
    }
  }
  return chiclets;
}

/**
 * Include character when alwaysInclude / main cast OR name/alias match in
 * contextText. Chiclet exclude always wins.
 */
export function shouldIncludeCharacter(
  c: BibleCharacter,
  opts: {
    contextText?: string;
    excludeIds?: Iterable<string>;
  } = {},
): boolean {
  if (!c.name.trim()) return false;
  const exclude = new Set(opts.excludeIds ?? []);
  if (exclude.has(`character:${c.id}`)) return false;
  if (isAlwaysOnCharacter(c)) return true;
  // Unified title rule: "Hook" mentions the card "Captain Hook".
  const bare = titleFreeVariant(c.name);
  return isEntityMentioned(opts.contextText, c.name, bare ? [...(c.aliases ?? []), bare] : c.aliases);
}

/**
 * Locations: when list is large and context is present, mention-gate;
 * otherwise include all named locations not chiclet-excluded.
 */
export function shouldIncludeLocation(
  loc: BibleLocation,
  opts: {
    contextText?: string;
    excludeIds?: Iterable<string>;
    locationCount: number;
  },
): boolean {
  if (!loc.name.trim()) return false;
  const exclude = new Set(opts.excludeIds ?? []);
  if (exclude.has(`location:${loc.id}`)) return false;

  const ctx = (opts.contextText ?? "").trim();
  const gate =
    opts.locationCount >= BUDGET.locationMentionGateMin && ctx.length > 0;
  if (!gate) return true;
  return isEntityMentioned(ctx, loc.name, loc.aliases);
}

function characterMentioned(c: BibleCharacter, contextText: string): boolean {
  if (!c.name.trim()) return false;
  const bare = titleFreeVariant(c.name);
  return isEntityMentioned(contextText, c.name, bare ? [...(c.aliases ?? []), bare] : c.aliases);
}

/**
 * Factions relevant to the text being worked on: named (name / alias) in
 * `contextText`, or with a member character named there. Without context
 * text nothing is relevant — the full faction list is never sent. Chiclet
 * excludes (`faction:<id>`, and excluded member characters) win. Capped.
 */
export function relevantFactions(
  data: Pick<StoryBibleData, "characters"> & { factions?: BibleFaction[] },
  opts: { contextText?: string; excludeIds?: Iterable<string> },
): BibleFaction[] {
  const ctx = (opts.contextText ?? "").trim();
  const factions = data.factions ?? [];
  if (!ctx || factions.length === 0) return [];
  const exclude = new Set(opts.excludeIds ?? []);
  const present = new Set(
    data.characters
      .filter((c) => !exclude.has(`character:${c.id}`) && characterMentioned(c, ctx))
      .map((c) => c.id),
  );
  return factions
    .filter(
      (f) =>
        f.name.trim() &&
        !exclude.has(`faction:${f.id}`) &&
        (isEntityMentioned(ctx, f.name, f.aliases) || f.memberIds.some((id) => present.has(id))),
    )
    .slice(0, BUDGET.maxFactions);
}

/** One line of free text for a "; "-joined entry: no trailing . ; , */
function entryText(s: string, maxChars: number): string {
  return clipChars(s.replace(/\s+/g, " ").replace(/[\s.;,]+$/u, ""), maxChars);
}

/** One compact prompt entry for a faction (hidden-from-AI fields left out). */
function formatFactionEntry(
  f: BibleFaction,
  charName: Map<string, string>,
  factionName: Map<string, string>,
): string {
  let head = f.name.trim();
  if (f.type.trim()) head += ` [${clipChars(f.type, 30)}]`;
  const aliases = (f.aliases ?? [])
    .map((a) => a.trim())
    .filter((a) => a.length >= 2)
    .slice(0, BUDGET.maxAliases);
  if (aliases.length) head += ` (aka ${aliases.join("/")})`;
  if (f.description.trim() && !isAiFieldHidden(f.aiHiddenFields, "description")) {
    head += ` — ${entryText(f.description, BUDGET.factionDescriptionChars)}`;
  }
  const bits = [head];
  if (f.goals.trim() && !isAiFieldHidden(f.aiHiddenFields, "goals")) {
    bits.push(`goals: ${entryText(f.goals, BUDGET.factionGoalsChars)}`);
  }
  const names = (ids: string[], map: Map<string, string>, max: number) =>
    ids
      .map((id) => map.get(id))
      .filter((n): n is string => Boolean(n))
      .slice(0, max);
  const members = names(f.memberIds, charName, BUDGET.maxFactionMembers);
  if (members.length) bits.push(`members: ${members.join(", ")}`);
  const allies = names(f.allyIds, factionName, BUDGET.maxFactionLinks);
  if (allies.length) bits.push(`allies: ${allies.join(", ")}`);
  const rivals = names(f.rivalIds, factionName, BUDGET.maxFactionLinks);
  if (rivals.length) bits.push(`rivals: ${rivals.join(", ")}`);
  return bits.join("; ");
}

/**
 * Format Story Bible into prompt context + chiclets for entities that were
 * actually injected (same inclusion set as the block). History “Looked at”
 * must use these chiclets, not the full bible inventory.
 */
/**
 * The Bible as the AI may see it at `pos`: cards marked "Hide from AI until
 * chapter N" are dropped entirely (also from relationship, member and ally
 * lists) while the writer is before chapter N.
 */
export function bibleVisibleAt(data: StoryBibleData, pos: ChapterPosition | null): StoryBibleData {
  const keep = <T extends { hiddenUntilDocumentId?: string }>(list: T[] | undefined): T[] =>
    (list ?? []).filter((c) => !hiddenFromAiAt(c, pos));
  const characters = keep(data.characters);
  const ids = new Set(characters.map((c) => c.id));
  const hiddenChar = (id: string) => !ids.has(id) && data.characters.some((c) => c.id === id);
  const factions = keep(data.factions);
  const fids = new Set(factions.map((f) => f.id));
  return {
    ...data,
    characters: characters.map((c) =>
      (c.relationshipLinks ?? []).some((l) => hiddenChar(l.targetId))
        ? { ...c, relationshipLinks: c.relationshipLinks.filter((l) => !hiddenChar(l.targetId)) }
        : c,
    ),
    factions: factions.map((f) => ({
      ...f,
      memberIds: f.memberIds.filter((id) => !hiddenChar(id)),
      allyIds: f.allyIds.filter((id) => fids.has(id)),
      rivalIds: f.rivalIds.filter((id) => fids.has(id)),
    })),
    world: { ...data.world, locations: keep(data.world.locations) },
    items: keep(data.items),
    lore: keep(data.lore),
  };
}

const ITEM_BUDGET = { maxItems: 12, descChars: 70 } as const;

export function formatBibleForPromptWithChiclets(
  fullData: StoryBibleData,
  options: FormatBibleOptions = {},
): FormatBibleResult {
  const enabled = options.enabled ?? true;
  if (!enabled) return { block: "", chiclets: [] };
  const pos = options.chapterPosition !== undefined ? options.chapterPosition : currentChapterPosition();
  const data = bibleVisibleAt(fullData, pos);

  const mode = options.mode ?? "full";
  const slim = mode === "slim";
  const maxWords =
    options.maxWords ?? (slim ? BUDGET.slimMaxWords : BUDGET.defaultMaxWords);

  const exclude = new Set(options.excludeIds ?? []);
  const contextText = options.contextText;
  const parts: string[] = [];
  const chiclets: BibleChiclet[] = [];

  // Always inject style when present (slim uses a short clip so voice survives lookback).
  const styleLine = formatStyleLine(
    data,
    slim ? 100 : BUDGET.styleWords,
  );
  if (!exclude.has("style") && styleLine) {
    parts.push(styleLine);
    chiclets.push({
      id: "style",
      label: "Style sample",
      kind: "style",
    });
  }

  const characters = data.characters
    .filter((c) =>
      shouldIncludeCharacter(c, {
        contextText,
        excludeIds: exclude,
      }),
    )
    .slice(0, BUDGET.maxCharacters);
  if (characters.length > 0) {
    const byId = new Map(data.characters.map((c) => [c.id, c]));
    const list = characters
      .map((c) => {
        const bits = [c.name.trim()];
        if (c.role) bits.push(`(${c.role})`);
        const aliases = (c.aliases ?? [])
          .map((a) => a.trim())
          .filter((a) => a.length >= 2)
          .slice(0, BUDGET.maxAliases);
        if (aliases.length > 0) {
          bits.push(`(aka ${aliases.join("/")})`);
        }
        if (c.species?.trim()) bits.push(`[species: ${c.species.trim()}]`);
        if (
          c.personality?.trim() &&
          !isAiFieldHidden(c.aiHiddenFields, "personality")
        ) {
          bits.push(
            `— ${clipChars(c.personality, BUDGET.personalityChars)}`,
          );
        }
        if (
          c.appearance?.trim() &&
          !isAiFieldHidden(c.aiHiddenFields, "appearance")
        ) {
          bits.push(
            `[looks: ${clipChars(c.appearance, BUDGET.appearanceChars)}]`,
          );
        }
        const now = progressionNote(c.progressions, pos);
        if (now) bits.push(now);
        const relParts = (c.relationshipLinks ?? [])
          .filter(
            (l) =>
              l.note?.trim() &&
              !isAiFieldHidden(c.aiHiddenFields, `rel:${l.targetId}`),
          )
          .slice(0, BUDGET.maxRelsPerChar)
          .map((l) => {
            const target =
              l.targetId === ""
                ? "general"
                : byId.get(l.targetId)?.name.trim() || "unknown";
            return `${target}: ${clipChars(l.note, BUDGET.relNoteChars)}`;
          });
        if (relParts.length > 0) {
          bits.push(`[rels: ${relParts.join("; ")}]`);
        }
        return bits.join(" ");
      })
      .join("; ");
    parts.push(`Current characters in scene: ${list}`);
    for (const c of characters) {
      chiclets.push({
        id: `character:${c.id}`,
        label: c.name.trim(),
        kind: "character",
      });
    }
  }

  const factions = relevantFactions(data, { contextText, excludeIds: exclude });
  if (factions.length > 0) {
    // Cards excluded from this request are not named in member / ally lists.
    const charName = new Map(
      data.characters
        .filter((c) => c.name.trim() && !exclude.has(`character:${c.id}`))
        .map((c) => [c.id, c.name.trim()]),
    );
    const factionName = new Map(
      (data.factions ?? [])
        .filter((f) => f.name.trim() && !exclude.has(`faction:${f.id}`))
        .map((f) => [f.id, f.name.trim()]),
    );
    parts.push(
      `Factions: ${factions
        .map((f) => formatFactionEntry(f, charName, factionName))
        .join(" | ")}`,
    );
    for (const f of factions) {
      chiclets.push({ id: `faction:${f.id}`, label: f.name.trim(), kind: "faction" });
    }
  }

  const worldBits: string[] = [];
  if (!exclude.has("world-rules") && data.world.magicRules.trim()) {
    worldBits.push(
      clipWords(data.world.magicRules, BUDGET.magicRulesWords),
    );
    chiclets.push({
      id: "world-rules",
      label: "World rules",
      kind: "world",
    });
  }
  const namedLocations = data.world.locations.filter((l) => l.name.trim());
  const locations = namedLocations
    .filter((l) =>
      shouldIncludeLocation(l, {
        contextText,
        excludeIds: exclude,
        locationCount: namedLocations.length,
      }),
    )
    .slice(0, BUDGET.maxLocations);
  if (locations.length > 0) {
    worldBits.push(
      `Locations: ${locations
        .map((l) => {
          const aliases = (l.aliases ?? []).map((a) => a.trim()).filter(Boolean);
          const label = aliases.length
            ? `${l.name.trim()} (aka ${aliases.slice(0, 3).join("/")})`
            : l.name.trim();
          const now = progressionNote(l.progressions, pos, 120);
          const base = l.notes.trim() && !isAiFieldHidden(l.aiHiddenFields, "notes")
            ? `${label} (${clipChars(l.notes, BUDGET.locationNotesChars)})`
            : label;
          return now ? `${base} ${now}` : base;
        })
        .join("; ")}`,
    );
    for (const l of locations) {
      chiclets.push({
        id: `location:${l.id}`,
        label: l.name.trim(),
        kind: "location",
      });
    }
  }
  if (data.world.timeline.trim() && !exclude.has("timeline")) {
    worldBits.push(
      `Timeline: ${clipWords(data.world.timeline, BUDGET.timelineWords)}`,
    );
    chiclets.push({
      id: "timeline",
      label: "Timeline",
      kind: "timeline",
    });
  }
  if (worldBits.length > 0) {
    parts.push(`World rules: ${worldBits.join(" | ")}`);
  }

  // Items: mention-gated (named in the text being worked on), with their
  // tracked state at this chapter so a lost/destroyed item is never reused.
  const ctxItems = (contextText ?? "").trim();
  const items = ctxItems
    ? (data.items ?? [])
        .filter((it) => it.name.trim() && !exclude.has(`item:${it.id}`) && isEntityMentioned(ctxItems, it.name, it.aliases))
        .slice(0, ITEM_BUDGET.maxItems)
    : [];
  if (items.length > 0) {
    parts.push(
      `Items: ${items
        .map((it) => {
          let line = it.name.trim();
          if (it.kind.trim()) line += ` [${clipChars(it.kind, 30)}]`;
          if (it.description.trim()) line += ` — ${entryText(it.description, ITEM_BUDGET.descChars)}`;
          const now = itemStateNote(itemStateAt(it.states, pos));
          return now ? `${line} ${now}` : line;
        })
        .join("; ")}`,
    );
    for (const it of items) chiclets.push({ id: `item:${it.id}`, label: it.name.trim(), kind: "item" });
  }

  if (!exclude.has("genre") && data.overview.genre.trim()) {
    const genre = [data.overview.genre.trim(), data.overview.subgenre.trim()]
      .filter(Boolean)
      .join(" / ");
    parts.push(`Genre: ${genre}`);
    chiclets.push({
      id: "genre",
      label: `Genre: ${data.overview.genre.trim()}`,
      kind: "genre",
    });
  }

  if (
    !slim &&
    data.overview.braindump.trim() &&
    !exclude.has("premise")
  ) {
    parts.push(
      `Premise: ${clipWords(data.overview.braindump, BUDGET.braindumpWords)}`,
    );
    chiclets.push({
      id: "premise",
      label: "Premise",
      kind: "premise",
    });
  }

  const keyLines = data.keyDetails
    .split(/\n|;/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (keyLines.length > 0) {
    const keptKeys: string[] = [];
    keyLines.forEach((line, index) => {
      const id = `key-details:${index}`;
      if (exclude.has(id)) return;
      keptKeys.push(clipChars(line, BUDGET.keyDetailLineChars));
      chiclets.push({
        id,
        label: line.length > 40 ? `${line.slice(0, 37)}…` : line,
        kind: "keyDetail",
      });
    });
    if (keptKeys.length > 0) {
      parts.push(
        `Key detail: ${clipWords(
          keptKeys.join("; "),
          BUDGET.keyDetailsTotalWords,
        )}`,
      );
    }
  } else if (data.keyDetails.trim() && !exclude.has("key-details")) {
    parts.push(
      `Key detail: ${clipWords(
        data.keyDetails,
        BUDGET.keyDetailsTotalWords,
      )}`,
    );
    chiclets.push({
      id: "key-details",
      label: "Key details",
      kind: "keyDetail",
    });
  }

  if (!slim && data.plot.synopsis.trim()) {
    parts.push(
      `Synopsis: ${clipWords(data.plot.synopsis, BUDGET.synopsisWords)}`,
    );
  }

  // Slim = cast/world/key facts only. Beats + outline bulk live in long lookback
  // / dedicated story tools — drop them here to save tokens (token wave 2A).
  if (!slim) {
    const beats = (data.plot.beats ?? [])
      .filter((b) => b.title.trim())
      .slice(0, BUDGET.maxBeats);
    if (beats.length > 0) {
      parts.push(
        `Plot beats: ${beats
          .map((b) =>
            b.summary?.trim()
              ? `${b.title.trim()} (${clipChars(b.summary, BUDGET.beatSummaryChars)})`
              : b.title.trim(),
          )
          .join("; ")}`,
      );
    }

    const outline = (data.plot.outlineChapters ?? [])
      .filter((c) => c.title.trim())
      .slice(0, BUDGET.maxOutline);
    if (outline.length > 0) {
      parts.push(
        `Outline chapters: ${outline
          .map((c) => {
            const meta = [c.pov, c.tense].filter(Boolean).join(", ");
            const sum = c.summary?.trim()
              ? clipChars(c.summary, BUDGET.outlineSummaryChars)
              : "";
            return `${c.title.trim()}${meta ? ` [${meta}]` : ""}${sum ? `: ${sum}` : ""}`;
          })
          .join(" | ")}`,
      );
    }
  }

  if (parts.length === 0) return { block: "", chiclets: [] };
  const body = parts.join("\n");
  const capped = enforceWordBudget(body, maxWords);
  return {
    block: `Context from Story Bible:\n${CANON_LINE}\n${capped}`,
    chiclets,
  };
}

/**
 * Format Story Bible into prompt context.
 * Field-level and global word budgets keep generation tokens bounded.
 * Cast is mention-gated (Q5); Supporting without alwaysInclude needs a hit.
 */
export function formatBibleForPrompt(
  data: StoryBibleData,
  options: FormatBibleOptions = {},
): string {
  return formatBibleForPromptWithChiclets(data, options).block;
}
