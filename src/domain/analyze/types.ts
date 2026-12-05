import type { CanvasCardKind } from "@/stores/canvasStore";
import type { WorldMapEdgeKind } from "@/domain/worldmap/types";

export type { WorldMapEdgeKind };

export type AnalyzeScope =
  | "selection"
  | "document"
  | "documents"
  | "project";

export type AnalyzeDepth = "quick" | "deep";

export type AnalyzeSurfaces = {
  bible: boolean;
  style: boolean;
  canvas: boolean;
  draft: boolean;
  worldMap: boolean;
};

/**
 * What the Analyze panel ticks by default: the Story Bible (and its Overview writing
 * style). Canvas, Draft and World Map are opt-in, so a first run on one chapter does not
 * produce dozens of unrelated changes to review.
 */
export const DEFAULT_ANALYZE_SURFACES_QUICK: AnalyzeSurfaces = {
  bible: true,
  style: true,
  canvas: false,
  draft: false,
  worldMap: false,
};

export const DEFAULT_ANALYZE_SURFACES_DEEP: AnalyzeSurfaces = {
  ...DEFAULT_ANALYZE_SURFACES_QUICK,
};

/** Every surface on (tests, explicit "everything" runs). */
export const ALL_ANALYZE_SURFACES: AnalyzeSurfaces = {
  bible: true,
  style: true,
  canvas: true,
  draft: true,
  worldMap: true,
};

export const QUICK_CHUNK_WORDS = 1800;
export const DEEP_CHUNK_WORDS = 1000;
export const QUICK_OVERLAP_WORDS = 120;

/** Preflight / toast when Analyze will run many sequential local chunks. */
export const LARGE_ANALYZE_CHUNK_THRESHOLD = 15;
export const LARGE_ANALYZE_WORD_THRESHOLD = 25_000;

export function isLargeAnalyzeJob(chunks: number, totalWords: number): boolean {
  return (
    chunks > LARGE_ANALYZE_CHUNK_THRESHOLD ||
    totalWords > LARGE_ANALYZE_WORD_THRESHOLD
  );
}

export function largeAnalyzeWarningMessage(chunks: number): string {
  return `Large project: ${chunks} chunks — this may take a long time on local models.`;
}
export const DEEP_OVERLAP_WORDS = 80;
export const HIERARCHICAL_WORD_THRESHOLD = 40_000;
export const HIERARCHICAL_CHAPTER_THRESHOLD = 25;
export const FUZZY_NAME_THRESHOLD = 0.92;

export type SourceChapter = {
  documentId: string;
  title: string;
  text: string;
};

export type SourceCorpus = {
  chapters: SourceChapter[];
  totalWords: number;
};

export type TextChunk = {
  documentId: string;
  title: string;
  index: number;
  totalInDoc: number;
  text: string;
  wordCount: number;
};

export type ExtractRelationship = {
  targetName: string;
  note: string;
};

export type ExtractCharacter = {
  name: string;
  aliases: string[];
  role: string;
  species: string;
  humanoidForm: boolean | null;
  personality: string;
  appearance: string;
  relationships: ExtractRelationship[];
};

export type ExtractLocation = {
  name: string;
  notes: string;
};

/** A group (guild, company, order, house…) — becomes a Faction card. */
export type ExtractFaction = {
  name: string;
  aliases: string[];
  /** Free text ("guild", "company", …); "" when unknown. */
  type: string;
  notes: string;
  /** Character names named as members. */
  members: string[];
};

export type ExtractBeat = {
  title: string;
  summary: string;
};

export type ExtractScene = {
  title: string;
  pov: string;
  tense: string;
  location: string;
  beat: string;
};

export type ExtractTravel = {
  fromName: string;
  toName: string;
  kind: WorldMapEdgeKind;
  label: string;
};

export type ExtractJourneyStop = {
  locationName: string;
  note: string;
};

export type ExtractImagePrompt = {
  title: string;
  prompt: string;
};

export type ChunkExtract = {
  characters: ExtractCharacter[];
  locations: ExtractLocation[];
  /** Groups. Optional in AI output (older extracts have none). */
  factions: ExtractFaction[];
  beats: ExtractBeat[];
  scenes: ExtractScene[];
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
  geography: {
    travels: ExtractTravel[];
    journeyStops: ExtractJourneyStop[];
  };
  themes: string[];
  imagePrompts: ExtractImagePrompt[];
  styleNotes: string[];
  chunkSummary: string;
};

