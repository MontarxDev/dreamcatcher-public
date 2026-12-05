import { beforeEach, describe, expect, it, vi } from "vitest";

const hasSecretKeyMock = vi.fn();
const getSecretKeyMock = vi.fn();
const isTauriMock = vi.fn();
const grokChatMock = vi.fn();
const anthropicChatMock = vi.fn();
const geminiChatMock = vi.fn();
const openaiCompatChatMock = vi.fn();
const ollamaChatMock = vi.fn();
const imagineWithGrokMock = vi.fn();
const imagineWithOpenAIMock = vi.fn();

vi.mock("@/ai/secrets", () => ({
  hasSecretKey: (...args: unknown[]) => hasSecretKeyMock(...args),
  getSecretKey: (...args: unknown[]) => getSecretKeyMock(...args),
}));

vi.mock("@/ai/proxyClient", () => ({
  isTauri: () => isTauriMock(),
}));

vi.mock("@/ai/grok", () => ({
  grokChat: (...args: unknown[]) => grokChatMock(...args),
}));

vi.mock("@/ai/anthropic", () => ({
  anthropicChat: (...args: unknown[]) => anthropicChatMock(...args),
}));

vi.mock("@/ai/gemini", () => ({
  geminiChat: (...args: unknown[]) => geminiChatMock(...args),
}));

vi.mock("@/ai/openaiCompat", () => ({
  openaiCompatChat: (...args: unknown[]) => openaiCompatChatMock(...args),
}));

vi.mock("@/ai/ollama", () => ({
  ollamaChat: (...args: unknown[]) => ollamaChatMock(...args),
}));

vi.mock("@/ai/imagine", () => ({
  imagineWithGrok: (...args: unknown[]) => imagineWithGrokMock(...args),
}));

vi.mock("@/ai/openaiImages", () => ({
  imagineWithOpenAI: (...args: unknown[]) => imagineWithOpenAIMock(...args),
}));

import {
  __resetBackgroundModelMemoryForTests,
  callAI,
  setAiSettings,
} from "@/ai/router";
import {
  DEFAULT_AI_SETTINGS,
  VisualizeNeedsGrokError,
  type AiProviderId,
  type CallAiInput,
} from "@/ai/types";

function input(
  tool: string,
  forceProvider: AiProviderId,
  overrides?: CallAiInput["options"],
): CallAiInput {
  return {
    tool,
    prompt: "hello",
    options: { forceProvider, ...overrides },
  };
}

