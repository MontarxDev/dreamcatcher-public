import { describe, expect, it } from "vitest";
import { SPOKEN_DRAFT_HINT, spokenDraftHint } from "./spokenDraftHint";

describe("spokenDraftHint", () => {
  it("returns compact spoken/dictated intent guidance", () => {
    const hint = spokenDraftHint("um so like the hero walks into the room");
    expect(hint).toBe(SPOKEN_DRAFT_HINT);
    expect(hint.toLowerCase()).toMatch(/spoken|dictated/);
    expect(hint.toLowerCase()).toMatch(/intent/);
    expect(hint.toLowerCase()).not.toMatch(/catalogue dictation errors/);
    // Keep prompt cost low
    expect(hint.length).toBeLessThan(220);
  });

  it("is always-on even without context", () => {
    expect(spokenDraftHint()).toBe(SPOKEN_DRAFT_HINT);
    expect(spokenDraftHint("")).toBe(SPOKEN_DRAFT_HINT);
  });
});
