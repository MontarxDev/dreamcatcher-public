import { describe, expect, it } from "vitest";
import { meterScale, scaleFromPercent } from "@/components/ui/MeterBar";

describe("MeterBar scale", () => {
  it("clamps and converts percents without using width", () => {
    expect(meterScale(1.4)).toBe(1);
    expect(meterScale(-2)).toBe(0);
    expect(scaleFromPercent("70%")).toBeCloseTo(0.7);
    expect(scaleFromPercent("12%")).toBeCloseTo(0.12);
  });
});
