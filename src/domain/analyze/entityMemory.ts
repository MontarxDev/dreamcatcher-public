import { normalizeName } from "@/domain/analyze/normalizeName";
import type {
  ChunkExtract,
  ExtractBeat,
  ExtractCharacter,
  ExtractFaction,
  ExtractJourneyStop,
  ExtractLocation,
  ExtractScene,
  ExtractTravel,
  SynthesisExtract,
} from "@/domain/analyze/types";
import type { StoryBibleData } from "@/domain/bible/types";
import { fillOrAppend } from "@/domain/analyze/normalizeName";
import { MEMBER_NOTE_RE } from "@/domain/analyze/parseExtractJson";

export type MemoryCharacter = {
  name: string;
  aliases: string[];
  role: string;
  species: string;
  humanoidForm: boolean | null;
  personality: string;
  appearance: string;
  relationships: Array<{ targetName: string; note: string }>;
};

export type MemoryLocation = {
  name: string;
  notes: string;
};

/** A group (Faction card); same shape as the extract. */
export type MemoryFaction = ExtractFaction;

export type EntityMemory = {
  characters: MemoryCharacter[];
  locations: MemoryLocation[];
  factions: MemoryFaction[];
  beats: ExtractBeat[];
  scenes: ExtractScene[];
  themes: string[];
  travels: ExtractTravel[];
  journeyStops: ExtractJourneyStop[];
  imagePrompts: Array<{ title: string; prompt: string }>;
  styleNotes: string[];
  digest: string;
  overviewHints: {
    genre: string;
    subgenre: string;
    synopsisBeat: string;
    braindumpBeat: string;
    keyDetails: string[];
  };
  worldHints: {
    magicRulesHint: string;
    timelineHint: string;
  };
  synthesis: SynthesisExtract | null;
  packagingThemes: string[];
  packagingNotes: Array<{ title: string; body: string }>;
  packagingJourneys: Array<{
    title: string;
    stops: ExtractJourneyStop[];
  }>;
};

export function emptyEntityMemory(): EntityMemory {
  return {
    characters: [],
    locations: [],
    factions: [],
    beats: [],
    scenes: [],
    themes: [],
    travels: [],
    journeyStops: [],
    imagePrompts: [],
    styleNotes: [],
    digest: "",
    overviewHints: {
      genre: "",
      subgenre: "",
      synopsisBeat: "",
      braindumpBeat: "",
      keyDetails: [],
    },
    worldHints: {
      magicRulesHint: "",
      timelineHint: "",
    },
    synthesis: null,
    packagingThemes: [],
    packagingNotes: [],
    packagingJourneys: [],
  };
}

function findChar(
  list: MemoryCharacter[],
  name: string,
): MemoryCharacter | undefined {
  const n = normalizeName(name);
  return list.find(
    (c) =>
      normalizeName(c.name) === n ||
      c.aliases.some((a) => normalizeName(a) === n),
  );
}

function mergeChar(into: MemoryCharacter, from: ExtractCharacter): void {
  for (const a of from.aliases) {
    if (a.trim() && !into.aliases.some((x) => normalizeName(x) === normalizeName(a))) {
      into.aliases.push(a.trim());
    }
  }
  if (!into.role.trim() && from.role.trim()) into.role = from.role.trim();
  if (!into.species.trim() && from.species.trim()) into.species = from.species.trim();
  if (into.humanoidForm === null && from.humanoidForm !== null) {
    into.humanoidForm = from.humanoidForm;
  }
  into.personality = fillOrAppend(into.personality, from.personality);
  into.appearance = fillOrAppend(into.appearance, from.appearance);
  for (const r of from.relationships) {
    if (!r.targetName.trim()) continue;
    const existing = into.relationships.find(
      (x) => normalizeName(x.targetName) === normalizeName(r.targetName),
    );
    if (existing) {
      existing.note = fillOrAppend(existing.note, r.note);
    } else {
      into.relationships.push({
        targetName: r.targetName.trim(),
        note: r.note.trim(),
      });
    }
  }
}

function upsertLocation(list: MemoryLocation[], loc: ExtractLocation): void {
  const existing = list.find(
    (l) => normalizeName(l.name) === normalizeName(loc.name),
  );
  if (existing) {
    existing.notes = fillOrAppend(existing.notes, loc.notes);
  } else if (loc.name.trim()) {
    list.push({ name: loc.name.trim(), notes: loc.notes.trim() });
  }
}

