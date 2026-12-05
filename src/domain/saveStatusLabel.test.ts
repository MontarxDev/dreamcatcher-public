import { describe, expect, it } from "vitest";
import {
  crashNoticeMessage,
  formatSavedLabel,
} from "@/domain/saveStatusLabel";

describe("honest save label", () => {
  const now = Date.parse("2026-10-18T12:00:00Z");

  it("says just now only inside the first minute", () => {
    expect(formatSavedLabel(now, now)).toBe("Saved just now");
    expect(formatSavedLabel(now - 59_000, now)).toBe("Saved just now");
  });

  it("says how many minutes ago", () => {
    expect(formatSavedLabel(now - 2 * 60_000, now)).toBe("Saved 2 min ago");
    expect(formatSavedLabel(now - 2 * 60_000 - 5_000, now)).toBe("Saved 2 min ago");
  });

  it("does not invent a save time", () => {
    expect(formatSavedLabel(null, now)).toBeNull();
    expect(formatSavedLabel(Number.NaN, now)).toBeNull();
  });
});

describe("crash notice", () => {
  it("names the backup time and does not invent one", () => {
    const msg = crashNoticeMessage("2026-10-18T08:10:00Z");
    expect(msg.startsWith("DreamCatcher closed unexpectedly. Your work was backed up at ")).toBe(
      true,
    );
    expect(msg).toMatch(/2026-10-18 \d{2}:10/);
    expect(crashNoticeMessage(null)).toBe("DreamCatcher closed unexpectedly.");
  });
});
