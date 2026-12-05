import { describe, expect, it } from "vitest";
import {
  VOICE_PRIVACY_LINE,
  describeWhisperModel,
  formatBytes,
} from "@/domain/stt/voiceOfflineStatus";

const base = {
  id: "base.en",
  label: "Whisper base.en",
  repo: "Xenova/whisper-base.en",
  approxBytes: 78_000_000,
  present: false,
  path: "/home/u/.local/share/DreamCatcher/models/stt/whisper/Xenova/whisper-base.en",
  missing: ["config.json"],
};

describe("VOICE_PRIVACY_LINE", () => {
  it("states plainly that audio stays on this computer", () => {
    expect(VOICE_PRIVACY_LINE).toMatch(/fully on this computer/i);
    expect(VOICE_PRIVACY_LINE).toMatch(/no audio leaves it/i);
  });
});

describe("formatBytes", () => {
  it("formats MB and GB", () => {
    expect(formatBytes(78_000_000)).toBe("78 MB");
    expect(formatBytes(1_500_000_000)).toBe("1.5 GB");
  });
});

describe("describeWhisperModel", () => {
  it("not installed: says so, says download is one time, gives the folder for side-loading", () => {
    const d = describeWhisperModel(base);
    expect(d.ready).toBe(false);
    expect(d.headline).toMatch(/not installed/i);
    expect(d.detail).toMatch(/one time/i);
    expect(d.detail).toContain(base.path);
    expect(d.detail).toMatch(/copy/i);
  });
  it("installed: works with no internet", () => {
    const d = describeWhisperModel({ ...base, present: true });
    expect(d.ready).toBe(true);
    expect(d.headline).toMatch(/installed/i);
    expect(d.detail).toMatch(/no internet/i);
  });
  it("unknown (web preview): not ready, no path claims", () => {
    const d = describeWhisperModel(null);
    expect(d.ready).toBe(false);
    expect(d.detail).not.toMatch(/\/home/);
  });
});
