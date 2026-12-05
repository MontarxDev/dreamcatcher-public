import { describe, expect, it } from "vitest";
import {
  aiCallsLeft,
  autoCreatesLeft,
  estTokens,
  localDay,
  nextLocalMidnight,
  usageDelta,
} from "@/domain/bibleScan/budget";
import type { ScanLedger } from "@/domain/bibleScan/types";

const ledger = (p: Partial<ScanLedger> = {}): ScanLedger => ({
  projectId: "p1",
  day: "2026-09-25",
  aiCalls: 0,
  estInTokens: 0,
  estOutTokens: 0,
  autoCreates: 0,
  ...p,
});

describe("budget", () => {
  it("localDay uses the local calendar date, not UTC", () => {
    // 03:30 UTC on the 26th is still 22:30 on the 25th in Chicago (CDT).
    expect(localDay(new Date("2026-09-26T03:30:00Z"), "America/Chicago")).toBe("2026-09-25");
    expect(localDay(new Date("2026-09-26T05:30:00Z"), "America/Chicago")).toBe("2026-09-26");
    expect(localDay(new Date(2026, 0, 5, 12))).toBe("2026-01-05");
  });

  it("estimates tokens as ceil(chars / 4)", () => {
    expect(estTokens(0)).toBe(0);
    expect(estTokens(1)).toBe(1);
    expect(estTokens(4001)).toBe(1001);
    expect(estTokens(-3)).toBe(0);
  });

  it("caps: AI calls and auto-creates left today", () => {
    expect(aiCallsLeft(ledger({ aiCalls: 28 }), 30)).toBe(2);
    expect(aiCallsLeft(ledger({ aiCalls: 31 }), 30)).toBe(0);
    expect(autoCreatesLeft(ledger({ autoCreates: 5 }), 20)).toBe(15);
    expect(autoCreatesLeft(ledger({ autoCreates: 25 }), 20)).toBe(0);
    expect(autoCreatesLeft(ledger(), 0)).toBe(0);
  });

  it("usage delta counts a background→main retry as a second call", () => {
    const one = usageDelta({ projectId: "p1", day: "d", aiCalled: true, retried: false, promptChars: 4000, replyChars: 400, autoCreates: 2 });
    expect(one).toEqual({ projectId: "p1", day: "d", aiCalls: 1, estInTokens: 1000, estOutTokens: 100, autoCreates: 2 });
    const two = usageDelta({ projectId: "p1", day: "d", aiCalled: true, retried: true, promptChars: 4000, replyChars: 400, autoCreates: 0 });
    expect(two.aiCalls).toBe(2);
    expect(two.estInTokens).toBe(2000);
    const local = usageDelta({ projectId: "p1", day: "d", aiCalled: false, retried: false, promptChars: 0, replyChars: 0, autoCreates: 3 });
    expect(local).toMatchObject({ aiCalls: 0, estInTokens: 0, autoCreates: 3 });
  });

  it("nextLocalMidnight is the start of the next local day", () => {
    const n = nextLocalMidnight(new Date(2026, 8, 25, 17, 20));
    expect(n.getDate()).toBe(26);
    expect(n.getHours()).toBe(0);
    expect(n.getMinutes()).toBe(0);
  });
});
