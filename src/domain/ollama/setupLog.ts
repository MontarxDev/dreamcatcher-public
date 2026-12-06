import { invoke } from "@tauri-apps/api/core";
import { isTauri } from "@/lib/tauri";

/** Append lines to ~/.local/share/DreamCatcher/logs/ollama-setup.log. Returns log path. */
export async function appendOllamaSetupLog(lines: string[]): Promise<string> {
  if (!isTauri()) {
    return "~/.local/share/DreamCatcher/logs/ollama-setup.log";
  }
  return invoke<string>("ollama_append_log", { args: { lines } });
}

export const OLLAMA_SETUP_LOG_HINT =
  "~/.local/share/DreamCatcher/logs/ollama-setup.log";
