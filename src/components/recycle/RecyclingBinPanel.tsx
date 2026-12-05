import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { OverlayDialog, useOverlayPresence } from "@/components/ui/OverlayDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { projectsApi } from "@/domain/projects/api";
import type { RecycleBinRow } from "@/domain/delete/trashTypes";
import {
  isGenericLabel,
  rowDisplayTitle,
  titleFromDocumentFields,
} from "@/domain/delete/recycleTitles";
import {
  emptyBinConfirm,
  restoreToastMessage,
  revealBibleTab,
} from "@/domain/delete/restoreFeedback";
import { openEditorWithHistory } from "@/lib/navigationHistory";
import { MOTION, motionDuration } from "@/lib/motion";
import { useBibleStore } from "@/stores/bibleStore";
import { useCanvasStore } from "@/stores/canvasStore";
import { useDraftStore } from "@/stores/draftStore";
import { useProjectStore } from "@/stores/projectStore";
import { useShellStore } from "@/stores/shellStore";
import {
  requestConfirm,
} from "@/stores/confirmStore";
import {
  useRecycleStore,
  type RecycleFilter,
} from "@/stores/recycleStore";
import { toast } from "@/stores/toastStore";
import { RotateCcw, Trash2, X } from "lucide-react";

const FILTERS: { id: RecycleFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "project", label: "Projects" },
  { id: "document", label: "Documents" },
  { id: "character", label: "Characters" },
  { id: "location", label: "World" },
  { id: "faction", label: "Factions" },
  { id: "beat", label: "Plot" },
  { id: "image", label: "Images" },
  { id: "other", label: "Other" },
];

function matchesFilter(row: RecycleBinRow, filter: RecycleFilter): boolean {
  if (filter === "all") return true;
  if (filter === "location") {
    return row.kind === "location";
  }
  if (filter === "beat") {
    return row.kind === "beat" || row.kind === "scene";
  }
  if (filter === "other") {
    return row.kind === "canvas_card" || row.kind === "draft_beat";
  }
  return row.kind === filter;
}

function kindBadge(kind: RecycleBinRow["kind"]): string {
  switch (kind) {
    case "canvas_card":
      return "Canvas";
    case "draft_beat":
      return "Draft";
    default:
      return kind.charAt(0).toUpperCase() + kind.slice(1);
  }
}

