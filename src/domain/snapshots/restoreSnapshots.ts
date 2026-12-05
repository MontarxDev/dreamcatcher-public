import { flushPendingManuscriptSave } from "@/lib/flushPendingSaves";
import { getEditorForDocument } from "@/lib/editorRegistry";
import { applyHtmlAsEditorEdit } from "@/lib/applyHtmlToEditor";
import { bodyToEditorHtml } from "@/lib/wordCount";
import { useProjectStore } from "@/stores/projectStore";
import { saveSnapshots, type ChapterSnapshot, type SnapshotReason } from "./chapterSnapshots";

/**
 * Write new bodies into chapters (open chapter through the editor so its own
 * undo/autosave compose; others through the store). Same path as Find/Replace.
 */
export async function writeChapterBodies(patches: { documentId: string; body: string }[]): Promise<number> {
  await flushPendingManuscriptSave();
  const project = useProjectStore.getState();
  const activeId = project.activeDocumentId;
  let n = 0;
  for (const p of patches) {
    const editor = p.documentId === activeId ? getEditorForDocument(p.documentId) : null;
    if (editor) {
      applyHtmlAsEditorEdit(editor, bodyToEditorHtml(p.body));
    } else {
      project.setDocumentBodyLocal(p.documentId, p.body);
      await project.persistDocumentBody(p.documentId, p.body);
    }
    n++;
  }
  await flushPendingManuscriptSave();
  return n;
}

/** Snapshot the current bodies of these chapters under one group. */
export async function snapshotChapters(
  documentIds: string[],
  reason: SnapshotReason,
  label: string,
  groupId = crypto.randomUUID(),
): Promise<{ groupId: string; snapshots: ChapterSnapshot[] }> {
  await flushPendingManuscriptSave();
  const { documents, activeProjectId } = useProjectStore.getState();
  const docs = documents.filter((d) => documentIds.includes(d.id));
  const snapshots = await saveSnapshots(
    docs.map((d) => ({
      projectId: d.projectId ?? activeProjectId ?? "",
      documentId: d.id,
      title: d.title,
      body: d.body,
      reason,
      label,
      groupId,
    })),
  );
  return { groupId, snapshots };
}

/** Put snapshots back (first snapshotting the current text, so restore is undoable too). */
export async function restoreSnapshots(snaps: ChapterSnapshot[]): Promise<number> {
  if (!snaps.length) return 0;
  await snapshotChapters(
    snaps.map((s) => s.documentId),
    "restore",
    "Before restoring a snapshot",
  );
  const live = new Set(useProjectStore.getState().documents.filter((d) => !d.deletedAt).map((d) => d.id));
  return writeChapterBodies(snaps.filter((s) => live.has(s.documentId)).map((s) => ({ documentId: s.documentId, body: s.body })));
}
