import { describe, expect, it } from "vitest";
import { buildImagePrompt, canUseGrokImages } from "@/ai/imagine";

describe("imagine helpers", () => {
  it("prefixes scene prompts", () => {
    const p = buildImagePrompt("a rainy alley", "scene");
    expect(p).toContain("scene illustration");
    expect(p).toContain("a rainy alley");
  });

  it("prefixes portrait and cover without humanoid-heavy framing", () => {
    const portrait = buildImagePrompt("hero", "portrait");
    expect(portrait).toContain("hero");
    expect(portrait).toMatch(/Species constraints/i);
    expect(portrait).not.toMatch(/detailed face/i);
    expect(buildImagePrompt("epic", "cover")).toContain("Book cover");
  });

  it("canUseGrokImages requires key", () => {
    expect(canUseGrokImages(false)).toBe(false);
    expect(canUseGrokImages(true)).toBe(true);
  });
});