function formatWhen(iso: string): string {
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

export function RecyclingBinPanel() {
  const open = useRecycleStore((s) => s.panelOpen);
  const setOpen = useRecycleStore((s) => s.setPanelOpen);
  const filter = useRecycleStore((s) => s.filter);
  const setFilter = useRecycleStore((s) => s.setFilter);
  const rows = useRecycleStore((s) => s.rows);
  const localTrash = useRecycleStore((s) => s.localTrash);
  const bibleTrash = useBibleStore((s) => s.data.trash);
  const loading = useRecycleStore((s) => s.loading);
  const refresh = useRecycleStore((s) => s.refresh);
  const restoreRow = useRecycleStore((s) => s.restoreRow);
  const emptyBin = useRecycleStore((s) => s.emptyBin);
  const [emptying, setEmptying] = useState(false);
  const [leavingId, setLeavingId] = useState<string | null>(null);
  const [docTitles, setDocTitles] = useState<Record<string, string>>({});
  const presence = useOverlayPresence(open);

  useEffect(() => {
    if (open) void refresh();
  }, [open, refresh]);

  useEffect(() => {
    if (!open) return;
    const pending = rows.filter(
      (row) => row.kind === "document" && isGenericLabel(row.kind, row.title),
    );
    if (pending.length === 0) return;
    let cancelled = false;
    void (async () => {
      const next: Record<string, string> = {};
      await Promise.all(
        pending.map(async (row) => {
          try {
            const doc = await projectsApi.getDocument(row.refId);
            const resolved = titleFromDocumentFields(doc.title, doc.body);
            if (resolved && !isGenericLabel("document", resolved)) {
              next[row.id] = resolved;
            }
          } catch {
            /* keep the row label */
          }
        }),
      );
      if (!cancelled && Object.keys(next).length > 0) {
        setDocTitles((prev) => ({ ...prev, ...next }));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, rows]);

  const visible = useMemo(
    () => rows.filter((r) => matchesFilter(r, filter)),
    [rows, filter],
  );

  const titleFor = (row: RecycleBinRow) =>
    rowDisplayTitle(row, localTrash ?? [], docTitles, bibleTrash ?? []);

  if (!presence.mounted) return null;

  const revealRow = async (row: RecycleBinRow) => {
    setOpen(false);
    const projects = useProjectStore.getState();
    if (row.kind === "project") {
      await projects.openProject(row.refId);
      openEditorWithHistory(row.refId);
      return;
    }
    if (row.projectId && projects.activeProjectId !== row.projectId) {
      await useProjectStore.getState().openProject(row.projectId);
      openEditorWithHistory(row.projectId);
    } else if (row.projectId && useShellStore.getState().view !== "editor") {
      openEditorWithHistory(row.projectId);
    }
    if (row.kind === "document") {
      await useProjectStore.getState().selectDocument(row.refId);
      return;
    }
    const tab = revealBibleTab(row.kind);
    if (tab) {
      useBibleStore.getState().openModal(tab);
      return;
    }
    if (row.kind === "canvas_card") useCanvasStore.getState().setBoardOpen(true);
    if (row.kind === "draft_beat") useDraftStore.getState().setPanelOpen(true);
  };

  const onRestore = async (row: RecycleBinRow) => {
    if (leavingId) return;
    const title = titleFor(row);
    setLeavingId(row.id);
    await new Promise((resolve) => window.setTimeout(resolve, motionDuration(MOTION.fast)));
    try {
      await restoreRow(row);
      toast(restoreToastMessage(title, row.kind), "success", {
        action: { label: "Reveal", onClick: () => void revealRow(row) },
      });
    } catch (err) {
      toast(err instanceof Error ? err.message : "Restore failed", "error");
    } finally {
      setLeavingId(null);
    }
  };

  const onEmpty = async () => {
    if (rows.length === 0 || emptying) return;
    const count = rows.length;
    const copy = emptyBinConfirm(count);
    const ok = await requestConfirm({
      title: copy.title,
      description: copy.description,
      confirmLabel: "Empty bin",
      mode: "permanent",
    });
    if (!ok) return;
    setEmptying(true);
    try {
      const result = await emptyBin();
      toast(
        result.attempted > 0
          ? `Recycling Bin emptied (${result.attempted} item${result.attempted === 1 ? "" : "s"})`
          : "Recycling Bin emptied",
        "success",
      );
    } catch (err) {
      toast(err instanceof Error ? err.message : "Empty failed", "error");
      // Refresh so the UI matches whatever was actually removed.
      await refresh();
    } finally {
      setEmptying(false);
    }
  };

  return (
    <OverlayDialog
      open={open}
      onClose={() => setOpen(false)}
      onExited={presence.onExited}
      titleId="dc-recycle-title"
      zClass="z-[var(--dc-z-modal)]"
      panelClassName="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl bg-[var(--dc-surface)] shadow-2xl"
    >
        <div data-dialog-header="" className="flex items-start justify-between gap-3 border-b border-[var(--dc-border)] px-5 py-4">
          <div>
            <h2 id="dc-recycle-title" className="dc-serif text-2xl">Recycling Bin</h2>
            <p className="mt-1 text-sm text-[var(--dc-ink-muted)]">
              Restore items here. Deleted content stays in the bin until you
              choose Empty bin.
            </p>
          </div>
          <button
            type="button"
            className="rounded-full p-2 hover:bg-[var(--dc-hover-fill)]"
            aria-label="Close"
            onClick={() => setOpen(false)}
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5 px-5 py-3">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`rounded-full px-3 py-1 text-xs font-medium ${
                filter === f.id
                  ? "bg-[var(--dc-accent)] text-[var(--dc-on-accent)]"
                  : "bg-[var(--dc-panel-solid,#fff)] text-[var(--dc-ink-muted)] hover:bg-[var(--dc-hover-fill)]"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-3">
          {loading && (
            <p className="py-8 text-center text-sm text-[var(--dc-ink-muted)]">
              Loading…
            </p>
          )}
          {!loading && visible.length === 0 && rows.length === 0 && (
            <EmptyState
              className="my-4"
              icon={<Trash2 />}
              title="Recycling Bin is empty"
              body="Soft-deleted projects, documents, characters, world items, and images appear here so you can restore them. Only Empty bin removes them for good, after a confirm."
            />
          )}
          {!loading && visible.length === 0 && rows.length > 0 && (
            <EmptyState
              className="my-4"
              size="sm"
              icon={<Trash2 />}
              title="Nothing matches this filter"
              body="Try All, or pick another category. Items still in the bin are counted in the footer."
            />
          )}
          <ul className="space-y-2">
            {visible.map((row) => (
              <li
                key={row.id}
                className={`flex flex-wrap items-center gap-3 rounded-xl bg-[var(--dc-panel-solid,#fff)] px-3 py-3 shadow-sm ${
                  leavingId === row.id ? "dc-row-leave" : ""
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate font-medium">{titleFor(row)}</span>
                    <span className="rounded-md bg-[var(--dc-tool-bar)] px-1.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-[var(--dc-ink-muted)]">
                      {kindBadge(row.kind)}
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-[var(--dc-ink-muted)]">
                    {row.projectName ? `${row.projectName} · ` : ""}
                    {formatWhen(row.deletedAt)}
                  </p>
                </div>
                <div className="flex shrink-0 gap-1">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="gap-1"
                    onClick={() => void onRestore(row)}
                  >
                    <RotateCcw className="size-3.5" />
                    Restore
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div data-dialog-footer="" className="flex items-center justify-between gap-3 border-t border-[var(--dc-border)] px-5 py-3">
          <p className="text-xs text-[var(--dc-ink-muted)]">
            {rows.length} item{rows.length === 1 ? "" : "s"} in bin
          </p>
          <Button
            type="button"
            variant="outline"
            className="text-[var(--dc-danger-fg)]"
            disabled={rows.length === 0 || emptying || loading}
            onClick={() => void onEmpty()}
          >
            {emptying ? "Emptying…" : "Empty bin"}
          </Button>
        </div>
    </OverlayDialog>
  );
}
