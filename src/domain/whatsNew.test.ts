import { describe, expect, it } from "vitest";
import { CHANGELOG } from "@/content/changelog";
import { APP_VERSION } from "@/lib/appVersion";
import { shouldShowWhatsNew } from "@/domain/whatsNew";

describe("What's new", () => {
  it("opens once after the version changes and stays dismissed", () => {
    expect(shouldShowWhatsNew("", APP_VERSION)).toBe(true);
    expect(shouldShowWhatsNew(undefined, APP_VERSION)).toBe(true);
    expect(shouldShowWhatsNew("0.1.0", APP_VERSION)).toBe(true);
    expect(shouldShowWhatsNew(APP_VERSION, APP_VERSION)).toBe(false);
  });

  it("does not open a version that has no notes", () => {
    expect(shouldShowWhatsNew("", "9.9.9", CHANGELOG)).toBe(false);
  });

  it("seeds the current version with the recent notes", () => {
    const entry = CHANGELOG.find((item) => item.version === APP_VERSION);
    expect(entry).toBeTruthy();
    const titles = entry?.items.map((item) => item.title);
    expect(titles).toEqual([
      "A prettier first-run tour",
      "Sturdier AI replies",
    ]);
    for (const item of entry?.items ?? []) {
      expect(item.body.trim().length).toBeGreaterThan(20);
    }
  });
});
