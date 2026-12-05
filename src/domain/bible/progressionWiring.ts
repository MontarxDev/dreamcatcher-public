import { setChapterPositionResolver } from "@/domain/bible/progressions";
import { useProjectStore } from "@/stores/projectStore";

/** Manuscript order (non-deleted documents by sortOrder). */
export function manuscriptOrder(): { id: string; title: string }[] {
  return useProjectStore
    .getState()
    .documents.filter((d) => d.kind === "document" && !d.deletedAt)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((d) => ({ id: d.id, title: d.title }));
}

/** Prompts use the open chapter as "now" for chapter-scoped Bible changes. */
export function installProgressionResolver(): void {
  setChapterPositionResolver(() => {
    const order = manuscriptOrder();
    const active = useProjectStore.getState().activeDocumentId;
    const current = order.findIndex((d) => d.id === active);
    if (current < 0) return null;
    const idx = new Map(order.map((d, i) => [d.id, i]));
    return { current, indexOf: (id) => idx.get(id) ?? -1 };
  });
}
