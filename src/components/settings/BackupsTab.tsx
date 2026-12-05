import { Button } from "@/components/ui/button";
import {
  formatByteSize,
  backupTextFromFile,
  importBackupText,
  listBackups,
  openBackupsFolder,
  pickBackupDirectory,
  previewBackup,
  previewPlainText,
  restoreBackupCopy,
  takeBackup,
  type BackupListItem,
  type BackupPreview,
} from "@/domain/backup/client";
import { formatBackupClock } from "@/domain/saveStatusLabel";
import { RESTORE_COPY_CONFIRM } from "@/domain/backup/restoreCopyConfirm";
import { useProjectStore } from "@/stores/projectStore";
import { requestConfirm } from "@/stores/confirmStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { toast } from "@/stores/toastStore";
import { useCallback, useEffect, useRef, useState } from "react";

export function BackupsTab() {
  const interval = useSettingsStore((s) => s.backupIntervalMin);
  const keepRecent = useSettingsStore((s) => s.backupKeepRecent);
  const keepDaily = useSettingsStore((s) => s.backupKeepDailyDays);
  const extraDir = useSettingsStore((s) => s.backupExtraDir);
  const setIntervalMin = useSettingsStore((s) => s.setBackupIntervalMin);
  const setKeepRecent = useSettingsStore((s) => s.setBackupKeepRecent);
  const setKeepDaily = useSettingsStore((s) => s.setBackupKeepDailyDays);
  const setExtraDir = useSettingsStore((s) => s.setBackupExtraDir);
  const [items, setItems] = useState<BackupListItem[]>([]);
  const [totalBytes, setTotalBytes] = useState(0);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<BackupPreview | null>(null);
  const [chapter, setChapter] = useState(0);
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = useCallback(async () => {
    const list = await listBackups();
    setItems(list.items);
    setTotalBytes(list.totalBytes);
  }, []);

  useEffect(() => {
    void refresh().catch((err) => console.error("backup list", err));
  }, [refresh]);

  const onBackupNow = async () => {
    setBusy(true);
    try {
      const summary = await takeBackup({ force: true, reason: "manual" });
      await refresh();
      if (!summary) {
        toast("Backups run in the desktop app.", "info");
        return;
      }
      if (summary.warnings.length > 0) {
        toast(summary.warnings[0] ?? "Backup warning", "error");
      }
      if (summary.written > 0) {
        toast(
          summary.written === 1
            ? "Backed up 1 project"
            : `Backed up ${summary.written} projects`,
          "success",
        );
      } else {
        toast("No new backup — nothing has changed since the last one.", "info");
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : "Backup failed", "error");
    } finally {
      setBusy(false);
    }
  };

  const onPreview = async (id: string) => {
    setBusy(true);
    try {
      const next = await previewBackup(id);
      setPreview(next);
      setChapter(0);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Couldn't read that backup", "error");
    } finally {
      setBusy(false);
    }
  };

  const onRestore = async (id: string) => {
    const ok = await requestConfirm(RESTORE_COPY_CONFIRM);
    if (!ok) return;
    setBusy(true);
    try {
      const project = await restoreBackupCopy(id);
      await useProjectStore.getState().loadProjects();
      toast(`Restored a copy: ${project.name}`, "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Restore failed", "error");
    } finally {
      setBusy(false);
    }
  };

  const onImport = async (file: File) => {
    const ok = await requestConfirm(RESTORE_COPY_CONFIRM);
    if (!ok) return;
    setBusy(true);
    try {
      const project = await importBackupText(await backupTextFromFile(file));
      await useProjectStore.getState().loadProjects();
      toast(`Restored a copy: ${project.name}`, "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Import failed", "error");
    } finally {
      setBusy(false);
    }
  };

  const shown = preview?.chapters[chapter];

  return (
    <div className="space-y-4 text-sm">
      <p className="text-[var(--dc-ink-muted)]">
        DreamCatcher keeps a copy of each project in its data folder while you
        write, when you quit, and before import, cleanup, or emptying the
        Recycling Bin. A copy includes chapters, the Story Bible, and pictures
        stored with the project. A restore is always a new project. Nothing is uploaded.
      </p>
      <p data-testid="backup-size">
        Backups use <span className="dc-nums">{formatByteSize(totalBytes)}</span>
      </p>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block">
          <span className="mb-1 block text-[var(--dc-ink-muted)]">Every (minutes)</span>
          <input
            aria-label="Backup interval in minutes"
            type="number"
            min={1}
            max={1440}
            className="w-full rounded-md border border-[var(--dc-border)] bg-transparent px-2 py-1"
            value={interval}
            onChange={(e) => setIntervalMin(Number(e.target.value))}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[var(--dc-ink-muted)]">Keep the last</span>
          <input
            aria-label="How many recent backups to keep"
            type="number"
            min={1}
            max={100}
            className="w-full rounded-md border border-[var(--dc-border)] bg-transparent px-2 py-1"
            value={keepRecent}
            onChange={(e) => setKeepRecent(Number(e.target.value))}
          />
        </label>
        <label className="block">
          <span className="mb-1 block text-[var(--dc-ink-muted)]">Plus one per day for</span>
          <input
            aria-label="How many daily backups to keep"
            type="number"
            min={0}
            max={90}
            className="w-full rounded-md border border-[var(--dc-border)] bg-transparent px-2 py-1"
            value={keepDaily}
            onChange={(e) => setKeepDaily(Number(e.target.value))}
          />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={busy} onClick={() => void onBackupNow()}>
          Back up now
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() =>
            void openBackupsFolder().catch((err) =>
              toast(err instanceof Error ? err.message : "Couldn't open the folder", "error"),
            )
          }
        >
          Open backups folder
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          onClick={() => fileRef.current?.click()}
        >
          Import backup file
        </Button>
        <input
          ref={fileRef}
          type="file"
          accept=".zip,.dcbackup,application/zip,application/json"
          className="hidden"
          aria-label="Import backup file"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void onImport(file);
          }}
        />
      </div>
      <label className="block">
        <span className="mb-1 block text-[var(--dc-ink-muted)]">
          Extra backup folder (optional)
        </span>
        <div className="flex gap-2">
          <input
            aria-label="Extra backup folder"
            className="min-w-0 flex-1 rounded-md border border-[var(--dc-border)] bg-transparent px-2 py-1"
            placeholder="/path/to/usb or a synced folder"
            value={extraDir}
            onChange={(e) => setExtraDir(e.target.value)}
          />
          <Button
            type="button"
            variant="outline"
            onClick={() =>
              void pickBackupDirectory()
                .then((dir) => {
                  if (dir) setExtraDir(dir);
                })
                .catch((err) =>
                  toast(err instanceof Error ? err.message : "Couldn't choose a folder", "error"),
                )
            }
          >
            Browse
          </Button>
        </div>
      </label>
      <ul className="divide-y divide-[var(--dc-border)] rounded-lg border border-[var(--dc-border)]">
        {items.length === 0 ? (
          <li className="px-3 py-4 text-[var(--dc-ink-muted)]">No backups yet.</li>
        ) : (
          items.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center gap-2 px-3 py-2">
              <div className="min-w-0 flex-1">
                <div className="truncate font-medium">{item.projectName}</div>
                <div className="text-xs text-[var(--dc-ink-muted)]">
                  {formatBackupClock(item.takenAt) ?? item.takenAt}
                  {" · "}
                  {item.wordCount} words
                  {" · "}
                  {item.chapterCount} {item.chapterCount === 1 ? "chapter" : "chapters"}
                </div>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => void onPreview(item.id)}
              >
                Preview
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={busy}
                onClick={() => void onRestore(item.id)}
              >
                Restore as copy
              </Button>
            </li>
          ))
        )}
      </ul>
      {preview && (
        <section aria-label="Backup preview" className="space-y-2">
          <h3 className="font-medium">
            {preview.projectName} — read only
          </h3>
          <div className="flex flex-wrap gap-1">
            {preview.chapters.map((ch, i) => (
              <button
                key={`${ch.title}-${i}`}
                type="button"
                className="rounded-md border border-[var(--dc-border)] px-2 py-1 text-xs"
                aria-pressed={i === chapter}
                onClick={() => setChapter(i)}
              >
                {ch.title || "Untitled"}
                {ch.inBin ? " (bin)" : ""}
              </button>
            ))}
          </div>
          <textarea
            readOnly
            aria-label="Backup chapter text"
            className="h-48 w-full resize-y rounded-md border border-[var(--dc-border)] bg-transparent p-2"
            value={shown ? previewPlainText(shown.body) : "This backup has no chapters."}
          />
          <Button type="button" disabled={busy} onClick={() => void onRestore(preview.id)}>
            Restore as copy
          </Button>
        </section>
      )}
    </div>
  );
}