describe("router (hasSecretKey-based presence checks, no getSecretKey in Tauri path)", () => {
  beforeEach(() => {
    hasSecretKeyMock.mockReset();
    getSecretKeyMock.mockReset();
    isTauriMock.mockReset().mockReturnValue(true);
    grokChatMock.mockReset().mockResolvedValue({ kind: "text", text: "grok" });
    anthropicChatMock
      .mockReset()
      .mockResolvedValue({ kind: "text", text: "anthropic" });
    geminiChatMock
      .mockReset()
      .mockResolvedValue({ kind: "text", text: "gemini" });
    openaiCompatChatMock
      .mockReset()
      .mockResolvedValue({ kind: "text", text: "openai-compat" });
    ollamaChatMock.mockReset().mockResolvedValue({ kind: "text", text: "ollama" });
    imagineWithGrokMock
      .mockReset()
      .mockResolvedValue({ kind: "image", urlOrPath: "data:image/png;x" });
    imagineWithOpenAIMock
      .mockReset()
      .mockResolvedValue({ kind: "image", urlOrPath: "data:image/png;y" });
    setAiSettings({ ...DEFAULT_AI_SETTINGS, mode: "cloud" });
  });

  it("grok: calls grokChat (via hasSecretKey, never getSecretKey) when key present", async () => {
    hasSecretKeyMock.mockResolvedValue(true);
    const result = await callAI(input("chat", "grok"));
    expect(result).toEqual({ kind: "text", text: "grok" });
    expect(hasSecretKeyMock).toHaveBeenCalledWith("grok");
    expect(getSecretKeyMock).not.toHaveBeenCalled();
    expect(grokChatMock).toHaveBeenCalledWith(
      DEFAULT_AI_SETTINGS.grokModel,
      expect.objectContaining({ tool: "chat" }),
    );
  });

  it("grok: throws a friendly error in cloud mode when key absent", async () => {
    hasSecretKeyMock.mockResolvedValue(false);
    await expect(callAI(input("chat", "grok"))).rejects.toThrow(
      /No Grok API key/,
    );
    expect(grokChatMock).not.toHaveBeenCalled();
  });

  it("grok: fails loud in hybrid mode when key absent (no silent Ollama)", async () => {
    setAiSettings({ mode: "hybrid" });
    hasSecretKeyMock.mockResolvedValue(false);
    await expect(callAI(input("chat", "grok"))).rejects.toMatchObject({
      name: "MissingCloudKeyError",
    });
    expect(ollamaChatMock).not.toHaveBeenCalled();
    expect(grokChatMock).not.toHaveBeenCalled();
  });

  it("anthropic: checks hasSecretKey('anthropic') and calls anthropicChat", async () => {
    hasSecretKeyMock.mockResolvedValue(true);
    const result = await callAI(input("chat", "anthropic"));
    expect(result).toEqual({ kind: "text", text: "anthropic" });
    expect(hasSecretKeyMock).toHaveBeenCalledWith("anthropic");
    expect(getSecretKeyMock).not.toHaveBeenCalled();
  });

  it("gemini: checks hasSecretKey('gemini') and calls geminiChat", async () => {
    hasSecretKeyMock.mockResolvedValue(true);
    const result = await callAI(input("chat", "gemini"));
    expect(result).toEqual({ kind: "text", text: "gemini" });
    expect(hasSecretKeyMock).toHaveBeenCalledWith("gemini");
    expect(getSecretKeyMock).not.toHaveBeenCalled();
  });

  it("openai (Tauri): never puts the API key in the config passed to openaiCompatChat", async () => {
    isTauriMock.mockReturnValue(true);
    hasSecretKeyMock.mockResolvedValue(true);
    const result = await callAI(input("chat", "openai"));
    expect(result).toEqual({ kind: "text", text: "openai-compat" });
    expect(hasSecretKeyMock).toHaveBeenCalledWith("openai");
    expect(getSecretKeyMock).not.toHaveBeenCalled();
    expect(openaiCompatChatMock).toHaveBeenCalledWith(
      expect.objectContaining({ apiKey: "", provider: "openai" }),
      expect.objectContaining({ tool: "chat" }),
    );
  });

  it("custom (Tauri): routes through openaiCompatChat with provider 'custom' and no key", async () => {
    isTauriMock.mockReturnValue(true);
    hasSecretKeyMock.mockResolvedValue(true);
    setAiSettings({
      customBaseUrl: "https://example.test/v1",
      customBaseUrlAllowlist: ["example.test"],
    });
    await callAI(input("chat", "custom"));
    expect(hasSecretKeyMock).toHaveBeenCalledWith("custom");
    expect(getSecretKeyMock).not.toHaveBeenCalled();
    expect(openaiCompatChatMock).toHaveBeenCalledWith(
      expect.objectContaining({
        apiKey: "",
        provider: "custom",
        baseUrl: "https://example.test/v1",
        allowedExtraHosts: ["example.test"],
      }),
      expect.anything(),
    );
  });

  it("openai (browser/Vite fallback): reads the key via getSecretKey when !isTauri", async () => {
    isTauriMock.mockReturnValue(false);
    hasSecretKeyMock.mockResolvedValue(true);
    getSecretKeyMock.mockResolvedValue("sk-test-key");
    await callAI(input("chat", "openai"));
    expect(getSecretKeyMock).toHaveBeenCalledWith("openai");
    expect(openaiCompatChatMock).toHaveBeenCalledWith(
      expect.objectContaining({ apiKey: "sk-test-key", provider: "openai" }),
      expect.anything(),
    );
  });

  it("openai/custom: throws in cloud mode when key absent", async () => {
    hasSecretKeyMock.mockResolvedValue(false);
    await expect(callAI(input("chat", "openai"))).rejects.toThrow(
      /No OpenAI API key/,
    );
    expect(openaiCompatChatMock).not.toHaveBeenCalled();
  });

  describe("visualize", () => {
    it("grok: throws VisualizeNeedsGrokError when no key (checked via hasSecretKey)", async () => {
      hasSecretKeyMock.mockResolvedValue(false);
      await expect(
        callAI(input("visualize", "grok")),
      ).rejects.toBeInstanceOf(VisualizeNeedsGrokError);
      expect(hasSecretKeyMock).toHaveBeenCalledWith("grok");
      expect(getSecretKeyMock).not.toHaveBeenCalled();
      expect(imagineWithGrokMock).not.toHaveBeenCalled();
    });

    it("grok: calls imagineWithGrok when key present", async () => {
      hasSecretKeyMock.mockResolvedValue(true);
      const result = await callAI(input("visualize", "grok"));
      expect(result).toEqual({ kind: "image", urlOrPath: "data:image/png;x" });
      expect(imagineWithGrokMock).toHaveBeenCalled();
    });

    it("openai: throws a friendly error when no key (checked via hasSecretKey)", async () => {
      hasSecretKeyMock.mockResolvedValue(false);
      await expect(callAI(input("visualize", "openai"))).rejects.toThrow(
        /needs an OpenAI API key/,
      );
      expect(hasSecretKeyMock).toHaveBeenCalledWith("openai");
      expect(getSecretKeyMock).not.toHaveBeenCalled();
    });

    it("openai: calls imagineWithOpenAI when key present", async () => {
      hasSecretKeyMock.mockResolvedValue(true);
      const result = await callAI(input("visualize", "openai"));
      expect(result).toEqual({ kind: "image", urlOrPath: "data:image/png;y" });
      expect(imagineWithOpenAIMock).toHaveBeenCalled();
    });
  });
});