function pushUnique(list: string[], items: string[]): void {
  for (const it of items) {
    const t = it.trim();
    if (t && !list.some((x) => normalizeName(x) === normalizeName(t))) list.push(t);
  }
}

function upsertFaction(list: MemoryFaction[], f: ExtractFaction): void {
  if (!f.name.trim()) return;
  const keys = [f.name, ...f.aliases].map(normalizeName).filter(Boolean);
  const existing = list.find((x) =>
    [x.name, ...x.aliases].some((n) => keys.includes(normalizeName(n))),
  );
  if (!existing) {
    list.push({
      name: f.name.trim(),
      aliases: [],
      type: f.type.trim(),
      notes: f.notes.trim(),
      members: [],
    });
    const added = list[list.length - 1]!;
    pushUnique(added.aliases, f.aliases);
    pushUnique(added.members, f.members);
    return;
  }
  if (normalizeName(existing.name) !== normalizeName(f.name)) pushUnique(existing.aliases, [f.name]);
  pushUnique(existing.aliases, f.aliases.filter((a) => normalizeName(a) !== normalizeName(existing.name)));
  if (!existing.type.trim() && f.type.trim()) existing.type = f.type.trim();
  existing.notes = fillOrAppend(existing.notes, f.notes);
  pushUnique(existing.members, f.members);
}

function upsertByTitle<T extends { title: string }>(
  list: T[],
  item: T,
  merge: (into: T, from: T) => void,
): void {
  if (!item.title.trim()) return;
  const existing = list.find(
    (x) => normalizeName(x.title) === normalizeName(item.title),
  );
  if (existing) merge(existing, item);
  else list.push(item);
}

/** Seed memory from existing Bible so Analyze updates rather than duplicating. */
export function seedMemoryFromBible(bible: StoryBibleData): EntityMemory {
  const mem = emptyEntityMemory();
  for (const c of bible.characters) {
    mem.characters.push({
      name: c.name,
      aliases: [...(c.aliases ?? [])],
      role: c.role,
      species: c.species,
      humanoidForm: c.humanoidForm,
      personality: c.personality,
      appearance: c.appearance,
      relationships: c.relationshipLinks
        .filter((l) => l.targetId)
        .map((l) => {
          const target = bible.characters.find((x) => x.id === l.targetId);
          return {
            targetName: target?.name ?? "",
            note: l.note,
          };
        })
        .filter((r) => r.targetName),
    });
  }
  for (const loc of bible.world.locations) {
    mem.locations.push({ name: loc.name, notes: loc.notes });
  }
  for (const f of bible.factions ?? []) {
    mem.factions.push({
      name: f.name,
      aliases: [...(f.aliases ?? [])],
      type: f.type,
      notes: f.description,
      members: f.memberIds
        .map((id) => bible.characters.find((c) => c.id === id)?.name ?? "")
        .filter(Boolean),
    });
  }
  for (const b of bible.plot.beats) {
    mem.beats.push({ title: b.title, summary: b.summary ?? "" });
  }
  for (const s of bible.plot.scenes) {
    mem.scenes.push({ ...s, title: s.title });
  }
  mem.overviewHints.genre = bible.overview.genre;
  mem.overviewHints.subgenre = bible.overview.subgenre;
  mem.overviewHints.synopsisBeat = bible.plot.synopsis;
  mem.overviewHints.braindumpBeat = bible.overview.braindump;
  mem.worldHints.magicRulesHint = bible.world.magicRules;
  mem.worldHints.timelineHint = bible.world.timeline;
  if (bible.keyDetails.trim()) {
    mem.overviewHints.keyDetails = bible.keyDetails
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
  }
  return mem;
}

