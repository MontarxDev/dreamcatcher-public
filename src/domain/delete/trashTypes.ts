import type { CanvasCard } from "@/stores/canvasStore";
import type { DraftScene } from "@/stores/draftStore";
import type { ProjectImage } from "@/domain/images/types";
import type { DocumentNode, Project } from "@/domain/projects/types";

export type {
  BibleTrashItem,
  BibleTrashKind,
} from "@/domain/bible/types";

export type TrashItemKind =
  | "project"
  | "document"
  | "character"
  | "location"
  | "faction"
  | "item"
  | "lore"
  | "beat"
  | "scene"
  | "image"
  | "canvas_card"
  | "draft_beat";

/** Row kinds stored in a project's Story Bible trash (restore / purge there). */
export const BIBLE_TRASH_KINDS: ReadonlySet<TrashItemKind> = new Set<TrashItemKind>([
  "character",
  "location",
  "faction",
  "item",
  "lore",
  "beat",
  "scene",
]);

export function isBibleTrashKind(kind: TrashItemKind): boolean {
  return BIBLE_TRASH_KINDS.has(kind);
}

/** Unified row for the Recycling Bin UI. */
export type RecycleBinRow = {
  id: string;
  kind: TrashItemKind;
  title: string;
  deletedAt: string;
  projectId?: string;
  projectName?: string;
  /** Opaque restore/purge handle (bible trash id, image id, etc.). */
  refId: string;
};

export type LocalTrashItem = {
  id: string;
  kind: "canvas_card" | "draft_beat";
  projectId: string;
  title: string;
  deletedAt: string;
  payload: CanvasCard | DraftScene;
};

export type SoftDeletedProject = Project & { deletedAt: string };
export type SoftDeletedDocument = DocumentNode & { deletedAt: string };
export type SoftDeletedImage = ProjectImage & { deletedAt: string };
