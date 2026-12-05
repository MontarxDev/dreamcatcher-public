import { useRef } from "react";
import { FileUp } from "lucide-react";
import { IMPORT_FILE_ACCEPT } from "@/domain/import/accept";
import { importFileWithToasts } from "@/lib/importManuscriptFile";

/**
 * Shown under the title of the very first, still-empty chapter: the editor's
 * own placeholder invites writing, this adds the other way in. Importing
 * creates a NEW project (that is how manuscript import works), and the text
 * says so rather than implying it fills this chapter.
 */
export function EmptyChapterHint() {
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <div
      data-testid="empty-chapter-hint"
      className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[var(--dc-ink-muted)]"
    >
      <button
        type="button"
        className="inline-flex min-h-[var(--dc-control-sm,1.75rem)] items-center gap-1.5 rounded-md border border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] px-2.5 py-1 text-sm font-medium text-[var(--dc-ink)] hover:bg-[var(--dc-hover-fill)]"
        onClick={() => fileRef.current?.click()}
      >
        <FileUp className="size-4" aria-hidden />
        Import a manuscript…
      </button>
      <span>.docx, .pdf, .txt, .md, .rtf or .odt — opens as a new project.</span>
      <input
        ref={fileRef}
        type="file"
        aria-label="Import a manuscript file"
        accept={IMPORT_FILE_ACCEPT}
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void importFileWithToasts(file);
        }}
      />
    </div>
  );
}
