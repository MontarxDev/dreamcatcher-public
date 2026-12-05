/** @vitest-environment happy-dom */
import { describe, expect, it } from "vitest";
import { getAiSettings } from "@/ai/router";
import { useSettingsStore } from "@/stores/settingsStore";

describe("settingsStore bibleBackgroundModel (item 5)", () => {
  it("defaults to auto", () => {
    expect(useSettingsStore.getInitialState().bibleBackgroundModel).toBe("auto");
  });

  it("sets, trims, reaches the router, and persists", async () => {
    useSettingsStore.getState().setBibleBackgroundModel("  grok-3-fast ");
    expect(useSettingsStore.getState().bibleBackgroundModel).toBe("grok-3-fast");
    expect(getAiSettings().bibleBackgroundModel).toBe("grok-3-fast");
    const saved = JSON.parse(localStorage.getItem("dreamcatcher.settings") ?? "{}");
    expect(saved.state.bibleBackgroundModel).toBe("grok-3-fast");

    useSettingsStore.getState().setBibleBackgroundModel("");
    expect(useSettingsStore.getState().bibleBackgroundModel).toBe("auto");
  });

  it("older or bad saved values fall back to auto", async () => {
    useSettingsStore.setState({ bibleBackgroundModel: "same" });
    localStorage.setItem(
      "dreamcatcher.settings",
      JSON.stringify({ state: { fontSize: 1.1, bibleBackgroundModel: 42 }, version: 0 }),
    );
    await useSettingsStore.persist.rehydrate();
    expect(useSettingsStore.getState().bibleBackgroundModel).toBe("auto");
    expect(getAiSettings().bibleBackgroundModel).toBe("auto");
  });
});
