import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const invokeMock = vi.fn();
const listenMock = vi.fn();

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: (...args: unknown[]) => listenMock(...args),
}));

import {
  CHAT_TOKEN_EVENT,
  isTauri,
  proxyChat,
  proxyImageGenerate,
  proxyListModels,
  proxyTestConnection,
} from "@/ai/proxyClient";

describe("isTauri", () => {
  const originalWindow = globalThis.window;

  afterEach(() => {
    if (originalWindow === undefined) {
      // @ts-expect-error -- node test environment has no window by default
      delete globalThis.window;
    } else {
      globalThis.window = originalWindow;
    }
  });

  it("is false without __TAURI_INTERNALS__ (browser/Vite/vitest)", () => {
    // @ts-expect-error -- minimal window stub for the check under test
    globalThis.window = {};
    expect(isTauri()).toBe(false);
  });

  it("is true when __TAURI_INTERNALS__ is present (desktop app)", () => {
    // @ts-expect-error -- minimal window stub for the check under test
    globalThis.window = { __TAURI_INTERNALS__: {} };
    expect(isTauri()).toBe(true);
  });
});

describe("proxyChat", () => {
  beforeEach(() => {
    invokeMock.mockReset();
    listenMock.mockReset();
  });

  it("invokes ai_chat with a nested args object and returns the final text", async () => {
    invokeMock.mockResolvedValueOnce({ text: "Hello there" });
    listenMock.mockResolvedValueOnce(() => {});

    const text = await proxyChat({
      provider: "grok",
      model: "grok-4",
      prompt: "Say hi",
      system: "Be terse.",
      temperature: 0.7,
      maxTokens: 256,
    });

    expect(text).toBe("Hello there");
    expect(invokeMock).toHaveBeenCalledTimes(1);
    const [command, payload] = invokeMock.mock.calls[0] as [string, { args: Record<string, unknown> }];
    expect(command).toBe("ai_chat");
    expect(payload.args).toMatchObject({
      provider: "grok",
      model: "grok-4",
      prompt: "Say hi",
      system: "Be terse.",
      temperature: 0.7,
      maxTokens: 256,
      stream: true,
    });
    expect(typeof payload.args.requestId).toBe("string");
    expect((payload.args.requestId as string).length).toBeGreaterThan(0);
  });

  it("does not listen for chat-token events when onToken is omitted", async () => {
    invokeMock.mockResolvedValueOnce({ text: "no streaming needed" });

    await proxyChat({ provider: "openai", model: "gpt-4o", prompt: "hi" });

    expect(listenMock).not.toHaveBeenCalled();
  });

  it("listens for CHAT_TOKEN_EVENT filtered by requestId and forwards cumulative text", async () => {
    let capturedRequestId: string | undefined;
    let handler: ((event: { payload: { requestId: string; text: string } }) => void) | undefined;
    const unlisten = vi.fn();

    invokeMock.mockImplementationOnce(async (_cmd: string, payload: { args: { requestId: string } }) => {
      capturedRequestId = payload.args.requestId;
      // Simulate the Rust side emitting chat-token events before resolving.
      handler?.({ payload: { requestId: capturedRequestId, text: "Hel" } });
      handler?.({ payload: { requestId: "some-other-request", text: "ignored" } });
      handler?.({ payload: { requestId: capturedRequestId, text: "Hello" } });
      return { text: "Hello" };
    });
    listenMock.mockImplementationOnce(async (event: string, cb: typeof handler) => {
      expect(event).toBe(CHAT_TOKEN_EVENT);
      handler = cb;
      return unlisten;
    });

    const onToken = vi.fn();
    const text = await proxyChat({
      provider: "anthropic",
      model: "claude-sonnet-4",
      prompt: "hi",
      onToken,
    });

    expect(text).toBe("Hello");
    expect(onToken).toHaveBeenCalledTimes(2);
    expect(onToken).toHaveBeenNthCalledWith(1, "Hel");
    expect(onToken).toHaveBeenNthCalledWith(2, "Hello");
    expect(unlisten).toHaveBeenCalledTimes(1);
  });

  it("rejects immediately with AbortError when signal is already aborted", async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(
      proxyChat({
        provider: "grok",
        model: "grok-4",
        prompt: "hi",
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(invokeMock).not.toHaveBeenCalled();
  });

  it("rejects with AbortError and unlistens when aborted mid-flight", async () => {
    const unlisten = vi.fn();
    listenMock.mockResolvedValueOnce(unlisten);
    let resolveInvoke: (value: { text: string }) => void = () => {};
    invokeMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveInvoke = resolve;
        }),
    );

    const controller = new AbortController();
    const promise = proxyChat({
      provider: "grok",
      model: "grok-4",
      prompt: "hi",
      onToken: () => {},
      signal: controller.signal,
    });

    controller.abort();
    await expect(promise).rejects.toMatchObject({ name: "AbortError" });
    expect(unlisten).toHaveBeenCalledTimes(1);
    resolveInvoke({ text: "too late" });
  });
});

describe("proxyListModels", () => {
  beforeEach(() => {
    invokeMock.mockReset();
  });

  it("invokes ai_list_models with a nested args object", async () => {
    invokeMock.mockResolvedValueOnce(["gpt-4o", "gpt-4o-mini"]);
    const ids = await proxyListModels("openai");
    expect(ids).toEqual(["gpt-4o", "gpt-4o-mini"]);
    expect(invokeMock).toHaveBeenCalledWith("ai_list_models", {
      args: { provider: "openai", baseUrl: undefined },
    });
  });

  it("passes baseUrl through for custom providers", async () => {
    invokeMock.mockResolvedValueOnce(["local-model"]);
    await proxyListModels("custom", "https://example.test/v1");
    expect(invokeMock).toHaveBeenCalledWith("ai_list_models", {
      args: { provider: "custom", baseUrl: "https://example.test/v1" },
    });
  });
});

describe("proxyTestConnection", () => {
  beforeEach(() => {
    invokeMock.mockReset();
  });

  it("invokes ai_test_connection and returns the ok/error result", async () => {
    invokeMock.mockResolvedValueOnce({ ok: false, error: "No API key" });
    const result = await proxyTestConnection("gemini");
    expect(result).toEqual({ ok: false, error: "No API key" });
    expect(invokeMock).toHaveBeenCalledWith("ai_test_connection", {
      args: { provider: "gemini", model: undefined, baseUrl: undefined },
    });
  });
});

describe("proxyImageGenerate", () => {
  beforeEach(() => {
    invokeMock.mockReset();
  });

  it("invokes ai_image_generate and returns the data URL", async () => {
    invokeMock.mockResolvedValueOnce({ dataUrl: "data:image/png;base64,AAAA" });
    const dataUrl = await proxyImageGenerate("grok", "grok-imagine", "a cat");
    expect(dataUrl).toBe("data:image/png;base64,AAAA");
    expect(invokeMock).toHaveBeenCalledWith("ai_image_generate", {
      args: { provider: "grok", model: "grok-imagine", prompt: "a cat" },
    });
  });
});
