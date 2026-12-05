import type { StoryBibleData } from "@/domain/bible/types";
import type { HistoryCard } from "@/domain/history/types";
import type { DocumentNode, Project } from "@/domain/projects/types";
import type { ProjectWorldMap } from "@/domain/worldmap/types";
import type { CanvasCard } from "@/stores/canvasStore";
import type { DraftScene } from "@/stores/draftStore";
import type { ProseModeId } from "@/stores/writeSettings";

export const PROJECT_ZIP_FORMAT = "dreamcatcher.project";
/** v2 adds optional draft / world map / series membership (additive). */
export const PROJECT_ZIP_VERSION = 2;

/** Draft scenes snapshot for portable archive (from draftStore). */
export type ProjectZipDraft = {
  scenes: DraftScene[];
  extraInstructions?: string;
  proseMode?: ProseModeId;
};

/**
 * Lightweight series membership stub — not full Codex (can be huge).
 * Import re-attaches by name when present.
 */
export type ProjectZipSeriesMembership = {
  seriesId: string;
  seriesName: string;
  /** Reading order index among members at export time (0-based). */
  order: number;
};

/**
 * Story Tools are a code-only, developer-shipped catalog — archives never
 * carry prompt templates. Only favorites/pinnedIds (filtered to known
 * builtin ids) travel with a project; import never merges custom templates.
 */
export type ProjectZipStoryTools = {
  favorites: string[];
  pinnedIds: string[];
};

/** Portable project archive — never includes API keys or secrets. */
export type ProjectZipPayload = {
  format: typeof PROJECT_ZIP_FORMAT;
  version: typeof PROJECT_ZIP_VERSION | 1;
  exportedAt: string;
  project: Pick<Project, "id" | "name" | "createdAt" | "updatedAt">;
  documents: Array<
    Pick<
      DocumentNode,
      | "id"
      | "projectId"
      | "parentId"
      | "title"
      | "kind"
      | "body"
      | "sortOrder"
      | "createdAt"
      | "updatedAt"
      | "excludeFromAi"
    >
  >;
  storyBible: {
    enabled: boolean;
    data: StoryBibleData;
  };
  history: HistoryCard[];
  canvas: CanvasCard[];
  storyTools: ProjectZipStoryTools;
  /** Optional: First Draft scenes (P2-24). */
  draft?: ProjectZipDraft | null;
  /** Optional: World Map layout JSON (P2-24). */
  worldMap?: ProjectWorldMap | null;
  /** Optional: series membership stub only (P2-24). */
  seriesMembership?: ProjectZipSeriesMembership | null;
};

export type ProjectZipBuildInput = {
  project: Pick<Project, "id" | "name" | "createdAt" | "updatedAt"> &
    Partial<Pick<Project, "wordCount">>;
  documents: DocumentNode[];
  storyBible: { enabled: boolean; data: StoryBibleData };
  history: HistoryCard[];
  canvas: CanvasCard[];
  storyTools: ProjectZipStoryTools;
  draft?: ProjectZipDraft | null;
  worldMap?: ProjectWorldMap | null;
  seriesMembership?: ProjectZipSeriesMembership | null;
};