export type SynthesisExtract = {
  styleSample: string;
  genre: string;
  subgenre: string;
  synopsis: string;
  braindump: string;
  keyDetails: string[];
  magicRules: string;
  timeline: string;
  draftExtraInstructions: string;
  suggestedTones: string[];
};

export type PackagingExtract = {
  themes: string[];
  canvasNotes: Array<{ title: string; body: string }>;
  journeys: Array<{
    title: string;
    stops: ExtractJourneyStop[];
  }>;
};

export type ProposalRowKind =
  | "character"
  | "location"
  | "faction"
  | "beat"
  | "scene"
  | "overviewField"
  | "worldField"
  | "keyDetail"
  | "canvasCard"
  | "draftScene"
  | "draftExtra"
  | "mapEdge"
  | "mapJourney"
  | "toneSuggestion";

/** "merge" = name overlaps existing / same-batch cards; see `MergeFields`. */
export type ProposalAction = "create" | "update" | "append" | "merge";

export type ProposalRow = {
  proposalId: string;
  kind: ProposalRowKind;
  title: string;
  summary: string;
  action: ProposalAction;
  selected: boolean;
  payload: unknown;
};

export type ProjectAnalyzeProposal = {
  rows: ProposalRow[];
  depth: AnalyzeDepth;
  surfaces: AnalyzeSurfaces;
};

export type CanvasCardPayload = {
  kind: CanvasCardKind;
  title: string;
  body: string;
};

export type DraftScenePayload = {
  title: string;
  pov: string;
  tense: string;
  location: string;
  beat: string;
};

export type MapEdgePayload = {
  fromName: string;
  toName: string;
  kind: WorldMapEdgeKind;
  label: string;
};

export type MapJourneyPayload = {
  title: string;
  stops: ExtractJourneyStop[];
};

/** A card a proposal may merge into: existing (`id`) or same-batch pending (`id: ""`). */
export type MergeTarget = { id: string; name: string };

/**
 * Name-overlap metadata (shared bibleSync name index): the proposal's name is
 * a fragment / overlap of `mergeCandidates` ("Mara" vs "Mara Voss").
 * `mergeInto` = chosen / suggested target (adds the proposal name as an
 * alias); `null` with candidates = keep as a new card. Rows with candidates
 * start unticked and bulk paths (select all, import auto-apply) skip them
 * until `mergeChosen`. `codexNote` = name is in the series Codex (row
 * starts unselected).
 */
export type MergeFields = {
  mergeCandidates?: MergeTarget[];
  mergeInto?: MergeTarget | null;
  /** The user picked `mergeInto` (or "keep as new") in the review UI. */
  mergeChosen?: boolean;
  codexNote?: string;
};

export type CharacterPayload = ExtractCharacter & MergeFields;
export type LocationPayload = ExtractLocation & MergeFields;
/**
 * `characterCardNote`: the name is an existing Character card (filed before
 * group routing). Analyze never changes that card — the row starts unticked
 * and points at the Story Bible "Move to Factions" review item.
 */
export type FactionPayload = ExtractFaction & MergeFields & { characterCardNote?: string };
export type BeatPayload = ExtractBeat;
export type ScenePayload = ExtractScene;
export type OverviewFieldPayload = { field: string; value: string };
export type WorldFieldPayload = { field: string; value: string };
export type KeyDetailPayload = { line: string };
export type DraftExtraPayload = { text: string };
export type TonePayload = { tone: string };

export function emptyChunkExtract(): ChunkExtract {
  return {
    characters: [],
    locations: [],
    factions: [],
    beats: [],
    scenes: [],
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
    geography: {
      travels: [],
      journeyStops: [],
    },
    themes: [],
    imagePrompts: [],
    styleNotes: [],
    chunkSummary: "",
  };
}

export function emptySynthesisExtract(): SynthesisExtract {
  return {
    styleSample: "",
    genre: "",
    subgenre: "",
    synopsis: "",
    braindump: "",
    keyDetails: [],
    magicRules: "",
    timeline: "",
    draftExtraInstructions: "",
    suggestedTones: [],
  };
}

export function emptyPackagingExtract(): PackagingExtract {
  return {
    themes: [],
    canvasNotes: [],
    journeys: [],
  };
}
