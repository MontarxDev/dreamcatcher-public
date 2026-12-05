import { useRef, useState } from "react";
import { Download, Loader2, MoreHorizontal, RefreshCw, Upload } from "lucide-react";
import { AnchoredMenu } from "@/components/shell/anchoredMenu";
import { useDismissOnOutsidePointer } from "@/components/ui/useDismissOnOutsidePointer";
import { useUpdateBibleFromChapter } from "@/components/bibleSync/UpdateBibleFromChapterButton";
import { BIBLE_OFF_SYNC_MESSAGE } from "@/domain/bible/bibleOnOffCopy";

const itemClass =
  "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm text-[var(--dc-ink)] hover:bg-[var(--dc-hover-fill)] aria-disabled:cursor-not-allowed aria-disabled:opacity-55";

/**
 * The Story Bible dialog's single overflow menu: the occasional actions
 * (update from this chapter, export, import) live here so the toolbar keeps
 * only the switch, search and the two sync views. Nothing is hidden that is
 * not reachable: every item is a real menu item with a visible reason when
 * it cannot run.
 */
export function BibleActionsMenu({
  onExport,
  onPickImport,
  onBulkImport,
}: {
  onExport: () => void;
  /** Opens the file chooser (the hidden input lives in the dialog, not here). */
  onPickImport: () => void;
  onBulkImport: () => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useDismissOnOutsidePointer(open, [rootRef, menuRef], () => setOpen(false));
  const update = useUpdateBibleFromChapter();

  const close = () => {
    setOpen(false);
    rootRef.current?.querySelector("button")?.focus();
  };

  return (
    <div className="relative" ref={rootRef}>
      <button
        type="button"
        className="dc-icon-btn"
        aria-label={
          update.running
            ? "More Bible actions — updating Bible from this chapter"
            : "More Bible actions"
        }
        aria-haspopup="menu"
        aria-expanded={open}
        title="Update from this chapter, export, import"
        data-testid="bible-actions-trigger"
        onClick={() => setOpen((v) => !v)}
      >
        {update.running ? (
          <Loader2 className="size-4 animate-spin" aria-hidden />
        ) : (
          <MoreHorizontal className="size-4" aria-hidden />
        )}
      </button>
      {open && (
        <AnchoredMenu
          ref={menuRef}
          anchorRef={rootRef}
          align="end"
          role="menu"
          focusFirst
          aria-label="Bible actions"
          className="min-w-[15rem] max-w-[20rem] rounded-xl border border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] p-1 shadow-lg"
          onEscape={close}
        >
          <button
            type="button"
            role="menuitem"
            data-testid="bible-action-update"
            className={itemClass}
            aria-disabled={update.inactive || undefined}
            aria-busy={update.running}
            title={update.title}
            onClick={() => {
              if (update.inactive) return;
              setOpen(false);
              void update.run();
            }}
          >
            {update.running ? (
              <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden />
            ) : (
              <RefreshCw className="size-3.5 shrink-0" aria-hidden />
            )}
            {update.running ? "Updating…" : "Update Bible from this chapter"}
          </button>
          {update.blocked && (
            <p
              data-testid="bible-action-update-hint"
              className="px-2 pb-1 pl-8 text-xs leading-snug text-[var(--dc-ink-muted)]"
            >
              {update.blocked}
            </p>
          )}
          {update.blocked === BIBLE_OFF_SYNC_MESSAGE && (
            <button
              type="button"
              role="menuitem"
              className="mb-1 ml-6 rounded px-2 py-1 text-left text-xs font-medium text-[var(--dc-accent-text)] underline underline-offset-2 hover:bg-[var(--dc-hover-fill)]"
              onClick={() => {
                setOpen(false);
                update.turnOnBible();
              }}
            >
              Turn on Story Bible
            </button>
          )}
          <div role="separator" className="my-1 h-px bg-[var(--dc-border)]" />
          <button
            type="button"
            role="menuitem"
            className={itemClass}
            onClick={() => {
              setOpen(false);
              onExport();
            }}
          >
            <Download className="size-3.5 shrink-0" aria-hidden />
            Export JSON
          </button>
          <button
            type="button"
            role="menuitem"
            className={itemClass}
            onClick={() => {
              setOpen(false);
              onPickImport();
            }}
          >
            <Upload className="size-3.5 shrink-0" aria-hidden />
            Import JSON…
          </button>
          <button
            type="button"
            role="menuitem"
            className={itemClass}
            onClick={() => {
              setOpen(false);
              onBulkImport();
            }}
          >
            <Upload className="size-3.5 shrink-0" aria-hidden />
            Import entries…
          </button>
        </AnchoredMenu>
      )}
    </div>
  );
}
