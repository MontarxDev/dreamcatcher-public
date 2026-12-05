import { create } from "zustand";
import {
  getLocalAiStatus,
  shouldAutoStartLocalAi,
  startLocalAi,
  stopLocalAi,
  type LocalAiStatus,
} from "@/domain/ollama/localAi";
import { useSettingsStore } from "@/stores/settingsStore";

type LocalAiState = {
  status: LocalAiStatus | null;
  busy: "starting" | "stopping" | null;
  error: string | null;
  refresh: () => Promise<LocalAiStatus | null>;
  start: () => Promise<boolean>;
  stop: () => Promise<void>;
};

/** Point the AI router at DreamCatcher's private server while it runs. */
function syncManagedUrl(s: LocalAiStatus | null) {
  const url = s?.running && s.baseUrl ? s.baseUrl : null;
  const settings = useSettingsStore.getState();
  if (settings.managedOllamaUrl !== url) settings.setManagedOllamaUrl(url);
}

export const useLocalAiStore = create<LocalAiState>((set, get) => ({
  status: null,
  busy: null,
  error: null,
  refresh: async () => {
    try {
      const status = await getLocalAiStatus();
      set({ status });
      syncManagedUrl(status);
      return status;
    } catch (err) {
      set({ error: err instanceof Error ? err.message : String(err) });
      return null;
    }
  },
  start: async () => {
    if (get().busy) return false;
    set({ busy: "starting", error: null });
    try {
      const status = await startLocalAi(useSettingsStore.getState().ollamaModelsDir);
      set({ status, busy: null });
      syncManagedUrl(status);
      return status.running;
    } catch (err) {
      set({ busy: null, error: err instanceof Error ? err.message : String(err) });
      await get().refresh();
      return false;
    }
  },
  stop: async () => {
    if (get().busy) return;
    set({ busy: "stopping", error: null });
    try {
      const status = await stopLocalAi();
      set({ status, busy: null });
      syncManagedUrl(status);
    } catch (err) {
      set({ busy: null, error: err instanceof Error ? err.message : String(err) });
    }
  },
}));

/**
 * On launch (and when the AI mode or the setting changes): start DreamCatcher's
 * own local AI if it is installed, the setting is on, and local AI is in use.
 */
export async function bootLocalAi(
  aiMode: string,
  onlyWhileOpen: boolean,
  onStarted?: () => void | Promise<void>,
): Promise<void> {
  const store = useLocalAiStore.getState();
  const status = await store.refresh();
  if (
    status &&
    shouldAutoStartLocalAi({
      installed: status.installed,
      running: status.running,
      onlyWhileOpen,
      aiMode,
    })
  ) {
    if (await store.start()) await onStarted?.();
  }
}