/** Fold a Pass A extract into memory. */
export function mergeChunkIntoMemory(
  memory: EntityMemory,
  extract: ChunkExtract,
): EntityMemory {
  const mem: EntityMemory = {
    ...memory,
    characters: memory.characters.map((c) => ({
      ...c,
      aliases: [...c.aliases],
      relationships: c.relationships.map((r) => ({ ...r })),
    })),
    locations: memory.locations.map((l) => ({ ...l })),
    factions: (memory.factions ?? []).map((f) => ({
      ...f,
      aliases: [...f.aliases],
      members: [...f.members],
    })),
    beats: memory.beats.map((b) => ({ ...b })),
    scenes: memory.scenes.map((s) => ({ ...s })),
    themes: [...memory.themes],
    travels: [...memory.travels],
    journeyStops: [...memory.journeyStops],
    imagePrompts: [...memory.imagePrompts],
    styleNotes: [...memory.styleNotes],
    overviewHints: {
      ...memory.overviewHints,
      keyDetails: [...memory.overviewHints.keyDetails],
    },
    worldHints: { ...memory.worldHints },
  };

  for (const f of extract.factions ?? []) upsertFaction(mem.factions, f);
  const bare = (n: string) => normalizeName(n.trim().replace(/^the\s+/i, ""));
  for (const raw of extract.characters) {
    if (!raw.name.trim()) continue;
    // Membership in a known faction (e.g. seeded from the Bible) is not a
    // character relationship.
    const relationships = raw.relationships.filter((r) => {
      if (!MEMBER_NOTE_RE.test(r.note)) return true;
      const f = mem.factions.find((x) =>
        [x.name, ...x.aliases].some((n) => bare(n) === bare(r.targetName)),
      );
      if (!f) return true;
      pushUnique(f.members, [raw.name]);
      return false;
    });
    const ch = relationships.length === raw.relationships.length ? raw : { ...raw, relationships };
    const existing = findChar(mem.characters, ch.name);
    if (existing) mergeChar(existing, ch);
    else {
      mem.characters.push({
        name: ch.name.trim(),
        aliases: [...ch.aliases],
        role: ch.role,
        species: ch.species,
        humanoidForm: ch.humanoidForm,
        personality: ch.personality,
        appearance: ch.appearance,
        relationships: ch.relationships.map((r) => ({ ...r })),
      });
    }
  }

  for (const loc of extract.locations) upsertLocation(mem.locations, loc);

  for (const b of extract.beats) {
    upsertByTitle(mem.beats, b, (into, from) => {
      into.summary = fillOrAppend(into.summary, from.summary);
    });
  }

  for (const s of extract.scenes) {
    upsertByTitle(mem.scenes, s, (into, from) => {
      if (!into.pov.trim()) into.pov = from.pov;
      if (!into.tense.trim()) into.tense = from.tense;
      if (!into.location.trim()) into.location = from.location;
      if (!into.beat.trim()) into.beat = from.beat;
    });
  }

  for (const t of extract.themes) {
    if (t.trim() && !mem.themes.some((x) => normalizeName(x) === normalizeName(t))) {
      mem.themes.push(t.trim());
    }
  }

  for (const tr of extract.geography.travels) {
    if (!tr.fromName.trim() || !tr.toName.trim()) continue;
    const dup = mem.travels.some(
      (x) =>
        normalizeName(x.fromName) === normalizeName(tr.fromName) &&
        normalizeName(x.toName) === normalizeName(tr.toName) &&
        x.kind === tr.kind,
    );
    if (!dup) mem.travels.push({ ...tr });
  }

  for (const js of extract.geography.journeyStops) {
    if (!js.locationName.trim()) continue;
    mem.journeyStops.push({ ...js });
  }

  for (const img of extract.imagePrompts) {
    if (!img.title.trim() && !img.prompt.trim()) continue;
    mem.imagePrompts.push({ ...img });
  }

  for (const n of extract.styleNotes) {
    if (n.trim()) mem.styleNotes.push(n.trim());
  }

  const oh = extract.overviewHints;
  if (!mem.overviewHints.genre.trim()) mem.overviewHints.genre = oh.genre;
  if (!mem.overviewHints.subgenre.trim()) mem.overviewHints.subgenre = oh.subgenre;
  mem.overviewHints.synopsisBeat = fillOrAppend(
    mem.overviewHints.synopsisBeat,
    oh.synopsisBeat,
  );
  mem.overviewHints.braindumpBeat = fillOrAppend(
    mem.overviewHints.braindumpBeat,
    oh.braindumpBeat,
  );
  for (const kd of oh.keyDetails) {
    if (
      kd.trim() &&
      !mem.overviewHints.keyDetails.some(
        (x) => normalizeName(x) === normalizeName(kd),
      )
    ) {
      mem.overviewHints.keyDetails.push(kd.trim());
    }
  }

  mem.worldHints.magicRulesHint = fillOrAppend(
    mem.worldHints.magicRulesHint,
    extract.worldHints.magicRulesHint,
  );
  mem.worldHints.timelineHint = fillOrAppend(
    mem.worldHints.timelineHint,
    extract.worldHints.timelineHint,
  );

  if (extract.chunkSummary.trim()) {
    mem.digest = fillOrAppend(mem.digest, extract.chunkSummary.trim());
    // Keep digest bounded (~400 words ≈ ~2400 chars)
    const words = mem.digest.split(/\s+/);
    if (words.length > 400) {
      mem.digest = words.slice(-400).join(" ");
    }
  }

  return mem;
}

