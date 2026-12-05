import { invoke } from "@tauri-apps/api/core";

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/** Append lines to ~/.local/share/DreamCatcher/logs/ollama-setup.log. Returns log path. */
export async function appendOllamaSetupLog(lines: string[]): Promise<string> {
  if (!isTauri()) {
    return "~/.local/share/DreamCatcher/logs/ollama-setup.log";
  }
  return invoke<string>("ollama_append_log", { args: { lines } });
}

export const OLLAMA_SETUP_LOG_HINT =
  "~/.local/share/DreamCatcher/logs/ollama-setup.log";
