import { describe, expect, it } from "vitest";
import { AI_OFFLINE_HINT, aiOfflineHint } from "@/ai/canUseAi";

describe("aiOfflineHint (mode-aware)", () => {
  it("cloud mode points at API key, not Ollama", () => {
    const hint = aiOfflineHint("cloud");
    expect(hint).toMatch(/cloud API key/i);
    expect(hint).not.toMatch(/Ollama/i);
    expect(hint).toMatch(/Settings → AI/);
  });

  it("local mode stays Ollama-first (no cloud CTA)", () => {
    const hint = aiOfflineHint("local");
    expect(hint).toMatch(/Ollama/i);
    expect(hint).toMatch(/Settings → AI/);
    expect(hint).not.toMatch(/cloud API key/i);
  });

  it("hybrid mentions Ollama or cloud key", () => {
    const hint = aiOfflineHint("hybrid");
    expect(hint).toMatch(/Ollama/i);
    expect(hint).toMatch(/cloud API key/i);
  });

  it("legacy AI_OFFLINE_HINT matches hybrid wording", () => {
    expect(AI_OFFLINE_HINT).toBe(aiOfflineHint("hybrid"));
  });
});
