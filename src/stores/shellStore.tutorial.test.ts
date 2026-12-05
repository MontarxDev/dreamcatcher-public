import { beforeEach, describe, expect, it } from "vitest";
import { useSettingsStore } from "./settingsStore";
import { useShellStore } from "./shellStore";

describe("shellStore tutorial/help overlays", () => {
  beforeEach(() => {
    useShellStore.setState({
      aboutOpen: false,
      tutorialOpen: false,
      helpOpen: false,
    });
    useSettingsStore.setState({ open: false });
  });

  it("setTutorialOpen(true) closes peer overlays and sets tutorialOpen", () => {
    useSettingsStore.setState({ open: true });
    useShellStore.getState().setTutorialOpen(true);
    expect(useShellStore.getState().tutorialOpen).toBe(true);
    expect(useSettingsStore.getState().open).toBe(false);
  });

  it("setHelpOpen(true) works and is exclusive with tutorial", () => {
    useShellStore.getState().setTutorialOpen(true);
    useShellStore.getState().setHelpOpen(true);
    expect(useShellStore.getState().helpOpen).toBe(true);
    expect(useShellStore.getState().tutorialOpen).toBe(false);
  });

  it("setTutorialOpen(true) closes about when open", () => {
    useShellStore.getState().setAboutOpen(true);
    useShellStore.getState().setTutorialOpen(true);
    expect(useShellStore.getState().tutorialOpen).toBe(true);
    expect(useShellStore.getState().aboutOpen).toBe(false);
  });

  it("setTutorialOpen(false) does not open peers", () => {
    useShellStore.getState().setTutorialOpen(true);
    useShellStore.getState().setTutorialOpen(false);
    expect(useShellStore.getState().tutorialOpen).toBe(false);
    expect(useSettingsStore.getState().open).toBe(false);
  });
});
