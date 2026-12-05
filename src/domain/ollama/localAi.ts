import { invoke } from "@tauri-apps/api/core";

/** DreamCatcher's own Ollama copy (mirrors Rust `LocalAiStatus`). */
export type LocalAiStatus = {
  installed: boolean;
  running: boolean;
  baseUrl: string | null;
  pid: number | null;
  modelsDir: string | null;
  installDir: string;
  version: string | null;
  message: string;
};

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export const LOCAL_AI_NOT_AVAILABLE: LocalAiStatus = {
  installed: false,
  running: false,
  baseUrl: null,
  pid: null,
  modelsDir: null,
  installDir: "",
  version: null,
  message: "Local AI inside DreamCatcher needs the desktop app.",
};

export async function getLocalAiStatus(): Promise<LocalAiStatus> {
  if (!isTauri()) return LOCAL_AI_NOT_AVAILABLE;
  return invoke<LocalAiStatus>("local_ai_status");
}

export async function startLocalAi(modelsDir: string): Promise<LocalAiStatus> {
  if (!isTauri()) throw new Error(LOCAL_AI_NOT_AVAILABLE.message);
  return invoke<LocalAiStatus>("local_ai_start", {
    args: { modelsDir: modelsDir.trim() || null },
  });
}

export async function stopLocalAi(): Promise<LocalAiStatus> {
  if (!isTauri()) return LOCAL_AI_NOT_AVAILABLE;
  return invoke<LocalAiStatus>("local_ai_stop");
}

/** Plain status line shown in Settings (large, high-contrast). */
export function localAiStatusLine(s: LocalAiStatus | null, busy: "starting" | "stopping" | null): string {
  if (busy === "starting") return "Local AI: starting…";
  if (busy === "stopping") return "Local AI: stopping…";
  if (!s || !s.installed) return "Local AI: not installed in DreamCatcher";
  return s.running
    ? "Local AI: running (stops when you close DreamCatcher)"
    : "Local AI: stopped";
}

/** Whether DreamCatcher should start its own local AI right now on launch. */
export function shouldAutoStartLocalAi(opts: {
  installed: boolean;
  running: boolean;
  onlyWhileOpen: boolean;
  aiMode: "local" | "cloud" | "hybrid" | string;
}): boolean {
  return opts.installed && !opts.running && opts.onlyWhileOpen && opts.aiMode !== "cloud";
}
