import { DocumentEditor } from "@/components/editor/DocumentEditor";
import { useProjectStore } from "@/stores/projectStore";

export function CenterEditor() {
  const doc = useProjectStore((s) => s.activeDocument());

  if (!doc || doc.kind === "folder") {
    return (
      <div className="flex h-full items-center justify-center text-sm text-[var(--dc-ink-muted)]">
        Select a document to edit
      </div>
    );
  }

  return (
    <DocumentEditor
      key={doc.id}
      documentId={doc.id}
      title={doc.title}
      body={doc.body}
    />
  );
}
