/** @vitest-environment happy-dom */
import { describe, expect, it } from "vitest";
import {
  BACKGROUND_BIBLE_DEFAULTS,
  useSettingsStore,
} from "@/stores/settingsStore";

describe("settingsStore background whole-project Bible sync (user-approved defaults)", () => {
  it("defaults: gated, first-time check only parts with new names, 30/day, slow Ollama, pause at 50, 20 creates/day", () => {
    const s = useSettingsStore.getInitialState();
    expect(s.backgroundBibleScan).toBe("gated");
    expect(s.backgroundBibleBackfill).toBe("newNames");
    expect(s.backgroundBibleDailyCalls).toBe(30);
    expect(s.backgroundBibleOllamaPace).toBe("slow");
    expect(s.backgroundBibleQueuePause).toBe(50);
    expect(s.backgroundBibleDailyAutoCreates).toBe(20);
    expect(BACKGROUND_BIBLE_DEFAULTS).toEqual({
      backgroundBibleScan: "gated",
      backgroundBibleBackfill: "newNames",
      backgroundBibleDailyCalls: 30,
      backgroundBibleOllamaPace: "slow",
      backgroundBibleQueuePause: 50,
      backgroundBibleDailyAutoCreates: 20,
    });
  });

  it("setters clamp numbers and persist", () => {
    const st = useSettingsStore.getState();
    st.setBackgroundBibleScan("local");
    st.setBackgroundBibleBackfill("all");
    st.setBackgroundBibleDailyCalls(9999);
    st.setBackgroundBibleOllamaPace("off");
    st.setBackgroundBibleQueuePause(3);
    st.setBackgroundBibleDailyAutoCreates(-4);
    const s = useSettingsStore.getState();
    expect(s.backgroundBibleScan).toBe("local");
    expect(s.backgroundBibleBackfill).toBe("all");
    expect(s.backgroundBibleDailyCalls).toBe(500);
    expect(s.backgroundBibleOllamaPace).toBe("off");
    expect(s.backgroundBibleQueuePause).toBe(10);
    expect(s.backgroundBibleDailyAutoCreates).toBe(0);
    st.setBackgroundBibleDailyCalls(0);
    expect(useSettingsStore.getState().backgroundBibleDailyCalls).toBe(1);
    st.setBackgroundBibleQueuePause(250);
    expect(useSettingsStore.getState().backgroundBibleQueuePause).toBe(100);
    st.setBackgroundBibleDailyCalls(12.6);
    expect(useSettingsStore.getState().backgroundBibleDailyCalls).toBe(13);
    const saved = JSON.parse(localStorage.getItem("dreamcatcher.settings") ?? "{}");
    expect(saved.state).toMatchObject({
      backgroundBibleScan: "local",
      backgroundBibleBackfill: "all",
      backgroundBibleDailyCalls: 13,
      backgroundBibleOllamaPace: "off",
      backgroundBibleQueuePause: 100,
      backgroundBibleDailyAutoCreates: 0,
    });
  });

  it("older saves (no fields) get the defaults; bad values fall back", async () => {
    localStorage.setItem(
      "dreamcatcher.settings",
      JSON.stringify({ state: { fontSize: 1.1 }, version: 0 }),
    );
    await useSettingsStore.persist.rehydrate();
    expect(useSettingsStore.getState()).toMatchObject(BACKGROUND_BIBLE_DEFAULTS);

    localStorage.setItem(
      "dreamcatcher.settings",
      JSON.stringify({
        state: {
          backgroundBibleScan: "sometimes",
          backgroundBibleBackfill: 7,
          backgroundBibleDailyCalls: "lots",
          backgroundBibleOllamaPace: null,
          backgroundBibleQueuePause: 5000,
          backgroundBibleDailyAutoCreates: Number.NaN,
        },
        version: 0,
      }),
    );
    await useSettingsStore.persist.rehydrate();
    const s = useSettingsStore.getState();
    expect(s.backgroundBibleScan).toBe("gated");
    expect(s.backgroundBibleBackfill).toBe("newNames");
    expect(s.backgroundBibleDailyCalls).toBe(30);
    expect(s.backgroundBibleOllamaPace).toBe("slow");
    expect(s.backgroundBibleQueuePause).toBe(100);
    expect(s.backgroundBibleDailyAutoCreates).toBe(20);
  });
});
