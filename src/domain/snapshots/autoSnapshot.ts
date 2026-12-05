/**
 * Automatic chapter snapshot just before an AI change lands (Rewrite/Expand
 * Replace, cleanup). Reads the open chapter synchronously so the snapshot is
 * the text right before the change, then saves in the background and offers
 * "Compare" in a toast.
 */
import * as editorRegistry from "@/lib/editorRegistry";
import { useProjectStore } from "@/stores/projectStore";
import { toast } from "@/stores/toastStore";
import { useVersionsStore } from "@/stores/versionsStore";
import { saveSnapshot, type ChapterSnapshot, type SnapshotReason } from "./chapterSnapshots";

function liveBody(documentId: string): string | null {
  try {
    const ed = editorRegistry.getEditorForDocument?.(documentId);
    if (ed) return ed.getHTML();
  } catch {
    /* no editor (tests / closing) */
  }
  const s = useProjectStore.getState();
  const doc = s.documents.find((d) => d.id === documentId);
  if (!doc) return null;
  return s.unsavedBodies?.[documentId] ?? doc.body;
}

export function snapshotBeforeAi(
  reason: SnapshotReason,
  label: string,
  documentId = useProjectStore.getState().activeDocumentId,
  opts: { toast?: boolean } = {},
): Promise<ChapterSnapshot | null> {
  if (!documentId) return Promise.resolve(null);
  const body = liveBody(documentId);
  const s = useProjectStore.getState();
  const doc = s.documents.find((d) => d.id === documentId);
  if (body == null || !doc) return Promise.resolve(null);
  return saveSnapshot({
    projectId: doc.projectId ?? s.activeProjectId ?? "",
    documentId,
    title: doc.title,
    body,
    reason,
    label,
  })
    .then((snap) => {
      if (opts.toast !== false) {
        toast("Snapshot saved", "info", {
          ttlMs: 6000,
          action: { label: "Compare", onClick: () => useVersionsStore.getState().open(documentId, snap.id) },
        });
      }
      return snap;
    })
    .catch((err: unknown) => {
      console.warn("snapshot failed", err);
      return null;
    });
}
