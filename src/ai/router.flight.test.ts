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
  aiCallsInFlight,
  callAI,
  routeInfoOf,
  setAiSettings,
  subscribeAiInFlight,
} from "@/ai/router";
import {
  DEFAULT_AI_SETTINGS,
  type AiProviderId,
  type CallAiInput,
} from "@/ai/types";

function input(tool: string, forceProvider: AiProviderId, options?: CallAiInput["options"]): CallAiInput {
  return { tool, prompt: "hello", options: { forceProvider, ...options } };
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("router in-flight counters + route info (background Bible sync)", () => {
  beforeEach(() => {
    __resetBackgroundModelMemoryForTests();
    hasSecretKeyMock.mockReset().mockResolvedValue(true);
    isTauriMock.mockReset().mockReturnValue(true);
    grokChatMock.mockReset().mockResolvedValue({ kind: "text", text: "grok" });
    ollamaChatMock.mockReset().mockResolvedValue({ kind: "text", text: "ollama" });
    setAiSettings({
      ...DEFAULT_AI_SETTINGS,
      mode: "cloud",
      cloudProvider: "grok",
      grokModel: "grok-4",
      bibleBackgroundModel: "auto",
    });
  });

  it("counts foreground and background calls separately while they run", async () => {
    const fg = deferred<{ kind: "text"; text: string }>();
    const bg = deferred<{ kind: "text"; text: string }>();
    grokChatMock.mockImplementationOnce(() => fg.promise).mockImplementationOnce(() => bg.promise);
    const seen: number[] = [];
    const unsub = subscribeAiInFlight(() => {
      const f = aiCallsInFlight();
      seen.push(f.foreground * 10 + f.background);
    });
    expect(aiCallsInFlight()).toEqual({ foreground: 0, background: 0 });
    const a = callAI(input("rewrite", "grok"));
    const b = callAI(input("bible-suggest", "grok", { background: true }));
    expect(aiCallsInFlight()).toEqual({ foreground: 1, background: 1 });
    fg.resolve({ kind: "text", text: "x" });
    await a;
    expect(aiCallsInFlight()).toEqual({ foreground: 0, background: 1 });
    bg.reject(new Error("down"));
    grokChatMock.mockRejectedValueOnce(new Error("down again"));
    await expect(b).rejects.toThrow();
    expect(aiCallsInFlight()).toEqual({ foreground: 0, background: 0 });
    unsub();
    expect(seen).toContain(11);
    expect(seen[seen.length - 1]).toBe(0);
  });

  it("route info: model + provider of the answer; a background→main retry is flagged", async () => {
    const r1 = await callAI(input("bible-suggest", "grok", { background: true }));
    expect(r1).toEqual({ kind: "text", text: "grok" });
    expect(routeInfoOf(r1)).toEqual({ provider: "grok", model: "grok-3-mini", retried: false });

    grokChatMock.mockReset().mockRejectedValueOnce(new Error("unknown model")).mockResolvedValueOnce({ kind: "text", text: "main" });
    const r2 = await callAI(input("bible-suggest", "grok", { background: true }));
    expect(routeInfoOf(r2)).toEqual({ provider: "grok", model: "grok-4", retried: true });

    const r3 = await callAI({ tool: "bible-suggest", prompt: "x", options: { forceProvider: "ollama", background: true } });
    expect(routeInfoOf(r3)).toMatchObject({ provider: "ollama", model: DEFAULT_AI_SETTINGS.ollamaModel, retried: false });
  });

  it("background and main model both fail: the thrown error is flagged as 2 requests (honest daily limit)", async () => {
    grokChatMock.mockReset().mockRejectedValueOnce(new Error("unknown model")).mockRejectedValueOnce(new Error("HTTP 500"));
    const err = await callAI(input("bible-suggest", "grok", { background: true })).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toBe("HTTP 500");
    expect(routeInfoOf(err)).toEqual({ provider: "grok", model: "grok-4", retried: true });
    expect(grokChatMock).toHaveBeenCalledTimes(2);

    // Aborted while the main-model retry runs: still 2 requests sent.
    __resetBackgroundModelMemoryForTests();
    const abort = new DOMException("aborted", "AbortError");
    grokChatMock.mockReset().mockRejectedValueOnce(new Error("unknown model")).mockRejectedValueOnce(abort);
    const e2 = await callAI(input("bible-suggest", "grok", { background: true })).catch((e: unknown) => e);
    expect(routeInfoOf(e2)).toMatchObject({ retried: true });

    // A single failed request (no retry) is not flagged.
    __resetBackgroundModelMemoryForTests();
    grokChatMock.mockReset().mockRejectedValueOnce(new DOMException("aborted", "AbortError"));
    const e3 = await callAI(input("bible-suggest", "grok", { background: true })).catch((e: unknown) => e);
    expect(routeInfoOf(e3)).toBeUndefined();
  });
});
