/** @vitest-environment happy-dom */
import { beforeEach, describe, expect, it, vi } from "vitest";

const invoke = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({ invoke: (...a: unknown[]) => invoke(...a) }));

import { bootLocalAi, useLocalAiStore } from "@/stores/localAiStore";
import { effectiveOllamaBaseUrl, useSettingsStore } from "@/stores/settingsStore";
import { getAiSettings } from "@/ai/router";

const stopped = {
  installed: true,
  running: false,
  baseUrl: null,
  pid: null,
  modelsDir: null,
  installDir: "/x/local-ai/ollama",
  version: "v0.40.17",
  message: "Local AI: stopped",
};
const running = { ...stopped, running: true, baseUrl: "http://127.0.0.1:40123", pid: 4242, modelsDir: "/home/u/.ollama/models" };

describe("DreamCatcher's own local AI store", () => {
  beforeEach(() => {
    invoke.mockReset();
    (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {};
    useLocalAiStore.setState({ status: null, busy: null, error: null });
    useSettingsStore.setState({ ollamaBaseUrl: "http://127.0.0.1:11434", ollamaModelsDir: "" });
    useSettingsStore.getState().setManagedOllamaUrl(null);
  });

  it("points the AI at the private port while running and back when stopped", async () => {
    invoke.mockImplementation(async (cmd: string) => (cmd === "local_ai_start" ? running : stopped));
    expect(await useLocalAiStore.getState().start()).toBe(true);
    expect(effectiveOllamaBaseUrl(useSettingsStore.getState())).toBe("http://127.0.0.1:40123");
    expect(getAiSettings().ollamaBaseUrl).toBe("http://127.0.0.1:40123");
    // The writer's own setting is untouched (never persisted over).
    expect(useSettingsStore.getState().ollamaBaseUrl).toBe("http://127.0.0.1:11434");

    await useLocalAiStore.getState().stop();
    expect(getAiSettings().ollamaBaseUrl).toBe("http://127.0.0.1:11434");
  });

  it("passes the chosen models folder so existing models are reused", async () => {
    useSettingsStore.setState({ ollamaModelsDir: "/data/ollama-models" });
    invoke.mockResolvedValue(running);
    await useLocalAiStore.getState().start();
    expect(invoke).toHaveBeenCalledWith("local_ai_start", { args: { modelsDir: "/data/ollama-models" } });
  });

  it("shows the plain error when it can't start", async () => {
    invoke.mockImplementation(async (cmd: string) => {
      if (cmd === "local_ai_start") throw new Error("The local AI did not answer within 30 seconds");
      return stopped;
    });
    expect(await useLocalAiStore.getState().start()).toBe(false);
    expect(useLocalAiStore.getState().error).toMatch(/did not answer/);
    expect(effectiveOllamaBaseUrl(useSettingsStore.getState())).toBe("http://127.0.0.1:11434");
  });

  it("boot starts it only when installed and the setting is on", async () => {
    invoke.mockImplementation(async (cmd: string) => (cmd === "local_ai_start" ? running : stopped));
    const started = vi.fn();
    await bootLocalAi("local", false, started);
    expect(invoke).not.toHaveBeenCalledWith("local_ai_start", expect.anything());
    await bootLocalAi("cloud", true, started);
    expect(invoke).not.toHaveBeenCalledWith("local_ai_start", expect.anything());
    await bootLocalAi("local", true, started);
    expect(invoke).toHaveBeenCalledWith("local_ai_start", expect.anything());
    expect(started).toHaveBeenCalledTimes(1);
  });

  it("the setting defaults to on", () => {
    expect(useSettingsStore.getInitialState().localAiOnlyWhileOpen).toBe(true);
  });

  it("rejects a non-loopback managed URL", () => {
    useSettingsStore.getState().setManagedOllamaUrl("http://192.168.1.9:11434");
    expect(useSettingsStore.getState().managedOllamaUrl).toBeNull();
  });
});