describe("MissingCloudKeyError (fail loud, P1-2)", () => {
  const CLOUD_PROVIDERS: AiProviderId[] = [
    "grok",
    "anthropic",
    "gemini",
    "openai",
    "custom",
  ];

  function hybridCloudMappedSettings(provider: AiProviderId) {
    return {
      ...DEFAULT_AI_SETTINGS,
      mode: "hybrid" as const,
      cloudProvider: provider,
      hybridToolSource: {
        ...DEFAULT_AI_SETTINGS.hybridToolSource,
        write: "cloud" as const,
      },
    };
  }

  beforeEach(() => {
    hasSecretKeyMock.mockReset();
    getSecretKeyMock.mockReset();
    isTauriMock.mockReturnValue(true);
    grokChatMock.mockReset();
    anthropicChatMock.mockReset();
    geminiChatMock.mockReset();
    openaiCompatChatMock.mockReset();
    ollamaChatMock.mockReset();
    setAiSettings(DEFAULT_AI_SETTINGS);
  });

  it.each(CLOUD_PROVIDERS)(
    "hybrid cloud-mapped write with missing %s key throws MissingCloudKeyError (no silent Ollama)",
    async (provider) => {
      setAiSettings(hybridCloudMappedSettings(provider));
      hasSecretKeyMock.mockResolvedValue(false);
      ollamaChatMock.mockResolvedValue({ kind: "text", text: "should-not-run" });

      await expect(callAI({ tool: "write", prompt: "hello" })).rejects.toMatchObject({
        name: "MissingCloudKeyError",
      });
      expect(ollamaChatMock).not.toHaveBeenCalled();
      expect(getSecretKeyMock).not.toHaveBeenCalled();
    },
  );

  it("hybrid still falls back to Ollama after a genuine cloud runtime failure", async () => {
    setAiSettings(hybridCloudMappedSettings("grok"));
    hasSecretKeyMock.mockResolvedValue(true);
    grokChatMock.mockRejectedValue(new Error("network down"));
    ollamaChatMock.mockResolvedValue({ kind: "text", text: "local fallback" });

    const result = await callAI({ tool: "write", prompt: "hello" });
    expect(result).toEqual({ kind: "text", text: "local fallback" });
    expect(ollamaChatMock).toHaveBeenCalledTimes(1);
  });
});

