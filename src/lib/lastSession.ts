/**
 * Reload reopens the last project (QA r4). Remembered per window session
 * (sessionStorage survives a reload, not an app restart, which opens Home).
 */
import { openEditorWithHistory } from "@/lib/navigationHistory";
import { useProjectStore } from "@/stores/projectStore";
import { useShellStore } from "@/stores/shellStore";

export const LAST_SESSION_KEY = "dc.lastSession";
type Saved = { projectId: string; documentId: string | null; view: string };

function read(): Saved | null {
  try {
    const raw = sessionStorage.getItem(LAST_SESSION_KEY);
    const v = raw ? (JSON.parse(raw) as Saved) : null;
    return v && typeof v.projectId === "string" ? v : null;
  } catch {
    return null;
  }
}

/** Track the open project/document; returns an unsubscribe. */
export function trackLastSession(): () => void {
  const write = () => {
    const p = useProjectStore.getState();
    const view = useShellStore.getState().view as string;
    try {
      if (!p.activeProjectId || view === "home") sessionStorage.removeItem(LAST_SESSION_KEY);
      else
        sessionStorage.setItem(
          LAST_SESSION_KEY,
          JSON.stringify({ projectId: p.activeProjectId, documentId: p.activeDocumentId, view }),
        );
    } catch {
      /* storage unavailable: nothing to restore */
    }
  };
  const a = useProjectStore.subscribe((s, prev) => {
    if (s.activeProjectId !== prev.activeProjectId || s.activeDocumentId !== prev.activeDocumentId) write();
  });
  const b = useShellStore.subscribe((s, prev) => {
    if (s.view !== prev.view) write();
  });
  return () => {
    a();
    b();
  };
}

/** After projects load: reopen the remembered project + chapter if it still exists. */
export async function restoreLastSession(): Promise<boolean> {
  const saved = read();
  if (!saved) return false;
  const store = useProjectStore.getState();
  if (store.activeProjectId) return false;
  if (!store.projects.some((p) => p.id === saved.projectId && !(p as { deletedAt?: unknown }).deletedAt)) {
    sessionStorage.removeItem(LAST_SESSION_KEY);
    return false;
  }
  await store.openProject(saved.projectId);
  const after = useProjectStore.getState();
  if (
    saved.documentId &&
    after.documents.some((d) => d.id === saved.documentId && !d.deletedAt)
  ) {
    await after.selectDocument(saved.documentId);
  }
  openEditorWithHistory(saved.projectId);
  return true;
}
