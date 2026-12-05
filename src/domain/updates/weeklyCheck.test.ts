import { describe, expect, it } from "vitest";
import { shouldRunWeeklyCheck, UPDATE_CHECK_INTERVAL_MS } from "@/domain/updates/weeklyCheck";

describe("weekly update check", () => {
  const now = 1_700_000_000_000;

  it("never runs while the toggle is off", () => {
    expect(shouldRunWeeklyCheck({ enabled: false, lastCheckedAt: null, now })).toBe(false);
    expect(
      shouldRunWeeklyCheck({
        enabled: false,
        lastCheckedAt: now - UPDATE_CHECK_INTERVAL_MS * 4,
        now,
      }),
    ).toBe(false);
  });

  it("runs when the toggle is on and a week has passed", () => {
    expect(shouldRunWeeklyCheck({ enabled: true, lastCheckedAt: null, now })).toBe(true);
    expect(
      shouldRunWeeklyCheck({
        enabled: true,
        lastCheckedAt: now - UPDATE_CHECK_INTERVAL_MS,
        now,
      }),
    ).toBe(true);
    expect(
      shouldRunWeeklyCheck({
        enabled: true,
        lastCheckedAt: now - UPDATE_CHECK_INTERVAL_MS + 1,
        now,
      }),
    ).toBe(false);
  });
});
