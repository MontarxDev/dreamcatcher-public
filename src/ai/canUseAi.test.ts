import { useSettingsStore } from "@/stores/settingsStore";
import { describe, expect, it } from "vitest";
import { canUseAi } from "@/ai/canUseAi";

describe("canUseAi", () => {
  it("allows local mode when Ollama is connected", () => {
    expect(
      canUseAi({
        ollamaConnected: true,
        aiMode: "local",
        cloudKeyPresent: false,
      }),
    ).toBe(true);
  });

  it("local mode with a key but no opt-in stays blocked (privacy); opted in → allowed", () => {
    useSettingsStore.setState({ allowCloudFallback: false });
    expect(
      canUseAi({ ollamaConnected: false, aiMode: "local", cloudKeyPresent: true }),
    ).toBe(false);
    useSettingsStore.setState({ allowCloudFallback: true });
    expect(
      canUseAi({
        ollamaConnected: false,
        aiMode: "local",
        cloudKeyPresent: true,
      }),
    ).toBe(true);
    useSettingsStore.setState({ allowCloudFallback: false });
  });

  it("blocks local mode when Ollama is down and no cloud key", () => {
    expect(
      canUseAi({
        ollamaConnected: false,
        aiMode: "local",
        cloudKeyPresent: false,
      }),
    ).toBe(false);
  });

  it("allows cloud mode only when API key is present", () => {
    expect(
      canUseAi({
        ollamaConnected: false,
        aiMode: "cloud",
        cloudKeyPresent: true,
      }),
    ).toBe(true);
    expect(
      canUseAi({
        ollamaConnected: true,
        aiMode: "cloud",
        cloudKeyPresent: false,
      }),
    ).toBe(false);
  });

  it("allows hybrid when Ollama is up even without a cloud key", () => {
    expect(
      canUseAi({
        ollamaConnected: true,
        aiMode: "hybrid",
        cloudKeyPresent: false,
      }),
    ).toBe(true);
  });

  it("allows hybrid when Ollama is down but cloud key is present", () => {
    expect(
      canUseAi({
        ollamaConnected: false,
        aiMode: "hybrid",
        cloudKeyPresent: true,
      }),
    ).toBe(true);
  });

  it("blocks hybrid when neither Ollama nor cloud key is available", () => {
    expect(
      canUseAi({
        ollamaConnected: false,
        aiMode: "hybrid",
        cloudKeyPresent: false,
      }),
    ).toBe(false);
  });

  it("never shows ready when Ollama down and no key", () => {
    for (const aiMode of ["local", "hybrid"] as const) {
      expect(
        canUseAi({
          ollamaConnected: false,
          aiMode,
          cloudKeyPresent: false,
        }),
      ).toBe(false);
    }
  });
});
