import { describe, expect, it } from "vitest";
import { partitionModels } from "@/ai/partitionModels";
import { buildAnthropicMessageBody } from "@/ai/anthropic";

describe("partitionModels", () => {
  it("splits chat vs image ids", () => {
    const { chat, image } = partitionModels([
      "grok-4",
      "grok-imagine-image-quality",
      "gpt-4o",
      "dall-e-3",
      "gpt-image-1",
    ]);
    expect(chat).toEqual(["grok-4", "gpt-4o"]);
    expect(image).toEqual([
      "grok-imagine-image-quality",
      "dall-e-3",
      "gpt-image-1",
    ]);
  });
});

describe("buildAnthropicMessageBody", () => {
  it("includes system and user message", () => {
    const body = buildAnthropicMessageBody("claude-sonnet-4-20250514", {
      prompt: "Hello",
      system: "Be brief",
      options: { maxTokens: 256, temperature: 0.5 },
    });
    expect(body.model).toBe("claude-sonnet-4-20250514");
    expect(body.system).toBe("Be brief");
    expect(body.max_tokens).toBe(256);
    expect(body.temperature).toBe(0.5);
    expect(body.messages).toEqual([{ role: "user", content: "Hello" }]);
  });
});
