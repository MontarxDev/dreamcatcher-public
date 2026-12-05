import type { BibleTabId } from "@/stores/bibleStore";
import type { TrashItemKind } from "@/domain/delete/trashTypes";

/** Where a restored row goes back to, in the writer's language. */
export function restoreDestination(kind: TrashItemKind): string {
  switch (kind) {
    case "document":
      return "Chapters";
    case "project":
      return "Projects";
    case "character":
      return "Characters";
    case "location":
      return "World";
    case "faction":
      return "Factions";
    case "item":
    case "lore":
      return "World";
    case "beat":
    case "scene":
      return "Plot";
    case "image":
      return "Images";
    case "canvas_card":
      return "Canvas";
    case "draft_beat":
      return "Draft";
    default:
      return "its place";
  }
}

export function restoreToastMessage(title: string, kind: TrashItemKind): string {
  return `Restored “${title}” to ${restoreDestination(kind)}`;
}

/** Story Bible tab to open for Reveal, when the row lives in the Bible. */
export function revealBibleTab(kind: TrashItemKind): BibleTabId | null {
  switch (kind) {
    case "character":
      return "characters";
    case "location":
      return "world";
    case "faction":
      return "factions";
    case "item":
    case "lore":
      return "world";
    case "beat":
    case "scene":
      return "plot";
    case "image":
      return "images";
    default:
      return null;
  }
}

/** Empty-bin confirm. The only permanent-delete action, and it names the count. */
export function emptyBinConfirm(count: number): { title: string; description: string } {
  const noun = `${count} item${count === 1 ? "" : "s"}`;
  return {
    title: `Permanently remove ${noun}?`,
    description:
      count === 1
        ? "This item leaves the Recycling Bin and cannot be restored."
        : `These ${count} items leave the Recycling Bin and cannot be restored.`,
  };
}
