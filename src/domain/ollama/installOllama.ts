import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import type {
  OllamaCancelOutcome,
  OllamaDetectResult,
  OllamaEnsureOutcome,
  OllamaInstallOutcome,
  OllamaInstallPreview,
} from "./types";

export const OLLAMA_DOWNLOAD_URL = "https://ollama.com/download";

/** Secondary manual path only — not the guided installer. */
export const OLLAMA_LINUX_INSTALL_HINT =
  "curl -fsSL https://ollama.com/install.sh | sh";

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/**
 * Open the official Ollama download page (secondary / manual fallback).
 */
export async function openOllamaDownloadPage(): Promise<void> {
  try {
    await openUrl(OLLAMA_DOWNLOAD_URL);
  } catch {
    window.open(OLLAMA_DOWNLOAD_URL, "_blank", "noopener,noreferrer");
  }
}

/** Advanced/manual only — not primary UX. */
export async function copyLinuxInstallCommand(): Promise<void> {
  await navigator.clipboard.writeText(OLLAMA_LINUX_INSTALL_HINT);
}

export async function detectOllama(): Promise<OllamaDetectResult> {
  if (!isTauri()) {
    throw new Error("Ollama detect requires the desktop app");
  }
  return invoke<OllamaDetectResult>("ollama_detect");
}

export async function previewOllamaInstall(): Promise<OllamaInstallPreview> {
  if (!isTauri()) {
    throw new Error("Ollama install preview requires the desktop app");
  }
  return invoke<OllamaInstallPreview>("ollama_install_preview");
}

export async function startOllamaInstall(): Promise<OllamaInstallOutcome> {
  if (!isTauri()) {
    throw new Error("Ollama install requires the desktop app");
  }
  return invoke<OllamaInstallOutcome>("ollama_install_start");
}

export async function cancelOllamaInstall(): Promise<OllamaCancelOutcome> {
  if (!isTauri()) {
    return {
      ok: false,
      code: "unavailable",
      message: "Cancel requires the desktop app",
    };
  }
  return invoke<OllamaCancelOutcome>("ollama_install_cancel");
}

export async function ensureOllamaRunning(): Promise<OllamaEnsureOutcome> {
  if (!isTauri()) {
    throw new Error("Start Ollama requires the desktop app");
  }
  return invoke<OllamaEnsureOutcome>("ollama_ensure_running");
}

export function formatApproxBytes(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n >= 1_000_000_000) return `~${(n / 1_000_000_000).toFixed(1)} GB`;
  if (n >= 1_000_000) return `~${Math.round(n / 1_000_000)} MB`;
  return `~${Math.round(n / 1000)} KB`;
}

/** Pure helper: whether cancel should be offered for this phase. */
export function canCancelInstallPhase(phase: string | null | undefined): boolean {
  if (!phase) return true;
  return phase === "preparing" || phase === "downloading";
}
