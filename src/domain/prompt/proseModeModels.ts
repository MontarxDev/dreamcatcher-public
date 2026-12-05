import type { ProseModeId } from "@/stores/writeSettings";

/**
 * Preferred **local Ollama** model tags per prose craft mode (if installed).
 * Used only when `proseModeAutoModel` is on — never switches cloud SKUs or
 * pretends a hosted model suite is selected. Cloud routing stays AI mode /
 * hybrid tool map via resolveProvider.
 */
export const PROSE_MODE_PREFERRED_MODELS: Record<ProseModeId, string[]> = {
  "muse-1.5": ["llama3.1:8b", "gemma2:9b", "mistral:7b", "llama3.2:3b"],
  "claude-sonnet-4.5": ["llama3.1:8b", "mistral:7b", "qwen2.5:14b", "llama3.2:3b"],
  "gpt-4o": ["llama3.2:3b", "phi3:mini", "mistral:7b", "llama3.2:1b"],
  experimental: ["gemma2:9b", "qwen2.5:14b", "llama3.1:8b", "mistral:7b"],
};

/** Pick first preferred model that is installed (substring match). */
export function pickInstalledModelForProseMode(
  proseMode: ProseModeId,
  installed: string[],
): string | null {
  const prefs = PROSE_MODE_PREFERRED_MODELS[proseMode] ?? [];
  for (const pref of prefs) {
    const hit = installed.find(
      (m) => m === pref || m.startsWith(pref.split(":")[0] + ":") || m.includes(pref),
    );
    if (hit) return hit;
  }
  return null;
}
