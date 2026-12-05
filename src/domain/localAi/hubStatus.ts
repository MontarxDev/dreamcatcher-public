import type { LocalEngine } from "@/ai/types";

/** What the AI setup hub says about each local app. */
export type EngineState = "running" | "installed" | "missing";

export function ollamaState(o: { binaryPath?: string | null } | null, healthOk: boolean): EngineState {
  if (healthOk) return "running";
  return o?.binaryPath ? "installed" : "missing";
}

export type LmStudioDetect = {
  cliPath: string | null;
  installed: boolean;
  /** The LM Studio app (AppImage on Linux, .exe on Windows), when found. */
  appPath?: string | null;
  /** Models folder chosen inside LM Studio's own settings, if any. */
  customFolder?: string | null;
  modelDirs: string[];
  diskModels: Array<{ id: string; file: string; sizeBytes: number }>;
};

export function lmStudioState(d: LmStudioDetect | null, healthOk: boolean): EngineState {
  if (healthOk) return "running";
  return d && (d.installed || d.cliPath || d.diskModels.length > 0) ? "installed" : "missing";
}

export type ModelPick = { engine: LocalEngine; model: string };

export function encodePick(p: ModelPick): string {
  return `${p.engine}::${p.model}`;
}

export function decodePick(v: string): ModelPick | null {
  const i = v.indexOf("::");
  if (i < 0) return null;
  const engine = v.slice(0, i);
  const model = v.slice(i + 2).trim();
  if ((engine !== "ollama" && engine !== "lmstudio") || !model) return null;
  return { engine, model };
}

/** Plain-language help for starting LM Studio's local server. */
export function lmStudioStartSteps(cliPath: string | null): string[] {
  return [
    "Open LM Studio.",
    "Click the Developer tab on the left side.",
    "Switch the server on with the “Status” toggle at the top. Leave the port at 1234.",
    cliPath
      ? `Or type this in a terminal: ${cliPath} server start`
      : "Or, in a terminal: lms server start",
    "Then press “Check again” here.",
  ];
}

export const LMSTUDIO_DOWNLOAD_URL = "https://lmstudio.ai/download";

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/** Ollama models read straight from its models folder (works with Ollama closed or not installed). */
export type OllamaDiskScan = {
  modelDirs: string[];
  models: Array<{ id: string; folder: string }>;
};

/** "Found 1 model in /home/me/.lmstudio/models" (or where it looked when nothing is there). */
export function foundModelsLine(count: number, dirs: string[]): string {
  if (dirs.length === 0) return "No models folder found yet.";
  const where = dirs.join(" and ");
  return `Found ${count} model${count === 1 ? "" : "s"} in ${where}`;
}

/** Empty string means "use the usual places". */
function dirArg(modelsDir?: string): { modelsDir: string | null } {
  const v = (modelsDir ?? "").trim();
  return { modelsDir: v ? v : null };
}

/**
 * LM Studio on this PC (desktop app only; null in the browser preview).
 * Reads LM Studio's own settings for a custom models folder, then the usual
 * Linux / Windows places; `modelsDir` is the writer's own override.
 */
export async function detectLmStudio(modelsDir?: string): Promise<LmStudioDetect | null> {
  if (!isTauri()) return null;
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<LmStudioDetect>("lmstudio_detect", dirArg(modelsDir));
}

/** Ollama models on disk (OLLAMA_MODELS, ~/.ollama/models, …). Desktop app only. */
export async function scanOllamaDisk(modelsDir?: string): Promise<OllamaDiskScan | null> {
  if (!isTauri()) return null;
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<OllamaDiskScan>("ollama_disk_models_scan", dirArg(modelsDir));
}

/** Opens the LM Studio app itself (AppImage / .exe). Desktop app only. */
export async function openLmStudioApp(): Promise<{ ok: boolean; message: string }> {
  if (!isTauri()) return { ok: false, message: "Opening LM Studio needs the desktop app." };
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<{ ok: boolean; message: string }>("lmstudio_open_app");
}

/** Folder chooser (zenity / kdialog). null when cancelled or unavailable. */
export async function pickModelsFolder(): Promise<string | null> {
  if (!isTauri()) return null;
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<string | null>("backup_pick_directory");
}

/** Runs LM Studio's own `lms server start`. Desktop app only. */
export async function startLmStudioServer(): Promise<{ ok: boolean; message: string }> {
  if (!isTauri()) return { ok: false, message: "Starting LM Studio needs the desktop app." };
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<{ ok: boolean; message: string }>("lmstudio_start_server");
}

export async function openLmStudioDownloadPage(): Promise<void> {
  try {
    const { openUrl } = await import("@tauri-apps/plugin-opener");
    await openUrl(LMSTUDIO_DOWNLOAD_URL);
  } catch {
    window.open(LMSTUDIO_DOWNLOAD_URL, "_blank", "noopener,noreferrer");
  }
}
