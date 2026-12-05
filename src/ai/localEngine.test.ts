/**
 * LM Studio as the local engine (tester, Nov 15): every local AI call —
 * main tools, hybrid fallback, the local canon check — goes to LM Studio's
 * loopback server with no key, and never to the cloud.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chatModelsOnly, checkLmStudioHealth } from "@/ai/lmstudio";
import { localModelFor } from "@/ai/localEngine";
import { callAI, setAiSettings } from "@/ai/router";
import { DEFAULT_AI_SETTINGS } from "@/ai/types";
import { runLocalCanonCheck } from "@/domain/canon/localCanonCheck";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";

type Call = { url: string; init?: RequestInit };
let calls: Call[] = [];

function stubFetch(answer = "Ready to write.") {
  calls = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url: String(url), init });
      if (String(url).endsWith("/models")) {
        return new Response(
          JSON.stringify({
            data: [{ id: "gemma-4-12b-it-qat" }, { id: "text-embedding-nomic-embed-text-v1.5" }],
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify({ choices: [{ message: { content: answer } }] }), {
        status: 200,
      });
    }),
  );
}

beforeEach(() => {
  stubFetch();
  setAiSettings({
    ...DEFAULT_AI_SETTINGS,
    mode: "local",
    localEngine: "lmstudio",
    lmstudioBaseUrl: "http://127.0.0.1:1234/v1",
    lmstudioModel: "gemma-4-12b-it-qat",
  });
  useOllamaStatusStore.setState({ connected: true, models: ["gemma-4-12b-it-qat"], checking: false });
});
afterEach(() => {
  vi.unstubAllGlobals();
  setAiSettings({ ...DEFAULT_AI_SETTINGS });
});

describe("LM Studio routing", () => {
  it("sends local calls to LM Studio's loopback server, no key, never the cloud", async () => {
    const res = await callAI({ tool: "rewrite", prompt: "hi", options: { stream: false } });
    expect(res.kind === "text" && res.text).toBe("Ready to write.");
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe("http://127.0.0.1:1234/v1/chat/completions");
    const headers = (calls[0]!.init?.headers ?? {}) as Record<string, string>;
    expect(Object.keys(headers).map((h) => h.toLowerCase())).not.toContain("authorization");
    expect(JSON.parse(String(calls[0]!.init?.body)).model).toBe("gemma-4-12b-it-qat");
    expect(calls.every((c) => c.url.startsWith("http://127.0.0.1:1234/"))).toBe(true);
  });

  it("refuses a non-loopback LM Studio address", async () => {
    setAiSettings({ lmstudioBaseUrl: "https://example.com/v1" });
    await expect(callAI({ tool: "rewrite", prompt: "hi", options: { stream: false } })).rejects.toThrow(
      /loopback/,
    );
    expect(calls).toHaveLength(0);
  });

  it("explains how to get a model when LM Studio has none", async () => {
    useOllamaStatusStore.setState({ connected: true, models: [] });
    setAiSettings({ lmstudioModel: "" });
    await expect(callAI({ tool: "rewrite", prompt: "hi", options: { stream: false } })).rejects.toThrow(
      /LM Studio/,
    );
  });

  it("the local canon check uses LM Studio too", async () => {
    stubFetch(JSON.stringify({ issues: ["Mara's sword is lost in chapter 2"] }));
    const w = await runLocalCanonCheck({
      cardId: "c1",
      tool: "rewrite",
      canon: "Mara lost her sword in chapter 2.",
      output: "Mara drew her sword.",
    });
    expect(w?.[0]?.message).toMatch(/sword/);
    expect(calls[0]!.url).toBe("http://127.0.0.1:1234/v1/chat/completions");
  });

  it("Ollama stays the default engine", async () => {
    setAiSettings({ localEngine: undefined, ollamaModel: "gemma4" });
    useOllamaStatusStore.setState({ connected: true, models: ["gemma4"] });
    await callAI({ tool: "rewrite", prompt: "hi", options: { stream: false } }).catch(() => undefined);
    expect(calls[0]!.url).toBe("http://127.0.0.1:11434/api/chat");
  });
});

describe("LM Studio model listing", () => {
  it("lists chat models from /v1/models and drops embedding models", async () => {
    const h = await checkLmStudioHealth(undefined);
    expect(h.ok).toBe(true);
    expect(h.models).toEqual(["gemma-4-12b-it-qat"]);
    expect(calls[0]!.url).toBe("http://127.0.0.1:1234/v1/models");
  });

  it("reports the server as off when nothing answers", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("connect ECONNREFUSED"))));
    const h = await checkLmStudioHealth("http://127.0.0.1:1234/v1");
    expect(h.ok).toBe(false);
    expect(h.error).toMatch(/ECONNREFUSED/);
  });

  it("chatModelsOnly keeps chat models", () => {
    expect(chatModelsOnly(["a", "nomic-embed-text", ""])).toEqual(["a"]);
  });

  it("picks the saved LM Studio model, else the first one available", () => {
    const s = { ...DEFAULT_AI_SETTINGS, localEngine: "lmstudio" as const, lmstudioModel: "b" };
    expect(localModelFor(s, ["a", "b"])).toBe("b");
    expect(localModelFor(s, ["a"])).toBe("a");
    expect(localModelFor({ ...s, lmstudioModel: "" }, [])).toBe("");
  });
});

describe("status store follows the chosen engine", () => {
  it("refresh checks LM Studio when it is the engine", async () => {
    await useOllamaStatusStore.getState().refresh();
    expect(calls[0]!.url).toBe("http://127.0.0.1:1234/v1/models");
    expect(useOllamaStatusStore.getState().connected).toBe(true);
    expect(useOllamaStatusStore.getState().models).toEqual(["gemma-4-12b-it-qat"]);
  });
});
