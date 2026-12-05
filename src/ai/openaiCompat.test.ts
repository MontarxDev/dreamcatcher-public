import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const isTauriMock = vi.fn();
const proxyChatMock = vi.fn();
const proxyListModelsMock = vi.fn();
const proxyTestConnectionMock = vi.fn();

vi.mock("@/ai/proxyClient", () => ({
  isTauri: () => isTauriMock(),
  proxyChat: (...args: unknown[]) => proxyChatMock(...args),
  proxyListModels: (...args: unknown[]) => proxyListModelsMock(...args),
  proxyTestConnection: (...args: unknown[]) => proxyTestConnectionMock(...args),
}));

import {
  openaiCompatChat,
  openaiCompatTestConnection,
  listOpenAiCompatModels,
} from "@/ai/openaiCompat";

describe("openaiCompat (Rust AI proxy routing)", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    isTauriMock.mockReset();
    proxyChatMock.mockReset();
    proxyListModelsMock.mockReset();
    proxyTestConnectionMock.mockReset();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("openaiCompatChat routes through the Rust proxy in Tauri and never sends the key", async () => {
    isTauriMock.mockReturnValue(true);
    proxyChatMock.mockResolvedValue("Hello from proxy");
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const result = await openaiCompatChat(
      { baseUrl: "https://api.x.ai/v1", apiKey: "should-be-unused", model: "grok-4", provider: "grok" },
      { tool: "chat", prompt: "hi", system: "be terse" },
    );

    expect(result).toEqual({ kind: "text", text: "Hello from proxy" });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(proxyChatMock).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: "grok",
        model: "grok-4",
        prompt: "hi",
        system: "be terse",
        baseUrl: undefined,
      }),
    );
  });

  it("openaiCompatChat passes baseUrl through for the custom provider only", async () => {
    isTauriMock.mockReturnValue(true);
    proxyChatMock.mockResolvedValue("ok");

    await openaiCompatChat(
      { baseUrl: "https://example.test/v1", apiKey: "", model: "m", provider: "custom" },
      { tool: "chat", prompt: "hi" },
    );

    expect(proxyChatMock).toHaveBeenCalledWith(
      expect.objectContaining({ provider: "custom", baseUrl: "https://example.test/v1" }),
    );
  });

  it("openaiCompatChat falls back to fetch when no provider is set (browser/Vite path)", async () => {
    isTauriMock.mockReturnValue(false);
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: "fetched" } }] }),
    });
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const result = await openaiCompatChat(
      { baseUrl: "https://api.openai.com/v1", apiKey: "sk-test", model: "gpt-4o" },
      { tool: "chat", prompt: "hi", options: { stream: false } },
    );

    expect(result).toEqual({ kind: "text", text: "fetched" });
    expect(proxyChatMock).not.toHaveBeenCalled();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("listOpenAiCompatModels routes through proxyListModels when a provider is set in Tauri", async () => {
    isTauriMock.mockReturnValue(true);
    proxyListModelsMock.mockResolvedValue(["gpt-4o"]);

    const ids = await listOpenAiCompatModels({
      baseUrl: "https://api.openai.com/v1",
      apiKey: "",
      provider: "openai",
    });

    expect(ids).toEqual(["gpt-4o"]);
    // Built-in providers get neither a baseUrl nor custom-host allowlist (SEC-001).
    expect(proxyListModelsMock).toHaveBeenCalledWith("openai", undefined, undefined);
  });

  it("listOpenAiCompatModels passes baseUrl + trusted custom hosts for the custom provider only", async () => {
    isTauriMock.mockReturnValue(true);
    proxyListModelsMock.mockResolvedValue(["m"]);

    await listOpenAiCompatModels({
      baseUrl: "https://llm.example.test/v1",
      apiKey: "",
      provider: "custom",
      allowedExtraHosts: ["llm.example.test"],
    });

    expect(proxyListModelsMock).toHaveBeenCalledWith(
      "custom",
      "https://llm.example.test/v1",
      ["llm.example.test"],
    );
  });

  it("openaiCompatTestConnection routes through proxyTestConnection when a provider is set in Tauri", async () => {
    isTauriMock.mockReturnValue(true);
    proxyTestConnectionMock.mockResolvedValue({ ok: true });

    const result = await openaiCompatTestConnection({
      baseUrl: "https://api.x.ai/v1",
      apiKey: "",
      model: "grok-4",
      provider: "grok",
    });

    expect(result).toEqual({ ok: true });
    expect(proxyTestConnectionMock).toHaveBeenCalledWith("grok", "grok-4", undefined, undefined);
  });

  it("openaiCompatTestConnection passes baseUrl + trusted custom hosts for the custom provider only", async () => {
    isTauriMock.mockReturnValue(true);
    proxyTestConnectionMock.mockResolvedValue({ ok: true });

    await openaiCompatTestConnection({
      baseUrl: "https://llm.example.test/v1",
      apiKey: "",
      model: "m",
      provider: "custom",
      allowedExtraHosts: ["llm.example.test"],
    });

    expect(proxyTestConnectionMock).toHaveBeenCalledWith(
      "custom",
      "m",
      "https://llm.example.test/v1",
      ["llm.example.test"],
    );
  });
});
