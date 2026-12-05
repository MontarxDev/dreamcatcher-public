import { describe, expect, it } from "vitest";
import { resolveProvider } from "@/ai/resolveProvider";
import { DEFAULT_AI_SETTINGS, type CallAiInput } from "@/ai/types";

function input(tool: string, force?: CallAiInput["options"]): CallAiInput {
  return { tool, prompt: "hello", options: force };
}

describe("resolveProvider", () => {
  it("uses ollama in local mode", () => {
    expect(
      resolveProvider(
        { ...DEFAULT_AI_SETTINGS, mode: "local" },
        input("write"),
      ),
    ).toBe("ollama");
  });

  it("uses cloud provider in cloud mode for all tools", () => {
    expect(
      resolveProvider(
        { ...DEFAULT_AI_SETTINGS, mode: "cloud", cloudProvider: "openai" },
        input("write"),
      ),
    ).toBe("openai");
    expect(
      resolveProvider(
        { ...DEFAULT_AI_SETTINGS, mode: "cloud", cloudProvider: "openai" },
        input("chat"),
      ),
    ).toBe("openai");
  });

  it("hybrid keeps write on ollama by default when Ollama is up", () => {
    expect(
      resolveProvider(
        { ...DEFAULT_AI_SETTINGS, mode: "hybrid" },
        input("write"),
        { ollamaConnected: true, cloudKeyPresent: true },
      ),
    ).toBe("ollama");
  });

  it("hybrid keeps write on ollama when runtime is unknown (no false cloud route)", () => {
    expect(
      resolveProvider(
        { ...DEFAULT_AI_SETTINGS, mode: "hybrid" },
        input("write"),
      ),
    ).toBe("ollama");
  });

  it("hybrid routes visualize to cloud; draft/feedback stay local by default", () => {
    const settings = {
      ...DEFAULT_AI_SETTINGS,
      mode: "hybrid" as const,
      cloudProvider: "openai" as const,
    };
    expect(resolveProvider(settings, input("visualize"))).toBe("openai");
    expect(resolveProvider(settings, input("draft"))).toBe("ollama");
    expect(resolveProvider(settings, input("feedback"))).toBe("ollama");
  });

  it("hybrid respects per-tool cloud override", () => {
    expect(
      resolveProvider(
        {
          ...DEFAULT_AI_SETTINGS,
          mode: "hybrid",
          cloudProvider: "anthropic",
          hybridToolSource: {
            ...DEFAULT_AI_SETTINGS.hybridToolSource,
            write: "cloud",
            chat: "local",
          },
        },
        input("write"),
      ),
    ).toBe("anthropic");
    expect(
      resolveProvider(
        {
          ...DEFAULT_AI_SETTINGS,
          mode: "hybrid",
          cloudProvider: "anthropic",
          hybridToolSource: {
            ...DEFAULT_AI_SETTINGS.hybridToolSource,
            write: "cloud",
            chat: "local",
          },
        },
        input("chat"),
      ),
    ).toBe("ollama");
  });

  it("hybrid local-mapped tools fall back to cloud when Ollama is down and key present (Q1)", () => {
    const settings = {
      ...DEFAULT_AI_SETTINGS,
      mode: "hybrid" as const,
      cloudProvider: "openai" as const,
    };
    const runtime = { ollamaConnected: false, cloudKeyPresent: true };
    expect(resolveProvider(settings, input("write"), runtime)).toBe("openai");
    expect(resolveProvider(settings, input("rewrite"), runtime)).toBe("openai");
    expect(resolveProvider(settings, input("chat"), runtime)).toBe("openai");
    expect(resolveProvider(settings, input("describe"), runtime)).toBe("openai");
    expect(resolveProvider(settings, input("analyze"), runtime)).toBe("openai");
    expect(resolveProvider(settings, input("continuity"), runtime)).toBe(
      "openai",
    );
  });

  it("hybrid does not fall back to cloud when Ollama is down but no key", () => {
    expect(
      resolveProvider(
        { ...DEFAULT_AI_SETTINGS, mode: "hybrid", cloudProvider: "openai" },
        input("write"),
        { ollamaConnected: false, cloudKeyPresent: false },
      ),
    ).toBe("ollama");
  });

  it("hybrid cloud-mapped tools stay on cloud even when Ollama is up", () => {
    expect(
      resolveProvider(
        { ...DEFAULT_AI_SETTINGS, mode: "hybrid", cloudProvider: "grok" },
        input("visualize"),
        { ollamaConnected: true, cloudKeyPresent: true },
      ),
    ).toBe("grok");
    expect(
      resolveProvider(
        {
          ...DEFAULT_AI_SETTINGS,
          mode: "hybrid",
          cloudProvider: "grok",
          hybridToolSource: {
            ...DEFAULT_AI_SETTINGS.hybridToolSource,
            draft: "cloud",
          },
        },
        input("draft"),
        { ollamaConnected: true, cloudKeyPresent: true },
      ),
    ).toBe("grok");
  });

  it("local mode never reaches the cloud without the explicit opt-in", () => {
    expect(
      resolveProvider(
        { ...DEFAULT_AI_SETTINGS, mode: "local", cloudProvider: "openai" },
        input("write"),
        { ollamaConnected: false, cloudKeyPresent: true },
      ),
    ).toBe("ollama");
  });

  it("local mode falls back to cloud when Ollama is down, key present, and opted in", () => {
    expect(
      resolveProvider(
        { ...DEFAULT_AI_SETTINGS, mode: "local", cloudProvider: "openai", allowCloudFallback: true },
        input("write"),
        { ollamaConnected: false, cloudKeyPresent: true },
      ),
    ).toBe("openai");
  });

  it("local mode stays on ollama when Ollama is up even with a cloud key", () => {
    expect(
      resolveProvider(
        { ...DEFAULT_AI_SETTINGS, mode: "local", cloudProvider: "openai" },
        input("write"),
        { ollamaConnected: true, cloudKeyPresent: true },
      ),
    ).toBe("ollama");
  });

  it("honors forceProvider over mode and hybrid fallback", () => {
    expect(
      resolveProvider(
        { ...DEFAULT_AI_SETTINGS, mode: "cloud", cloudProvider: "openai" },
        input("write", { forceProvider: "ollama" }),
      ),
    ).toBe("ollama");
    expect(
      resolveProvider(
        { ...DEFAULT_AI_SETTINGS, mode: "hybrid", cloudProvider: "openai" },
        input("write", { forceProvider: "ollama" }),
        { ollamaConnected: false, cloudKeyPresent: true },
      ),
    ).toBe("ollama");
  });

  it("routes Gemini as a first-class cloud provider (Q12, no remap to grok)", () => {
    expect(
      resolveProvider(
        { ...DEFAULT_AI_SETTINGS, mode: "cloud", cloudProvider: "gemini" },
        input("write"),
      ),
    ).toBe("gemini");
    expect(
      resolveProvider(
        {
          ...DEFAULT_AI_SETTINGS,
          mode: "hybrid",
          cloudProvider: "gemini",
          hybridToolSource: {
            ...DEFAULT_AI_SETTINGS.hybridToolSource,
            write: "cloud",
          },
        },
        input("write"),
      ),
    ).toBe("gemini");
    expect(
      resolveProvider(
        { ...DEFAULT_AI_SETTINGS, mode: "hybrid", cloudProvider: "gemini" },
        input("write"),
        { ollamaConnected: false, cloudKeyPresent: true },
      ),
    ).toBe("gemini");
  });
});