describe("background model for quiet Bible sync (item 5)", () => {
  beforeEach(() => {
    __resetBackgroundModelMemoryForTests();
    hasSecretKeyMock.mockReset().mockResolvedValue(true);
    getSecretKeyMock.mockReset();
    isTauriMock.mockReset().mockReturnValue(true);
    grokChatMock.mockReset().mockResolvedValue({ kind: "text", text: "grok" });
    anthropicChatMock.mockReset().mockResolvedValue({ kind: "text", text: "a" });
    openaiCompatChatMock.mockReset().mockResolvedValue({ kind: "text", text: "o" });
    ollamaChatMock.mockReset().mockResolvedValue({ kind: "text", text: "ollama" });
    setAiSettings({
      ...DEFAULT_AI_SETTINGS,
      mode: "cloud",
      cloudProvider: "grok",
      grokModel: "grok-4",
      anthropicModel: "claude-opus-4",
      customModel: "my-big-model",
      bibleBackgroundModel: "auto",
    });
  });

  it("auto: background calls use the provider's cheap default", async () => {
    await callAI(input("bible-suggest", "grok", { background: true }));
    expect(grokChatMock).toHaveBeenCalledWith("grok-3-mini", expect.anything());
    await callAI(input("bible-suggest", "anthropic", { background: true }));
    expect(anthropicChatMock).toHaveBeenCalledWith(
      DEFAULT_AI_SETTINGS.anthropicModel,
      expect.anything(),
    );
  });

  it("foreground calls keep the main model", async () => {
    await callAI(input("bible-suggest", "grok"));
    expect(grokChatMock).toHaveBeenCalledWith("grok-4", expect.anything());
  });

  it("auto on Custom uses the main model", async () => {
    await callAI(input("bible-suggest", "custom", { background: true }));
    expect(openaiCompatChatMock.mock.calls[0][0].model).toBe("my-big-model");
  });

  it("same: background uses the main model", async () => {
    setAiSettings({ bibleBackgroundModel: "same" });
    await callAI(input("bible-suggest", "grok", { background: true }));
    expect(grokChatMock).toHaveBeenCalledWith("grok-4", expect.anything());
  });

  it("an explicit id is used for background calls", async () => {
    setAiSettings({ bibleBackgroundModel: "grok-3-fast" });
    await callAI(input("bible-suggest", "grok", { background: true }));
    expect(grokChatMock).toHaveBeenCalledWith("grok-3-fast", expect.anything());
  });

  it("retries once with the main model when the background model fails", async () => {
    grokChatMock
      .mockReset()
      .mockRejectedValueOnce(new Error("model not found"))
      .mockResolvedValueOnce({ kind: "text", text: "main" });
    const r = await callAI(input("bible-suggest", "grok", { background: true }));
    expect(r).toEqual({ kind: "text", text: "main" });
    expect(grokChatMock.mock.calls.map((c) => c[0])).toEqual(["grok-3-mini", "grok-4"]);
  });

  it("does not retry after an abort", async () => {
    const abort = new DOMException("aborted", "AbortError");
    grokChatMock.mockReset().mockRejectedValue(abort);
    await expect(
      callAI(input("bible-suggest", "grok", { background: true })),
    ).rejects.toBe(abort);
    expect(grokChatMock).toHaveBeenCalledTimes(1);
  });

  it("no retry when the background model already is the main model", async () => {
    setAiSettings({ grokModel: "grok-3-mini" });
    grokChatMock.mockReset().mockRejectedValue(new Error("down"));
    await expect(
      callAI(input("bible-suggest", "grok", { background: true })),
    ).rejects.toThrow("down");
    expect(grokChatMock).toHaveBeenCalledTimes(1);
  });

  it("Local (Ollama) ignores the background model", async () => {
    setAiSettings({ mode: "local" });
    await callAI({ tool: "bible-suggest", prompt: "x", options: { background: true } });
    expect(ollamaChatMock.mock.calls[0][1]).toBe(DEFAULT_AI_SETTINGS.ollamaModel);
  });

  it("review I3: after a background-model failure the session sticks to the main model", async () => {
    setAiSettings({ bibleBackgroundModel: "not-a-grok-model" });
    grokChatMock.mockReset().mockImplementation(async (model: string) => {
      if (model === "not-a-grok-model") throw new Error("model not found");
      return { kind: "text", text: model };
    });
    await callAI(input("bible-suggest", "grok", { background: true }));
    await callAI(input("bible-suggest", "grok", { background: true }));
    await callAI(input("bible-suggest", "grok", { background: true }));
    // One failed call in total, then straight to the main model.
    expect(grokChatMock.mock.calls.map((c) => c[0])).toEqual([
      "not-a-grok-model",
      "grok-4",
      "grok-4",
      "grok-4",
    ]);
  });

  it("review I3: a changed background id is tried again; a failure of both models isn't remembered", async () => {
    setAiSettings({ bibleBackgroundModel: "bad-1" });
    grokChatMock.mockReset().mockRejectedValue(new Error("network down"));
    await expect(callAI(input("bible-suggest", "grok", { background: true }))).rejects.toThrow();
    grokChatMock.mockReset().mockImplementation(async (model: string) => ({ kind: "text", text: model }));
    // Network came back: the background model is still tried (not blamed).
    await callAI(input("bible-suggest", "grok", { background: true }));
    expect(grokChatMock.mock.calls[0]![0]).toBe("bad-1");
    setAiSettings({ bibleBackgroundModel: "grok-3-fast" });
    await callAI(input("bible-suggest", "grok", { background: true }));
    const calls = grokChatMock.mock.calls;
    expect(calls[calls.length - 1]![0]).toBe("grok-3-fast");
  });
});
