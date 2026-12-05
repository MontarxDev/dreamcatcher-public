import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const isTauriMock = vi.fn();
const proxyChatMock = vi.fn();
const proxyListModelsMock = vi.fn();

vi.mock("@/ai/proxyClient", () => ({
  isTauri: () => isTauriMock(),
  proxyChat: (...args: unknown[]) => proxyChatMock(...args),
  proxyListModels: (...args: unknown[]) => proxyListModelsMock(...args),
}));

import { checkOllamaHealth, ollamaChat } from "@/ai/ollama";

describe("ollama (Rust AI proxy routing)", () => {
  const originalFetch = globalThis.fetch;
  const baseUrl = "http://127.0.0.1:11434";

  beforeEach(() => {
    isTauriMock.mockReset();
    proxyChatMock.mockReset();
    proxyListModelsMock.mockReset();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("ollamaChat routes through the Rust proxy in Tauri (no API key ever needed)", async () => {
    isTauriMock.mockReturnValue(true);
    proxyChatMock.mockResolvedValue("Hello from local proxy");
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const result = await ollamaChat(baseUrl, "llama3.1", {
      tool: "chat",
      prompt: "hi",
      system: "be terse",
    });

    expect(result).toEqual({ kind: "text", text: "Hello from local proxy" });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(proxyChatMock).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: "ollama",
        model: "llama3.1",
        prompt: "hi",
        system: "be terse",
        baseUrl,
        stream: true,
      }),
    );
  });

  it("ollamaChat maps temperature/maxTokens through to the proxy call", async () => {
    isTauriMock.mockReturnValue(true);
    proxyChatMock.mockResolvedValue("ok");

    await ollamaChat(baseUrl, "llama3.1", {
      tool: "chat",
      prompt: "hi",
      options: { temperature: 0.4, maxTokens: 128, stream: false },
    });

    expect(proxyChatMock).toHaveBeenCalledWith(
      expect.objectContaining({
        temperature: 0.4,
        maxTokens: 128,
        stream: false,
      }),
    );
  });

  it("ollamaChat rejects a non-loopback base URL before ever calling the proxy", async () => {
    isTauriMock.mockReturnValue(true);

    await expect(
      ollamaChat("https://evil.example", "llama3.1", {
        tool: "chat",
        prompt: "hi",
      }),
    ).rejects.toThrow(/loopback/);

    expect(proxyChatMock).not.toHaveBeenCalled();
  });

  it("ollamaChat falls back to fetch in the browser/Vite path", async () => {
    isTauriMock.mockReturnValue(false);
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ message: { content: "fetched" } }),
    });
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const result = await ollamaChat(baseUrl, "llama3.1", {
      tool: "chat",
      prompt: "hi",
      options: { stream: false },
    });

    expect(result).toEqual({ kind: "text", text: "fetched" });
    expect(proxyChatMock).not.toHaveBeenCalled();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("checkOllamaHealth routes through proxyListModels in Tauri", async () => {
    isTauriMock.mockReturnValue(true);
    proxyListModelsMock.mockResolvedValue(["llama3.1", "mistral"]);
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const health = await checkOllamaHealth(baseUrl);

    expect(health).toEqual({
      ok: true,
      baseUrl,
      models: ["llama3.1", "mistral"],
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(proxyListModelsMock).toHaveBeenCalledWith("ollama", baseUrl);
  });

  it("checkOllamaHealth reports ok:false with the error message when the proxy call fails", async () => {
    isTauriMock.mockReturnValue(true);
    proxyListModelsMock.mockRejectedValue(new Error("connection refused"));

    const health = await checkOllamaHealth(baseUrl);

    expect(health).toEqual({
      ok: false,
      baseUrl,
      models: [],
      error: "connection refused",
    });
  });

  it("checkOllamaHealth rejects a disallowed base URL without calling the proxy", async () => {
    isTauriMock.mockReturnValue(true);

    const health = await checkOllamaHealth("http://192.168.1.5:11434");

    expect(health.ok).toBe(false);
    expect(health.error).toMatch(/loopback/);
    expect(proxyListModelsMock).not.toHaveBeenCalled();
  });

  it("checkOllamaHealth falls back to fetch in the browser/Vite path", async () => {
    isTauriMock.mockReturnValue(false);
    const fetchSpy = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ models: [{ name: "llama3.1" }] }),
    });
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const health = await checkOllamaHealth(baseUrl);

    expect(health).toEqual({ ok: true, baseUrl, models: ["llama3.1"] });
    expect(proxyListModelsMock).not.toHaveBeenCalled();
  });
});