export function applySynthesisToMemory(
  memory: EntityMemory,
  synth: SynthesisExtract,
): EntityMemory {
  return { ...memory, synthesis: synth };
}

export function applyPackagingToMemory(
  memory: EntityMemory,
  packaging: {
    themes: string[];
    canvasNotes: Array<{ title: string; body: string }>;
    journeys: Array<{ title: string; stops: ExtractJourneyStop[] }>;
  },
): EntityMemory {
  return {
    ...memory,
    packagingThemes: packaging.themes,
    packagingNotes: packaging.canvasNotes,
    packagingJourneys: packaging.journeys,
  };
}

/** Compact known-entities brief for prompts (word-budgeted). */
export function formatEntityBrief(
  memory: EntityMemory,
  budgetWords = 1000,
): string {
  const lines: string[] = [];
  lines.push("Known entities:");
  for (const c of memory.characters.slice(0, 80)) {
    const bits = [c.name];
    if (c.role) bits.push(`(${c.role})`);
    if (c.species) bits.push(`[${c.species}]`);
    if (c.aliases.length) {
      bits.push(`aka ${c.aliases.slice(0, 4).join("/")}`);
    }
    if (c.personality) bits.push(`— ${c.personality.slice(0, 80)}`);
    lines.push(`- Char: ${bits.join(" ")}`);
    // Budget top relationship edges so sequential Pass A can deepen the graph.
    const rels = c.relationships.slice(0, 4);
    if (rels.length) {
      const relText = rels
        .map((r) =>
          r.note.trim()
            ? `${r.targetName} (${r.note.slice(0, 40)})`
            : r.targetName,
        )
        .join("; ");
      lines.push(`  rels: ${relText}`);
    }
  }
  for (const l of memory.locations.slice(0, 60)) {
    lines.push(
      `- Loc: ${l.name}${l.notes ? ` — ${l.notes.slice(0, 60)}` : ""}`,
    );
  }
  for (const f of (memory.factions ?? []).slice(0, 30)) {
    const bits = [f.name];
    if (f.type) bits.push(`(${f.type})`);
    if (f.aliases.length) bits.push(`aka ${f.aliases.slice(0, 3).join("/")}`);
    if (f.notes) bits.push(`— ${f.notes.slice(0, 60)}`);
    lines.push(`- Faction: ${bits.join(" ")}`);
  }
  // Light travel edges help later chunks keep geography connected.
  for (const t of memory.travels.slice(0, 20)) {
    if (!t.fromName.trim() || !t.toName.trim()) continue;
    lines.push(
      `- Travel: ${t.fromName} → ${t.toName}${t.kind ? ` (${t.kind})` : ""}`,
    );
  }
  if (memory.beats.length) {
    lines.push(
      `- Beats: ${memory.beats
        .slice(0, 30)
        .map((b) =>
          b.summary?.trim()
            ? `${b.title}: ${b.summary.slice(0, 40)}`
            : b.title,
        )
        .join("; ")}`,
    );
  }
  let text = lines.join("\n");
  const words = text.split(/\s+/);
  if (words.length > budgetWords) {
    text = words.slice(0, budgetWords).join(" ") + "…";
  }
  return text;
}

export function formatDigestBrief(memory: EntityMemory, budgetWords = 400): string {
  if (!memory.digest.trim()) return "";
  const words = memory.digest.trim().split(/\s+/);
  if (words.length <= budgetWords) return `Prior digest:\n${memory.digest.trim()}`;
  return `Prior digest:\n${words.slice(-budgetWords).join(" ")}`;
}
