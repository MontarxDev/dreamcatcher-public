import { beforeEach, describe, expect, it } from "vitest";
import { useSettingsStore } from "./settingsStore";

describe("settingsStore tutorial flags", () => {
  beforeEach(() => {
    useSettingsStore.setState({ tutorialCompleted: false, tutorialVersion: 1 });
  });

  it("defaults tutorialCompleted to false", () => {
    expect(useSettingsStore.getState().tutorialCompleted).toBe(false);
  });

  it("completeTutorial sets tutorialCompleted true", () => {
    useSettingsStore.getState().completeTutorial();
    expect(useSettingsStore.getState().tutorialCompleted).toBe(true);
  });
});
