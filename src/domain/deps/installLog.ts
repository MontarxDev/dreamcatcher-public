import { invoke } from "@tauri-apps/api/core";

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/** Append diagnostic lines to ~/.local/share/DreamCatcher/logs/deps-install.log */
export async function depsAppendLog(lines: string[]): Promise<string | null> {
  if (lines.length === 0) return null;
  console.info("[deps]", ...lines);
  if (!isTauri()) return null;
  try {
    return await invoke<string>("deps_append_log", { args: { lines } });
  } catch (err) {
    console.warn("[deps] failed to append log file", err);
    return null;
  }
}

export function formatErrDetails(err: unknown): string[] {
  if (err instanceof Error) {
    const lines = [
      `name=${err.name}`,
      `message=${err.message}`,
    ];
    if (err.stack) lines.push(`stack=${err.stack}`);
    const looksHtml =
      /JSON Parse|Unrecognized token\s*'<'|Unexpected token\s*</i.test(
        err.message,
      );
    if (looksHtml) lines.push("hint=response_looked_like_html");
    return lines;
  }
  return [`error=${String(err)}`];
}

export const DEPS_LOG_PATH_HINT =
  "~/.local/share/DreamCatcher/logs/deps-install.log";
