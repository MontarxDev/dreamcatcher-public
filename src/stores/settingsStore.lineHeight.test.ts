import { describe, expect, it } from "vitest";
import { lineHeightForSpacing } from "@/stores/settingsStore";

describe("lineHeightForSpacing", () => {
  it("uses 1.5 as the minimum body line-height", () => {
    expect(lineHeightForSpacing(1)).toBe("1.5");
    expect(lineHeightForSpacing(1.5)).toBe("1.75");
    expect(lineHeightForSpacing(2)).toBe("2");
  });
});
