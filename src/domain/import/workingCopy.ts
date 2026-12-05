import { invoke } from "@tauri-apps/api/core";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { chaptersForExport } from "@/domain/export/exportManuscript";
import { buildManuscriptFile } from "@/domain/export/manuscriptFormats";
import type { DocumentNode } from "@/domain/projects/types";

/**
 * Import never touches the file you picked (tester round, item 17). After an
 * import DreamCatcher saves a separate numbered working copy
 * ("<name> — DreamCatcher V1.md", V2, …) next to the original, or in a folder
 * you choose. The Rust side creates files with create_new: nothing existing
 * is ever overwritten.
 */
type WorkingCopySettings = {
  enabled: boolean;
  /** null = next to the original file. */
  folder: string | null;
  setEnabled: (v: boolean) => void;
  setFolder: (dir: string | null) => void;
};

export const useWorkingCopySettings = create<WorkingCopySettings>()(
  persist(
    (set) => ({
      enabled: true,
      folder: null,
      setEnabled: (enabled) => set({ enabled }),
      setFolder: (folder) => set({ folder }),
    }),
    { name: "dreamcatcher.working-copy" },
  ),
);

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function parentFolder(path: string | null | undefined): string | null {
  if (!path) return null;
  const i = Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));
  return i > 0 ? path.slice(0, i) : null;
}

export function fileStem(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? name;
  return base.replace(/\.[^.]+$/, "") || "Manuscript";
}

const MIME_BY_EXT: Record<string, string> = {
  zip: "application/zip",
  json: "application/json",
  txt: "text/plain",
  md: "text/markdown",
  markdown: "text/markdown",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  pdf: "application/pdf",
  rtf: "application/rtf",
  odt: "application/vnd.oasis.opendocument.text",
};

/**
 * Desktop picker so we know the original's folder. `"fallback"` = no desktop
 * picker (or not the desktop app): use the built-in file chooser instead.
 */
export async function pickManuscriptWithPath(): Promise<{ file: File; path: string } | null | "fallback"> {
  if (!isTauri()) return "fallback";
  let path: string | null;
  try {
    path = await invoke<string | null>("pick_manuscript_file");
  } catch {
    return "fallback";
  }
  if (!path) return null;
  const bytes = await invoke<number[]>("read_manuscript_file", { path });
  const name = path.split(/[\\/]/).pop() ?? "manuscript.txt";
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  return { file: new File([new Uint8Array(bytes)], name, { type: MIME_BY_EXT[ext] ?? "" }), path };
}

/** Markdown of the imported chapters (the working copy's contents). */
export function workingCopyMarkdown(projectName: string, documents: readonly DocumentNode[], projectId: string): string {
  const file = buildManuscriptFile("md", projectName, chaptersForExport(documents, projectId));
  return new TextDecoder().decode(file.bytes);
}

/**
 * Save the working copy. Returns its path, or null when off / not the
 * desktop app. Throws only on a write error (the import itself already worked).
 */
export async function saveWorkingCopy(opts: {
  sourcePath?: string | null;
  sourceName: string;
  markdown: string;
}): Promise<string | null> {
  const s = useWorkingCopySettings.getState();
  if (!s.enabled || !isTauri()) return null;
  const dir = s.folder ?? parentFolder(opts.sourcePath);
  return invoke<string>("write_working_copy", {
    dir,
    stem: fileStem(opts.sourceName),
    contents: opts.markdown,
  });
}

/** Folder chooser for "Change location" (same picker as backups). */
export async function chooseWorkingCopyFolder(): Promise<string | null> {
  if (!isTauri()) return null;
  try {
    return await invoke<string | null>("backup_pick_directory");
  } catch {
    return null;
  }
}
