import { describe, expect, it } from "vitest";
import { shouldAutoOpenTutorial } from "./shouldAutoOpenTutorial";

const base = {
  hydrated: true,
  tutorialCompleted: false,
  projectCount: 0,
  depsGateOpen: false,
  exclusiveOverlayOpen: false,
};

describe("shouldAutoOpenTutorial", () => {
  it("opens when empty library and not completed", () => {
    expect(shouldAutoOpenTutorial(base)).toBe(true);
  });
  it("does not open when tutorialCompleted", () => {
    expect(shouldAutoOpenTutorial({ ...base, tutorialCompleted: true })).toBe(false);
  });
  it("does not open when any project exists", () => {
    expect(shouldAutoOpenTutorial({ ...base, projectCount: 1 })).toBe(false);
  });
  it("does not open before hydrated", () => {
    expect(shouldAutoOpenTutorial({ ...base, hydrated: false })).toBe(false);
  });
  it("does not open while Dependency Gate overlay is open", () => {
    expect(shouldAutoOpenTutorial({ ...base, depsGateOpen: true })).toBe(false);
  });
  it("does not open when another exclusive overlay is open", () => {
    expect(shouldAutoOpenTutorial({ ...base, exclusiveOverlayOpen: true })).toBe(false);
  });
});
