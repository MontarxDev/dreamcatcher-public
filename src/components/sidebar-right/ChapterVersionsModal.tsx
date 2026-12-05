import { useEffect, useMemo, useState } from "react";
import { OverlayDialog } from "@/components/ui/OverlayDialog";
import { htmlToProsePlain } from "@/domain/analyze/htmlToPlain";
import { chapterDiff, diffStats } from "@/domain/snapshots/chapterDiff";
import { listSnapshots, type ChapterSnapshot } from "@/domain/snapshots/chapterSnapshots";
import { restoreSnapshots } from "@/domain/snapshots/restoreSnapshots";
import { useProjectStore } from "@/stores/projectStore";
import { toast } from "@/stores/toastStore";
import { useVersionsStore } from "@/stores/versionsStore";

const REASON: Record<string, string> = {
  rewrite: "Before Rewrite",
  expand: "Before Expand",
  cleanup: "Before cleanup",
  pov: "Before POV change",
  manual: "Saved by you",
  restore: "Before restoring",
};

export function ChapterVersionsModal() {
  const documentId = useVersionsStore((s) => s.documentId);
  if (!documentId) return null;
  return <VersionsDialog documentId={documentId} />;
}

function VersionsDialog({ documentId }: { documentId: string }) {
  const selectedId = useVersionsStore((s) => s.snapshotId);
  const select = useVersionsStore((s) => s.select);
  const close = useVersionsStore((s) => s.close);
  const doc = useProjectStore((s) => s.documents.find((d) => d.id === documentId));
  const unsaved = useProjectStore((s) => s.unsavedBodies[documentId]);
  const projectId = useProjectStore((s) => s.activeProjectId);
  const [snaps, setSnaps] = useState<ChapterSnapshot[] | null>(null);

  useEffect(() => {
    let live = true;
    void listSnapshots(doc?.projectId ?? projectId ?? "", documentId).then((l) => live && setSnaps(l));
    return () => {
      live = false;
    };
  }, [documentId, doc?.projectId, projectId]);

  const sel = snaps?.find((s) => s.id === selectedId) ?? snaps?.[0] ?? null;
  const diff = useMemo(
    () => (sel ? chapterDiff(htmlToProsePlain(sel.body), htmlToProsePlain(unsaved ?? doc?.body ?? "")) : []),
    [sel, unsaved, doc?.body],
  );
  const stats = diffStats(diff);

  return (
    <OverlayDialog open onClose={close} titleId="dc-versions-title" panelClassName="w-full max-w-4xl rounded-2xl bg-[var(--dc-panel-solid,#fff)] p-5 shadow-xl">
      <h2 id="dc-versions-title" className="dc-serif mb-3 text-lg">Versions · {doc?.title ?? "Chapter"}</h2>
      {snaps && snaps.length === 0 && <p className="text-sm">No snapshots of this chapter yet. One is saved automatically before AI changes it.</p>}
      {snaps && snaps.length > 0 && (
        <div className="grid grid-cols-[12rem_1fr] gap-4">
          <ul className="max-h-[60vh] space-y-1 overflow-auto text-sm" aria-label="Snapshots">
            {snaps.map((s) => (
              <li key={s.id}>
                <button type="button" aria-pressed={s.id === sel?.id} className={`w-full rounded-md px-2 py-1 text-left ${s.id === sel?.id ? "bg-[var(--dc-hover-fill)] font-medium" : ""}`} onClick={() => select(s.id)}>
                  {REASON[s.reason] ?? s.label}
                  <span className="block text-xs text-[var(--dc-ink-muted)]">{new Date(s.createdAt).toLocaleString()}</span>
                </button>
              </li>
            ))}
          </ul>
          <div>
            <p className="mb-2 text-xs text-[var(--dc-ink-muted)]" data-testid="versions-stats">
              Compared with now: {stats.added} word{stats.added === 1 ? "" : "s"} added, {stats.removed} removed.
            </p>
            <div className="max-h-[52vh] overflow-auto rounded-lg border border-[var(--dc-border)] p-3 text-sm leading-relaxed" data-testid="versions-diff" tabIndex={0}>
              {diff.map((p, i) =>
                p.kind === "same" ? (
                  <p key={i} className="mb-2 text-[var(--dc-ink-muted)]">{p.text}</p>
                ) : p.kind === "add" ? (
                  <p key={i} className="mb-2"><ins className="bg-[var(--dc-diff-add,#e6f4ea)] no-underline">{p.text}</ins></p>
                ) : p.kind === "del" ? (
                  <p key={i} className="mb-2"><del className="bg-[var(--dc-diff-del,#fde8e8)]">{p.text}</del></p>
                ) : (
                  <p key={i} className="mb-2">
                    {p.parts.map((x, k) =>
                      x.kind === "add" ? <ins key={k} className="bg-[var(--dc-diff-add,#e6f4ea)] no-underline">{x.text}</ins> : x.kind === "del" ? <del key={k} className="bg-[var(--dc-diff-del,#fde8e8)]">{x.text}</del> : <span key={k}>{x.text}</span>,
                    )}
                  </p>
                ),
              )}
            </div>
          </div>
        </div>
      )}
      <div className="mt-4 flex justify-end gap-2">
        <button type="button" className="rounded-md px-3 py-1.5 text-sm" onClick={close}>Close</button>
        {sel && (
          <button type="button" className="rounded-md bg-[var(--dc-ink)] px-3 py-1.5 text-sm font-semibold text-[var(--dc-panel-solid,#fff)]" onClick={() => {
            void restoreSnapshots([sel]).then(() => {
              toast("Version restored. Your previous text was saved as a snapshot too.", "success");
              close();
            });
          }}>
            Restore this version
          </button>
        )}
      </div>
    </OverlayDialog>
  );
}
