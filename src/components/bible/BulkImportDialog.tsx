import { useEffect, useRef, useState } from "react";
import { aiOfflineHint } from "@/ai/canUseAi";
import { entriesFromFiles } from "@/domain/bibleImport/readFiles";
import { buildImportPreview } from "@/domain/bibleImport/applyImport";
import {
  FillCancelled,
  NOTHING_FILLED_MESSAGE,
  fillEntriesWithOllama,
  manuscriptExcerpt,
} from "@/domain/bibleImport/aiFill";
import { useProjectStore } from "@/stores/projectStore";
import { commitBibleImport } from "@/domain/bibleImport/commitImport";
import type { ImportAction, ImportPreviewRow } from "@/domain/bibleImport/types";
import { useBibleStore } from "@/stores/bibleStore";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { toast } from "@/stores/toastStore";
import { OverlayDialog } from "@/components/ui/OverlayDialog";

const ACTIONS: ImportAction[] = ["add", "merge", "skip", "keep-both"];

export function BulkImportDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const ollamaOn = useOllamaStatusStore((s) => s.connected);
  const folderRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    folderRef.current?.setAttribute("webkitdirectory", "");
    folderRef.current?.setAttribute("directory", "");
  }, []);
  const [rows, setRows] = useState<ImportPreviewRow[]>([]);
  const [notes, setNotes] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [filling, setFilling] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const fillAbort = useRef<AbortController | null>(null);

  const load = async (list: FileList | null) => {
    if (!list?.length) return;
    setBusy(true);
    setError(null);
    try {
      const result = await entriesFromFiles([...list]);
      if (result.entries.length === 0) {
        setRows([]);
        setError("No entries found. Use headings or Name: fields.");
      } else {
        setRows(buildImportPreview(useBibleStore.getState().data, result.entries));
      }
      setNotes(result.skipped.map((name) => `Skipped ${name}`));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not read those files.");
    } finally {
      setBusy(false);
    }
  };

  const fill = async () => {
    if (!ollamaOn) return;
    const ctrl = new AbortController();
    fillAbort.current = ctrl;
    setBusy(true);
    setFilling(true);
    setError(null);
    setNote(null);
    setProgress(null);
    try {
      const filled = await fillEntriesWithOllama(rows.map((r) => r.entry), {
        context: manuscriptExcerpt(useProjectStore.getState().documents),
        signal: ctrl.signal,
        onProgress: ({ done, total }) => {
          if (done > 0) setProgress(`${done} of ${total}`);
        },
      });
      setRows(buildImportPreview(useBibleStore.getState().data, filled));
    } catch (err) {
      if (err instanceof FillCancelled) {
        setRows(buildImportPreview(useBibleStore.getState().data, err.entries));
        setNote("Fill cancelled.");
      } else if (err instanceof Error && err.message === NOTHING_FILLED_MESSAGE) {
        setNote(NOTHING_FILLED_MESSAGE);
      } else {
        setError(err instanceof Error ? err.message : "Local fill failed.");
      }
    } finally {
      setBusy(false);
      setFilling(false);
      setProgress(null);
      fillAbort.current = null;
    }
  };

  const commit = async () => {
    setBusy(true);
    setError(null);
    try {
      const summary = await commitBibleImport(rows);
      toast(
        `Imported ${summary.added} new, merged ${summary.merged}, skipped ${summary.skipped}.`,
        "success",
        {
          action: {
            label: "Undo",
            onClick: () => {
              const label = useBibleStore.getState().undoBible();
              toast(label ? "Import undone." : "Nothing to undo.", label ? "success" : "error");
            },
          },
        },
      );
      setRows([]);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <OverlayDialog
      open={open}
      onClose={onClose}
      titleId="dc-bible-import-title"
      zClass="z-[var(--dc-z-modal)]"
      panelClassName="flex max-h-[min(90vh,44rem)] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-[var(--dc-panel-solid,#fff)] shadow-2xl"
    >
      <div data-dialog-header="" className="border-b border-[var(--dc-border)] px-5 py-4">
        <h2 id="dc-bible-import-title" className="dc-serif text-xl">
          Import into the Story Bible
        </h2>
        <p className="mt-1 text-xs leading-snug text-[var(--dc-ink-muted)]">
          .md, .txt, .docx, .odt, or .csv, one file or a folder. Nothing is
          overwritten unless you choose Merge on that row.
        </p>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-auto px-5 py-4">
        <div className="flex flex-wrap gap-2">
          <label className="rounded-full border border-[var(--dc-border)] px-3 py-1 text-xs font-medium">
            Choose files
            <input
              type="file"
              multiple
              accept=".md,.txt,.docx,.odt,.csv,text/plain,text/markdown"
              className="sr-only"
              onChange={(e) => void load(e.target.files)}
            />
          </label>
          <label className="rounded-full border border-[var(--dc-border)] px-3 py-1 text-xs font-medium">
            Choose folder
            <input
              ref={folderRef}
              type="file"
              multiple
              className="sr-only"
              onChange={(e) => void load(e.target.files)}
            />
          </label>
          <button
            type="button"
            className="rounded-full border border-[var(--dc-border)] px-3 py-1 text-xs font-medium disabled:opacity-40"
            disabled={busy || rows.length === 0 || !ollamaOn}
            onClick={() => void fill()}
          >
            {filling ? (progress ? `Filling ${progress}` : "Filling…") : "Use local AI to fill fields"}
          </button>
          {filling && (
            <button
              type="button"
              className="rounded-full border border-[var(--dc-border)] px-3 py-1 text-xs font-medium"
              onClick={() => fillAbort.current?.abort()}
            >
              Cancel fill
            </button>
          )}
        </div>
        {!ollamaOn && (
          <p className="text-xs leading-snug text-[var(--dc-ink-muted)]">{aiOfflineHint()}</p>
        )}
        {notes.map((note) => (
          <p key={note} className="text-xs text-[var(--dc-ink-muted)]">{note}</p>
        ))}
        {note && <p className="text-xs leading-snug text-[var(--dc-ink)]">{note}</p>}
        {error && <p className="text-xs text-[var(--dc-danger-fg)]">{error}</p>}
        {rows.length > 0 && (
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--dc-border)] text-[var(--dc-ink-muted)]">
                <th className="py-1 pr-2">Use</th>
                <th className="py-1 pr-2">Type</th>
                <th className="py-1 pr-2">Name</th>
                <th className="py-1 pr-2">Fields</th>
                <th className="py-1">Duplicate</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, index) => (
                <tr key={row.id} className="border-b border-[var(--dc-border)] align-top">
                  <td className="py-1 pr-2">
                    <input
                      type="checkbox"
                      aria-label={`Import ${row.entry.name}`}
                      checked={row.include}
                      onChange={(e) => {
                        const include = e.target.checked;
                        setRows((curr) => curr.map((r, i) => (i === index ? { ...r, include } : r)));
                      }}
                    />
                  </td>
                  <td className="py-1 pr-2">{row.entry.type}</td>
                  <td className="py-1 pr-2">{row.entry.name}</td>
                  <td className="py-1 pr-2 text-[var(--dc-ink-muted)]">
                    {Object.entries(row.entry.fields)
                      .map(([key, value]) =>
                        `${key}: ${value}${row.entry.inferred?.includes(key) ? " (inferred)" : ""}`,
                      )
                      .join(" · ") || "—"}
                  </td>
                  <td className="py-1">
                    {row.duplicateName ? (
                      <label className="flex flex-col gap-1">
                        <span>Same as {row.duplicateName}</span>
                        <select
                          aria-label={`Duplicate action for ${row.entry.name}`}
                          value={row.action}
                          onChange={(e) => {
                            const action = e.target.value as ImportAction;
                            setRows((curr) =>
                              curr.map((r, i) =>
                                i === index
                                  ? { ...r, action, include: action !== "skip" }
                                  : r,
                              ),
                            );
                          }}
                        >
                          {ACTIONS.filter((a) => a !== "add").map((action) => (
                            <option key={action} value={action}>
                              {action === "keep-both" ? "Keep both" : action[0]!.toUpperCase() + action.slice(1)}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : (
                      "New"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <div className="flex justify-end gap-2 border-t border-[var(--dc-border)] px-5 py-3">
        <button type="button" className="rounded-full px-3 py-1 text-sm" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="rounded-full bg-[var(--dc-accent)] px-3 py-1 text-sm text-[var(--dc-on-accent)] disabled:opacity-40"
          disabled={busy || !rows.some((r) => r.include)}
          onClick={() => void commit()}
        >
          {busy ? "Working…" : "Import"}
        </button>
      </div>
    </OverlayDialog>
  );
}
