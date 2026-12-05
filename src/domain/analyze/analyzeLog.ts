import { invoke } from "@tauri-apps/api/core";

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/** Append diagnostic lines to ~/.local/share/DreamCatcher/logs/analyze-story.log */
export async function analyzeAppendLog(
  lines: string[],
): Promise<string | null> {
  if (lines.length === 0) return null;
  console.info("[analyze]", ...lines);
  if (!isTauri()) return null;
  try {
    return await invoke<string>("analyze_append_log", { args: { lines } });
  } catch (err) {
    console.warn("[analyze] failed to append log file", err);
    return null;
  }
}

export const ANALYZE_LOG_PATH_HINT =
  "~/.local/share/DreamCatcher/logs/analyze-story.log";
