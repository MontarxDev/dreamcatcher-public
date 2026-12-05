import { describe, expect, it } from "vitest";
import {
  DEFAULT_AI_SETTINGS,
  DEFAULT_HYBRID_TOOL_SOURCE,
} from "@/ai/types";

describe("cheap AI defaults (cost prefs)", () => {
  it("DEFAULT_AI_SETTINGS uses cheap chat models", () => {
    expect(DEFAULT_AI_SETTINGS.grokModel).toBe("grok-3-mini");
    expect(DEFAULT_AI_SETTINGS.openaiModel).toBe("gpt-4o-mini");
    expect(DEFAULT_AI_SETTINGS.anthropicModel).toBe(
      "claude-haiku-4-5-20251001",
    );
    expect(DEFAULT_AI_SETTINGS.customModel).toBe("gpt-4o-mini");
    expect(DEFAULT_AI_SETTINGS.geminiModel).toBe("gemini-2.0-flash");
  });

  it("DEFAULT_HYBRID_TOOL_SOURCE keeps Visualize cloud-only; draft/feedback local", () => {
    expect(DEFAULT_HYBRID_TOOL_SOURCE.visualize).toBe("cloud");
    expect(DEFAULT_HYBRID_TOOL_SOURCE.draft).toBe("local");
    expect(DEFAULT_HYBRID_TOOL_SOURCE.feedback).toBe("local");
    expect(DEFAULT_HYBRID_TOOL_SOURCE.write).toBe("local");
    expect(DEFAULT_AI_SETTINGS.hybridToolSource.visualize).toBe("cloud");
    expect(DEFAULT_AI_SETTINGS.hybridToolSource.draft).toBe("local");
    expect(DEFAULT_AI_SETTINGS.hybridToolSource.feedback).toBe("local");
  });
});
