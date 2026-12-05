/** @vitest-environment happy-dom */
import { describe, expect, it } from "vitest";
import { useSettingsStore } from "@/stores/settingsStore";

describe("settingsStore quietBibleUpdates", () => {
  it("defaults to true", () => {
    expect(useSettingsStore.getInitialState().quietBibleUpdates).toBe(true);
    expect(useSettingsStore.getState().quietBibleUpdates).toBe(true);
  });

  it("toggles via setQuietBibleUpdates and persists with other settings", async () => {
    useSettingsStore.getState().setQuietBibleUpdates(false);
    expect(useSettingsStore.getState().quietBibleUpdates).toBe(false);
    const saved = JSON.parse(localStorage.getItem("dreamcatcher.settings") ?? "{}");
    expect(saved.state.quietBibleUpdates).toBe(false);

    // Rehydrate from storage keeps the saved value.
    useSettingsStore.setState({ quietBibleUpdates: true });
    localStorage.setItem("dreamcatcher.settings", JSON.stringify(saved));
    await useSettingsStore.persist.rehydrate();
    expect(useSettingsStore.getState().quietBibleUpdates).toBe(false);

    useSettingsStore.getState().setQuietBibleUpdates(true);
    expect(useSettingsStore.getState().quietBibleUpdates).toBe(true);
  });

  it("older saved settings without the key fall back to true", async () => {
    localStorage.setItem(
      "dreamcatcher.settings",
      JSON.stringify({ state: { fontSize: 1.1 }, version: 0 }),
    );
    useSettingsStore.setState({ quietBibleUpdates: true });
    await useSettingsStore.persist.rehydrate();
    expect(useSettingsStore.getState().quietBibleUpdates).toBe(true);
  });
});
