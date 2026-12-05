import { beforeEach, describe, expect, it, vi } from "vitest";

const ollamaChat = vi.fn();
const callAI = vi.fn();
let settings = {
  mode: "local" as "local" | "cloud" | "hybrid",
  cloudProvider: "grok",
  ollamaBaseUrl: "http://127.0.0.1:11434",
  ollamaModel: "llama3.1",
};
vi.mock("@/ai/ollama", () => ({ ollamaChat: (...a: unknown[]) => ollamaChat(...a) }));
vi.mock("@/ai/router", () => ({
  callAI: (...a: unknown[]) => callAI(...a),
  getAiSettings: () => settings,
}));
vi.mock("@/ai/resolveProvider", () => ({
  cloudProviderId: (s: { cloudProvider: string }) => s.cloudProvider,
}));

import { currentRamblePlan, makeRambleChat } from "@/domain/voiceAi/rambleChat";

beforeEach(() => {
  ollamaChat.mockReset().mockResolvedValue({ kind: "text", text: "[]" });
  callAI.mockReset().mockResolvedValue({ kind: "text", text: "[]" });
  settings = { mode: "local", cloudProvider: "grok", ollamaBaseUrl: "http://127.0.0.1:11434", ollamaModel: "llama3.1" };
});

describe("makeRambleChat", () => {
  it("local mode talks to Ollama directly and never touches the cloud router", async () => {
    const chat = makeRambleChat();
    expect(await chat("sys", "prompt")).toBe("[]");
    expect(ollamaChat).toHaveBeenCalledTimes(1);
    expect(callAI).not.toHaveBeenCalled();
    const [base, model, input] = ollamaChat.mock.calls[0]!;
    expect(base).toBe("http://127.0.0.1:11434");
    expect(model).toBe("llama3.1");
    expect(input.options.stream).toBe(false);
    expect(input.options.temperature).toBe(0);
  });
  it("hybrid mode also stays local (no silent cloud fallback)", async () => {
    settings.mode = "hybrid";
    ollamaChat.mockRejectedValue(new Error("Ollama unreachable"));
    await expect(makeRambleChat()("s", "p")).rejects.toThrow(/unreachable/);
    expect(callAI).not.toHaveBeenCalled();
  });
  it("cloud mode forces the user's chosen cloud provider", async () => {
    settings.mode = "cloud";
    settings.cloudProvider = "openai";
    await makeRambleChat()("s", "p");
    expect(callAI).toHaveBeenCalledTimes(1);
    expect(callAI.mock.calls[0]![0].options.forceProvider).toBe("openai");
    expect(ollamaChat).not.toHaveBeenCalled();
  });
  it("a per-call token cap is passed through (local) and defaults to 600", async () => {
    await makeRambleChat()("s", "p");
    expect(ollamaChat.mock.calls[0]![2].options.maxTokens).toBe(600);
    await makeRambleChat()("s", "p", { maxTokens: 12 });
    expect(ollamaChat.mock.calls[1]![2].options.maxTokens).toBe(12);
  });
  it("a per-call token cap is passed through in cloud mode, and only when the user chose cloud", async () => {
    await makeRambleChat()("s", "p", { maxTokens: 12 });
    expect(callAI).not.toHaveBeenCalled();
    settings.mode = "cloud";
    await makeRambleChat()("s", "p", { maxTokens: 12 });
    expect(callAI.mock.calls[0]![0].options.maxTokens).toBe(12);
  });
  it("rejects a non-text result", async () => {
    ollamaChat.mockResolvedValue({ kind: "image", urlOrPath: "x" });
    await expect(makeRambleChat()("s", "p")).rejects.toThrow(/text/);
  });
});

describe("currentRamblePlan", () => {
  it("reflects the AI mode honestly", () => {
    expect(currentRamblePlan().leavesComputer).toBe(false);
    settings.mode = "cloud";
    expect(currentRamblePlan().leavesComputer).toBe(true);
  });
});
