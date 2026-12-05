import { describe, expect, it } from "vitest";
import {
  DEFAULT_GEMINI_CHAT_MODELS,
  DEFAULT_GEMINI_MODEL,
  buildGeminiGenerateBody,
  extractGeminiText,
  normalizeGeminiModelId,
} from "@/ai/gemini";

describe("normalizeGeminiModelId", () => {
  it("strips models/ prefix", () => {
    expect(normalizeGeminiModelId("models/gemini-2.0-flash")).toBe(
      "gemini-2.0-flash",
    );
  });

  it("leaves bare ids alone", () => {
    expect(normalizeGeminiModelId("gemini-2.0-flash")).toBe(
      "gemini-2.0-flash",
    );
  });
});

describe("buildGeminiGenerateBody", () => {
  it("builds user contents and optional system + generationConfig", () => {
    const body = buildGeminiGenerateBody({
      prompt: "Continue the scene",
      system: "You are a fiction coauthor",
      options: { temperature: 0.8, maxTokens: 512 },
    });
    expect(body.contents).toEqual([
      { role: "user", parts: [{ text: "Continue the scene" }] },
    ]);
    expect(body.systemInstruction).toEqual({
      parts: [{ text: "You are a fiction coauthor" }],
    });
    expect(body.generationConfig).toEqual({
      temperature: 0.8,
      maxOutputTokens: 512,
    });
  });

  it("omits system and generationConfig when not provided", () => {
    const body = buildGeminiGenerateBody({ prompt: "Hi" });
    expect(body.systemInstruction).toBeUndefined();
    expect(body.generationConfig).toBeUndefined();
  });
});

describe("extractGeminiText", () => {
  it("joins text parts from first candidate", () => {
    expect(
      extractGeminiText({
        candidates: [
          {
            content: {
              parts: [{ text: "Hello" }, { text: " world" }],
            },
          },
        ],
      }),
    ).toBe("Hello world");
  });

  it("returns empty string when missing", () => {
    expect(extractGeminiText({})).toBe("");
    expect(extractGeminiText({ candidates: [{}] })).toBe("");
  });
});

describe("Gemini defaults", () => {
  it("documents a stable default model and fallback list", () => {
    expect(DEFAULT_GEMINI_MODEL).toBe("gemini-2.0-flash");
    expect(DEFAULT_GEMINI_CHAT_MODELS).toContain(DEFAULT_GEMINI_MODEL);
    expect(DEFAULT_GEMINI_CHAT_MODELS.length).toBeGreaterThanOrEqual(3);
  });
});
