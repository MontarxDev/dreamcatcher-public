import { describe, expect, it } from "vitest";
import { useSettingsStore } from "@/stores/settingsStore";

describe("settingsStore dictation cleanup", () => {
  it("defaults to light cleanup ON with empty word lists", () => {
    const s = useSettingsStore.getState();
    expect(s.sttDisfluency).toBe("light");
    expect(s.sttKeepWords).toBe("");
    expect(s.sttRemoveWords).toBe("");
  });
  it("can switch to verbatim and full, rejects junk", () => {
    const s = useSettingsStore.getState();
    s.setSttDisfluency("off");
    expect(useSettingsStore.getState().sttDisfluency).toBe("off");
    s.setSttDisfluency("full");
    expect(useSettingsStore.getState().sttDisfluency).toBe("full");
    // @ts-expect-error junk value
    s.setSttDisfluency("banana");
    expect(useSettingsStore.getState().sttDisfluency).toBe("light");
  });
  it("stores word lists", () => {
    const s = useSettingsStore.getState();
    s.setSttKeepWords("hmm");
    s.setSttRemoveWords("basically, actually");
    expect(useSettingsStore.getState().sttKeepWords).toBe("hmm");
    expect(useSettingsStore.getState().sttRemoveWords).toBe("basically, actually");
  });
});

describe("settingsStore repeat collapse + ramble filter", () => {
  it("repeat collapse defaults ON, ramble filter defaults OFF", () => {
    const s = useSettingsStore.getState();
    expect(s.sttRepeats).toBe("on");
    expect(s.sttRambleFilter).toBe(false);
  });
  it("toggles and rejects junk", () => {
    const s = useSettingsStore.getState();
    s.setSttRepeats("off");
    expect(useSettingsStore.getState().sttRepeats).toBe("off");
    // @ts-expect-error junk value
    s.setSttRepeats("banana");
    expect(useSettingsStore.getState().sttRepeats).toBe("on");
    s.setSttRambleFilter(true);
    expect(useSettingsStore.getState().sttRambleFilter).toBe(true);
    s.setSttRambleFilter(false);
  });
});
