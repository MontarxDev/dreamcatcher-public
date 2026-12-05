import { describe, expect, it } from "vitest";
import {
  extractPromisesDetailed,
  extractPromisesFromContinuity,
} from "@/domain/continuity/promiseTracker";

describe("extractPromisesFromContinuity", () => {
  it("pulls open questions section", () => {
    const text = `## Contradictions
- Hair color mismatch

## Open questions
- Who sent the letter?
- Why is the gate unlocked?

## Author asks
- Consider slowing act 2
`;
    const items = extractPromisesFromContinuity(text);
    expect(items.some((i) => i.includes("letter"))).toBe(true);
    expect(items.some((i) => i.includes("gate"))).toBe(true);
    // Author asks collected too
    expect(items.some((i) => i.includes("slowing"))).toBe(true);
  });

  it("does NOT grab global ? lines outside Open questions / Author asks", () => {
    const text = `## Contradictions
- Why is her hair brown in ch1 but black in ch3?
- Timeline: did the duel happen before the wedding?

## Continuity flags
- What about the missing dagger?

## Open questions
- Who poisoned the wine?
`;
    const items = extractPromisesFromContinuity(text);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatch(/poisoned/);
    expect(items.some((i) => i.includes("hair"))).toBe(false);
    expect(items.some((i) => i.includes("dagger"))).toBe(false);
    expect(items.some((i) => i.includes("duel"))).toBe(false);
  });

  it("collects Author asks even when not phrased as questions", () => {
    const text = `## Author asks
- Consider slowing act 2
- Add a quieter beat after the chase
`;
    const items = extractPromisesFromContinuity(text);
    expect(items).toHaveLength(2);
    expect(items[0]).toMatch(/slowing/);
    expect(items[1]).toMatch(/quieter beat/);
  });

  it("dedupes case-insensitively and caps length", () => {
    const long = "x".repeat(300);
    const text = `## Open questions
- Who sent the letter?
- who sent the letter?
- ${long}
- Hi
`;
    const items = extractPromisesFromContinuity(text);
    expect(items.filter((i) => /letter/i.test(i))).toHaveLength(1);
    // Too long and too short dropped
    expect(items.every((i) => i.length <= 280)).toBe(true);
    expect(items.every((i) => i.length >= 8)).toBe(true);
  });

  it("attaches sourceLabel per section", () => {
    const text = `## Open questions
- Who left the note?

## Author asks
- Tighten chapter 3
`;
    const detailed = extractPromisesDetailed(text);
    expect(detailed).toHaveLength(2);
    expect(detailed[0].sourceLabel).toBe("Open questions");
    expect(detailed[1].sourceLabel).toBe("Author asks");
  });

  it("handles bare Open questions: heading without #", () => {
    const text = `Open questions:
- Where is the key?
`;
    const items = extractPromisesFromContinuity(text);
    expect(items).toEqual(["Where is the key?"]);
  });
});
