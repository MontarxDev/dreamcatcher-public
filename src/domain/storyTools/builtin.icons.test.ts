import { describe, expect, it } from "vitest";
import { BUILTIN_STORY_TOOLS } from "@/domain/storyTools/builtin";

describe("Story Tool icons", () => {
  it("uses Lucide icon names, not emoji", () => {
    for (const tool of BUILTIN_STORY_TOOLS) {
      expect(tool.icon).toMatch(/^[A-Za-z][A-Za-z0-9]+$/);
      expect(tool.icon).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });
});
