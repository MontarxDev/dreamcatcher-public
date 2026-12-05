import { invoke } from "@tauri-apps/api/core";
import { stripBeatNotes } from "@/components/editor/BeatNote";
import {
  buildManuscriptFile,
  type ManuscriptChapter,
  type ManuscriptExportFormat,
} from "@/domain/export/manuscriptFormats";
import type { DocumentNode } from "@/domain/projects/types";
import { useProjectStore } from "@/stores/projectStore";

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function downloadBytes(filename: string, bytes: Uint8Array, mime: string): void {
  const blob = new Blob([bytes], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

const MIME: Record<ManuscriptExportFormat, string> = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pdf: "application/pdf",
  md: "text/markdown",
  txt: "text/plain",
  epub: "application/epub+zip",
};

/** Live chapters of one project, skipping the Recycling Bin and folders. */
export function chaptersForExport(documents: readonly DocumentNode[], projectId: string): ManuscriptChapter[] {
  return documents
    .filter((doc) => doc.projectId === projectId && doc.kind === "document" && !doc.deletedAt)
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((doc) => ({ title: doc.title, body: stripBeatNotes(doc.body) }));
}

/**
 * Export the open project's chapters. Project .zip archives stay on their own path.
 * In the desktop app the file is written under the exports folder.
 */
export async function exportActiveProjectManuscript(format: ManuscriptExportFormat): Promise<string> {
  const state = useProjectStore.getState();
  const project = state.activeProject();
  if (!project) throw new Error("Open a project before exporting.");
  const chapters = chaptersForExport(state.documents, project.id);
  if (chapters.length === 0) throw new Error("This project has no chapters to export.");
  const file = buildManuscriptFile(format, project.name, chapters);
  if (isTauri()) {
    try {
      return await invoke<string>("write_export_file", {
        filename: file.filename,
        contents: Array.from(file.bytes),
      });
    } catch {
      downloadBytes(file.filename, file.bytes, MIME[format]);
      return file.filename;
    }
  }
  downloadBytes(file.filename, file.bytes, MIME[format]);
  return file.filename;
}
