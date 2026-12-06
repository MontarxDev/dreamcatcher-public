import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { isTauri } from "@/lib/tauri";
import type { OllamaSetupProgressEvent } from "./types";

export const OLLAMA_SETUP_PROGRESS_EVENT = "ollama-setup-progress";

/** Subscribe to install progress events. No-op outside Tauri. */
export async function listenOllamaSetupProgress(
  onEvent: (ev: OllamaSetupProgressEvent) => void,
): Promise<UnlistenFn> {
  if (!isTauri()) {
    return () => {};
  }
  return listen<OllamaSetupProgressEvent>(OLLAMA_SETUP_PROGRESS_EVENT, (e) => {
    onEvent(e.payload);
  });
}
