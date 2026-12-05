import { describe, expect, it } from "vitest";
import { describeProseModeBackend } from "@/domain/prompt/proseModeBackend";
import type { ProseModeBackendInput } from "@/domain/prompt/proseModeBackend";

describe("describeProseModeBackend (honest routing label)", () => {
  it("shows Local · model in local mode", () => {
    expect(
      describeProseModeBackend({
        mode: "local",
        cloudProvider: "grok",
        ollamaModel: "llama3.1:8b",
      }),
    ).toBe("Local · llama3.1:8b");
  });

  it("shows Cloud · provider in cloud mode", () => {
    expect(
      describeProseModeBackend({
        mode: "cloud",
        cloudProvider: "openai",
        ollamaModel: "llama3.1:8b",
      }),
    ).toBe("Cloud · OpenAI");
  });

  it("hybrid local-mapped with Ollama up → Local", () => {
    expect(
      describeProseModeBackend({
        mode: "hybrid",
        cloudProvider: "grok",
        ollamaModel: "mistral:7b",
        tool: "write",
        ollamaConnected: true,
        cloudKeyPresent: true,
        hybridToolSource: { write: "local" },
      }),
    ).toBe("Local · mistral:7b");
  });

  it("hybrid local-mapped with Ollama down + key → Cloud fallback", () => {
    expect(
      describeProseModeBackend({
        mode: "hybrid",
        cloudProvider: "grok",
        ollamaModel: "mistral:7b",
        tool: "write",
        ollamaConnected: false,
        cloudKeyPresent: true,
        hybridToolSource: { write: "local" },
      }),
    ).toBe("Cloud · Grok");
  });

  it("hybrid cloud-mapped draft → Cloud provider", () => {
    expect(
      describeProseModeBackend({
        mode: "hybrid",
        cloudProvider: "anthropic",
        ollamaModel: "llama3.1:8b",
        tool: "draft",
        ollamaConnected: true,
        cloudKeyPresent: true,
        hybridToolSource: { draft: "cloud" },
      }),
    ).toBe("Cloud · Anthropic");
  });

  it("empty ollama model falls back to Local · Ollama label", () => {
    expect(
      describeProseModeBackend({
        mode: "local",
        cloudProvider: "grok",
        ollamaModel: "   ",
      }),
    ).toBe("Local · Ollama");
  });

  it("cloud gemini / custom providers get honest labels", () => {
    expect(
      describeProseModeBackend({
        mode: "cloud",
        cloudProvider: "gemini",
        ollamaModel: "llama3.1:8b",
      }),
    ).toBe("Cloud · Gemini");
    expect(
      describeProseModeBackend({
        mode: "cloud",
        cloudProvider: "custom",
        ollamaModel: "x",
      }),
    ).toBe("Cloud · Custom");
  });

  it("routing label is independent of craft prose-mode id (no suite switch)", () => {
    // describeProseModeBackend has no proseMode field — backend is AI mode only.
    const base: ProseModeBackendInput = {
      mode: "local",
      cloudProvider: "anthropic",
      ollamaModel: "gemma2:9b",
    };
    const a = describeProseModeBackend(base);
    const b = describeProseModeBackend({ ...base, tool: "write" });
    const c = describeProseModeBackend({ ...base, tool: "draft" });
    expect(a).toBe("Local · gemma2:9b");
    expect(b).toBe(a);
    expect(c).toBe(a);
    // Must never claim a standard suite name
    expect(a).not.toMatch(/muse|sonnet|gpt-4o|model suite/i);
  });

  it("format is always Local · … or Cloud · …", () => {
    const samples = [
      describeProseModeBackend({
        mode: "local",
        cloudProvider: "grok",
        ollamaModel: "mistral:7b",
      }),
      describeProseModeBackend({
        mode: "cloud",
        cloudProvider: "grok",
        ollamaModel: "mistral:7b",
      }),
    ];
    for (const s of samples) {
      expect(s).toMatch(/^(Local|Cloud) · .+/);
    }
  });
});
