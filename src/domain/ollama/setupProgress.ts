import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { OllamaSetupProgressEvent } from "./types";

export const OLLAMA_SETUP_PROGRESS_EVENT = "ollama-setup-progress";

function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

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
