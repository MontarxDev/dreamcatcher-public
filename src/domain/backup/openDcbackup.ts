import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";
import { importBackupText } from "@/domain/backup/client";
import { RESTORE_COPY_CONFIRM } from "@/domain/backup/restoreCopyConfirm";
import { useProjectStore } from "@/stores/projectStore";
import { requestConfirm } from "@/stores/confirmStore";
import { toast } from "@/stores/toastStore";

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

async function openDcbackup(path: string): Promise<void> {
  const ok = await requestConfirm(RESTORE_COPY_CONFIRM);
  if (!ok) return;
  try {
    const text = await invoke<string>("read_dcbackup_file", { path });
    const project = await importBackupText(text);
    await useProjectStore.getState().loadProjects();
    toast(`Restored a copy: ${project.name}`, "success");
  } catch (err) {
    toast(err instanceof Error ? err.message : "Restore failed", "error");
  }
}

/** First launch reads queued paths. A second launch arrives on `dcbackup-open`. */
export function installDcbackupOpener(): () => void {
  if (!isTauri()) return () => {};
  let stopped = false;
  const stops: Array<() => void> = [];
  void (async () => {
    try {
      const pending = await invoke<string[]>("take_pending_dcbackup");
      if (!stopped) {
        for (const path of pending) await openDcbackup(path);
      }
      const unlisten = await listen<string>("dcbackup-open", (event) => {
        if (event.payload) void openDcbackup(event.payload);
      });
      if (stopped) unlisten();
      else stops.push(unlisten);
    } catch (err) {
      console.error("dcbackup opener", err);
    }
  })();
  return () => {
    stopped = true;
    for (const stop of stops) stop();
  };
}
