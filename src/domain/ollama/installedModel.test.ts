import { describe, expect, it } from "vitest";
import { preferInstalledOllamaModel } from "@/domain/ollama/installedModel";

describe("preferInstalledOllamaModel", () => {
  it("keeps an installed choice and does not invent llama3.1", () => {
    expect(preferInstalledOllamaModel(["gemma4:12b", "mistral:7b"], "mistral:7b")).toBe(
      "mistral:7b",
    );
    expect(preferInstalledOllamaModel(["gemma4:12b", "mistral:7b"], "llama3.1")).toBe(
      "gemma4:12b",
    );
    expect(preferInstalledOllamaModel(["qwen2.5:14b"], "llama3.1")).toBe("qwen2.5:14b");
    expect(preferInstalledOllamaModel([], "llama3.1")).toBe("llama3.1");
  });
});