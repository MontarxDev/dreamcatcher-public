import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const isTauriMock = vi.fn();
const invokeMock = vi.fn();
const listenMock = vi.fn();

vi.mock("@/ai/proxyClient", () => ({
  isTauri: () => isTauriMock(),
}));

vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}));

vi.mock("@tauri-apps/api/event", () => ({
  listen: (...args: unknown[]) => listenMock(...args),
}));

import { parsePullProgressLine, pullOllamaModel } from "@/domain/ollama/pullModel";
import {
  OLLAMA_MODEL_CATALOG,
  recommendModelsForHardware,
} from "@/domain/ollama/modelCatalog";

describe("parsePullProgressLine", () => {
  it("computes percent from completed/total", () => {
    const p = parsePullProgressLine(
      JSON.stringify({
        status: "downloading",
        completed: 50,
        total: 200,
      }),
    );
    expect(p).toEqual({
      status: "downloading",
      completed: 50,
      total: 200,
      percent: 25,
    });
  });

  it("returns status without percent when total missing", () => {
    const p = parsePullProgressLine(
      JSON.stringify({ status: "pulling manifest" }),
    );
    expect(p?.status).toBe("pulling manifest");
    expect(p?.percent).toBeUndefined();
  });

  it("throws on error field", () => {
    expect(() =>
      parsePullProgressLine(JSON.stringify({ error: "file not found" })),
    ).toThrow(/file not found/);
  });

  it("returns null for empty or non-JSON", () => {
    expect(parsePullProgressLine("")).toBeNull();
    expect(parsePullProgressLine("not-json")).toBeNull();
  });
});

describe("modelCatalog (smoke via pullModel suite)", () => {
  it("recommends light models for low RAM", () => {
    const r = recommendModelsForHardware(4);
    expect(r.recommended.length).toBeGreaterThan(0);
    expect(r.recommended.every((m) => m.ramGbMin <= 8)).toBe(true);
  });

  it("catalog has unique ids", () => {
    const ids = OLLAMA_MODEL_CATALOG.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("pullOllamaModel (Rust AI proxy routing)", () => {
  const baseUrl = "http://127.0.0.1:11434";

  beforeEach(() => {
    isTauriMock.mockReset();
    invokeMock.mockReset();
    listenMock.mockReset();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("invokes ai_ollama_pull and forwards progress events filtered by requestId", async () => {
    isTauriMock.mockReturnValue(true);
    let capturedRequestId: string | undefined;
    let handler:
      | ((event: {
          payload: {
            requestId: string;
            status: string;
            completed?: number;
            total?: number;
            percent?: number;
          };
        }) => void)
      | undefined;
    const unlisten = vi.fn();

    invokeMock.mockImplementation(
      async (cmd: string, payload: { args: { requestId: string } }) => {
        if (cmd !== "ai_ollama_pull") return undefined;
        capturedRequestId = payload.args.requestId;
        handler?.({
          payload: {
            requestId: capturedRequestId,
            status: "downloading",
            completed: 50,
            total: 200,
            percent: 25,
          },
        });
        handler?.({
          payload: { requestId: "some-other-request", status: "ignored" },
        });
        handler?.({
          payload: { requestId: capturedRequestId, status: "success" },
        });
        return undefined;
      },
    );
    listenMock.mockImplementation(async (event: string, cb: typeof handler) => {
      expect(event).toBe("ai://ollama-pull-progress");
      handler = cb;
      return unlisten;
    });

    const onProgress = vi.fn();
    await pullOllamaModel(baseUrl, "llama3.1", { onProgress });

    expect(invokeMock).toHaveBeenCalledWith("ai_ollama_pull", {
      args: { requestId: capturedRequestId, model: "llama3.1", baseUrl },
    });
    expect(onProgress).toHaveBeenCalledTimes(2);
    expect(onProgress).toHaveBeenNthCalledWith(1, {
      status: "downloading",
      completed: 50,
      total: 200,
      percent: 25,
    });
    expect(onProgress).toHaveBeenNthCalledWith(2, {
      status: "success",
      completed: undefined,
      total: undefined,
      percent: undefined,
    });
    expect(unlisten).toHaveBeenCalledTimes(1);
  });

  it("rejects a disallowed base URL before invoking the proxy", async () => {
    isTauriMock.mockReturnValue(true);

    await expect(
      pullOllamaModel("https://evil.example", "llama3.1"),
    ).rejects.toThrow(/loopback/);

    expect(invokeMock).not.toHaveBeenCalled();
  });

  it("rejects immediately with AbortError when signal is already aborted", async () => {
    isTauriMock.mockReturnValue(true);
    const controller = new AbortController();
    controller.abort();

    await expect(
      pullOllamaModel(baseUrl, "llama3.1", { signal: controller.signal }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(invokeMock).not.toHaveBeenCalled();
  });

  it("cancels via ai_ollama_pull_cancel and rejects with AbortError when aborted mid-flight", async () => {
    isTauriMock.mockReturnValue(true);
    const unlisten = vi.fn();
    listenMock.mockResolvedValueOnce(unlisten);
    let resolvePull: () => void = () => {};
    invokeMock.mockImplementation((cmd: string) => {
      if (cmd === "ai_ollama_pull") {
        return new Promise<void>((resolve) => {
          resolvePull = resolve;
        });
      }
      return Promise.resolve();
    });

    const controller = new AbortController();
    const promise = pullOllamaModel(baseUrl, "llama3.1", {
      signal: controller.signal,
    });

    controller.abort();
    await expect(promise).rejects.toMatchObject({ name: "AbortError" });
    expect(invokeMock).toHaveBeenCalledWith("ai_ollama_pull_cancel", {
      args: { requestId: expect.any(String) },
    });
    expect(unlisten).toHaveBeenCalledTimes(1);
    resolvePull();
  });
});
