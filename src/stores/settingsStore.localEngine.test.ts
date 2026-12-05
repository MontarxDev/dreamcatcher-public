/** @vitest-environment happy-dom */
import { describe, expect, it } from "vitest";
import { formatAiStatusLabel } from "@/ai/connectionStatus";
import { useSettingsStore } from "@/stores/settingsStore";

describe("local engine settings", () => {
  it("defaults to Ollama and LM Studio's standard address", () => {
    const s = useSettingsStore.getState();
    expect(s.localEngine).toBe("ollama");
    expect(s.lmstudioBaseUrl).toBe("http://127.0.0.1:1234/v1");
  });

  it("LM Studio address stays on this computer", () => {
    const s = useSettingsStore.getState();
    s.setLmstudioBaseUrl("https://evil.example/v1");
    expect(useSettingsStore.getState().lmstudioBaseUrl).toBe("http://127.0.0.1:1234/v1");
    s.setLmstudioBaseUrl("http://localhost:4321/v1");
    expect(useSettingsStore.getState().lmstudioBaseUrl).toBe("http://localhost:4321/v1");
    s.setLmstudioBaseUrl("");
  });

  it("persists the engine and model, never a key", () => {
    useSettingsStore.getState().setLocalEngine("lmstudio");
    useSettingsStore.getState().setLmstudioModel("gemma-4-12b-it-qat");
    const saved = JSON.parse(localStorage.getItem("dreamcatcher.settings") ?? "{}").state ?? {};
    expect(saved.localEngine).toBe("lmstudio");
    expect(saved.lmstudioModel).toBe("gemma-4-12b-it-qat");
    expect(JSON.stringify(saved)).not.toMatch(/apiKey|xai-/i);
    useSettingsStore.getState().setLocalEngine("ollama");
  });

  it("persists the writer's models folders (Linux and Windows paths)", () => {
    useSettingsStore.getState().setLmstudioModelsDir("  D:\\AI\\lmstudio-models ");
    useSettingsStore.getState().setOllamaModelsDir("/data/ollama/models");
    const saved = JSON.parse(localStorage.getItem("dreamcatcher.settings") ?? "{}").state ?? {};
    expect(saved.lmstudioModelsDir).toBe("D:\\AI\\lmstudio-models");
    expect(saved.ollamaModelsDir).toBe("/data/ollama/models");
    useSettingsStore.getState().setLmstudioModelsDir("");
    useSettingsStore.getState().setOllamaModelsDir("");
    expect(useSettingsStore.getState().lmstudioModelsDir).toBe("");
  });

  it("status label names LM Studio when it is the engine", () => {
    const base = { mode: "local" as const, cloudProvider: "grok" as const, cloudKeyPresent: false };
    expect(formatAiStatusLabel({ ...base, ollamaConnected: false, localEngine: "lmstudio" }).pill).toBe(
      "LM Studio offline",
    );
    expect(formatAiStatusLabel({ ...base, ollamaConnected: true, localEngine: "lmstudio" }).pill).toBe(
      "Local Mode · LM Studio connected",
    );
    expect(formatAiStatusLabel({ ...base, ollamaConnected: false }).pill).toBe("Ollama offline");
  });
});
