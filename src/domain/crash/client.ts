import { invoke } from "@tauri-apps/api/core";

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export type CrashNotice = {
  unexpected: boolean;
  lastBackupAt: string | null;
  lastError: string | null;
};

export async function crashStartup(): Promise<CrashNotice | null> {
  if (!isTauri()) return null;
  return invoke<CrashNotice>("crash_startup");
}

export async function appendCrash(message: string): Promise<void> {
  if (!isTauri()) return;
  await invoke("crash_log_append", { message: message.slice(0, 4000) });
}

export async function markSessionClean(): Promise<void> {
  if (!isTauri()) return;
  await invoke("crash_mark_clean");
}

export async function openLogFolder(): Promise<void> {
  await invoke("crash_open_log_folder");
}

export function installCrashCapture(): () => void {
  if (!isTauri()) return () => {};
  const onError = (event: ErrorEvent) => {
    const stack = event.error instanceof Error ? (event.error.stack ?? "") : "";
    void appendCrash(`${event.message}\n${stack}`).catch((err) =>
      console.error("crash log", err),
    );
  };
  const onRejection = (event: PromiseRejectionEvent) => {
    const reason: unknown = event.reason;
    const text =
      reason instanceof Error
        ? `${reason.name}: ${reason.message}\n${reason.stack ?? ""}`
        : String(reason);
    void appendCrash(text).catch((err) => console.error("crash log", err));
  };
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
  return () => {
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onRejection);
  };
}
