import { describe, expect, it } from "vitest";
import { rewriteCardLabel } from "@/domain/history/runGeneration";

describe("rewrite card label", () => {
  it("shows the model that answered, not a stand-in", () => {
    expect(rewriteCardLabel("Rewrite • Punch up", "gemma4:12b")).toBe(
      "Rewrite • Punch up · gemma4:12b",
    );
    expect(rewriteCardLabel("Rewrite • Punch up · gemma4:12b", "gemma4:12b")).toBe(
      "Rewrite • Punch up · gemma4:12b",
    );
  });
});