/** @vitest-environment happy-dom */
import { beforeEach, describe, expect, it } from "vitest";
import { useSettingsStore } from "@/stores/settingsStore";

describe("home ambient background setting", () => {
  beforeEach(() => {
    useSettingsStore.setState({ homeAmbient: false });
  });

  it("defaults off and only turns on when the writer asks", () => {
    expect(useSettingsStore.getState().homeAmbient).toBe(false);
    useSettingsStore.getState().setHomeAmbient(true);
    expect(useSettingsStore.getState().homeAmbient).toBe(true);
    useSettingsStore.getState().setHomeAmbient(false);
    expect(useSettingsStore.getState().homeAmbient).toBe(false);
  });
});
