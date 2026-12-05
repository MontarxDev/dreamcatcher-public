import type { Project } from "@/domain/projects/types";
import { useSettingsStore } from "@/stores/settingsStore";
import { invoke } from "@tauri-apps/api/core";

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export type BackupListItem = {
  id: string;
  projectId: string;
  projectName: string;
  takenAt: string;
  takenAtMs: number;
  wordCount: number;
  chapterCount: number;
  bytes: number;
  day: string;
};

export type BackupList = {
  items: BackupListItem[];
  totalBytes: number;
};

export type TakeSummary = {
  written: number;
  skipped: number;
  warnings: string[];
  lastTakenAt: string | null;
  totalBytes: number;
};

export type PreviewChapter = {
  title: string;
  wordCount: number;
  body: string;
  inBin: boolean;
};

export type BackupPreview = {
  id: string;
  projectName: string;
  takenAt: string;
  wordCount: number;
  chapterCount: number;
  chapters: PreviewChapter[];
};

function policy() {
  const s = useSettingsStore.getState();
  return {
    intervalMinutes: s.backupIntervalMin,
    keepRecent: s.backupKeepRecent,
    keepDailyDays: s.backupKeepDailyDays,
    extraDir: s.backupExtraDir,
  };
}

export async function takeBackup(opts: {
  force: boolean;
  reason: string;
  includeBinned?: boolean;
}): Promise<TakeSummary | null> {
  if (!isTauri()) return null;
  return invoke<TakeSummary>("backup_take", {
    force: opts.force,
    reason: opts.reason,
    includeBinned: opts.includeBinned ?? false,
    ...policy(),
  });
}

/** Snapshot current work before a change that can discard it. Failures are logged, not thrown. */
export async function backupBeforeRisky(
  reason: "import" | "cleanup" | "empty-bin" | "pov",
): Promise<void> {
  try {
    await takeBackup({
      force: true,
      reason,
      includeBinned: reason === "empty-bin",
    });
  } catch (err) {
    console.error("backup before", reason, err);
  }
}

export async function backupOnClose(): Promise<void> {
  await takeBackup({ force: true, reason: "close" });
}

export async function backupScheduled(): Promise<void> {
  if (!isTauri()) return;
  const { flushAllPendingSaves } = await import("@/lib/flushPendingSaves");
  await flushAllPendingSaves();
  await takeBackup({ force: false, reason: "schedule" });
}

export function installBackupScheduler(): () => void {
  if (!isTauri()) return () => {};
  const tick = () => {
    void backupScheduled().catch((err) => console.error("scheduled backup", err));
  };
  const first = window.setTimeout(tick, 15_000);
  const timer = window.setInterval(tick, 60_000);
  return () => {
    window.clearTimeout(first);
    window.clearInterval(timer);
  };
}

export async function listBackups(): Promise<BackupList> {
  if (!isTauri()) return { items: [], totalBytes: 0 };
  return invoke<BackupList>("backup_list");
}

export async function previewBackup(id: string): Promise<BackupPreview> {
  return invoke<BackupPreview>("backup_preview", { id });
}

export async function restoreBackupCopy(id: string): Promise<Project> {
  return invoke<Project>("backup_restore_copy", { id });
}

export async function importBackupText(text: string): Promise<Project> {
  return invoke<Project>("backup_import_text", { text });
}

/** JSON payload from a new `.zip` backup or an older `.dcbackup` file. */
export async function backupTextFromFile(file: File): Promise<string> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".zip")) {
    const { unzipStore } = await import("@/domain/export/zip");
    const entries = unzipStore(new Uint8Array(await file.arrayBuffer()));
    const json = entries.find(
      (entry) => entry.name === "backup.json" || entry.name.endsWith("/backup.json"),
    );
    if (!json) throw new Error("That zip is not a DreamCatcher backup.");
    return new TextDecoder().decode(json.data);
  }
  return file.text();
}

export async function openBackupsFolder(): Promise<void> {
  await invoke("backup_open_folder");
}

export async function pickBackupDirectory(): Promise<string | null> {
  return invoke<string | null>("backup_pick_directory");
}

export function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "0 B";
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Read-only preview text. Tags stay out of the page as HTML. */
export function previewPlainText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}
