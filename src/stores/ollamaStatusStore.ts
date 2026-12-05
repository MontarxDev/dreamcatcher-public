import { create } from "zustand";
import { checkLocalHealth, localEngineOf, localModelFor } from "@/ai/localEngine";
import { getAiSettings } from "@/ai/router";
import { useSettingsStore } from "@/stores/settingsStore";

/**
 * Status of the LOCAL AI engine the writer picked (Ollama by default, or
 * LM Studio). The name is historical; every readiness check reads it.
 */
type OllamaStatusState = {
  connected: boolean;
  checking: boolean;
  models: string[];
  error?: string;
  lastCheckedAt?: string;
  refresh: () => Promise<void>;
};

export const useOllamaStatusStore = create<OllamaStatusState>((set) => ({
  connected: false,
  checking: false,
  models: [],
  refresh: async () => {
    set({ checking: true });
    const settings = getAiSettings();
    const health = await checkLocalHealth(settings);
    set({
      checking: false,
      connected: health.ok,
      models: health.models,
      error: health.error,
      lastCheckedAt: new Date().toISOString(),
    });
    if (health.ok && health.models.length > 0) {
      const store = useSettingsStore.getState();
      const lmstudio = localEngineOf(settings) === "lmstudio";
      const saved = lmstudio ? store.lmstudioModel : store.ollamaModel;
      const chosen = localModelFor(settings, health.models);
      if (chosen && chosen !== saved) {
        if (lmstudio) store.setLmstudioModel(chosen);
        else store.setOllamaModel(chosen);
      }
    }
  },
}));
