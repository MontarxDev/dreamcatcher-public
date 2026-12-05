import { describe, expect, it } from "vitest";
import { aiPauseLine, autoCreatesLine, chapterLine, chipText, recheckConfirmText, todayLine, tokens } from "@/domain/bibleScan/statusText";
import { INITIAL_SCAN_STATUS, type BibleScanStatus } from "@/stores/bibleScanStore";

const base = (p: Partial<BibleScanStatus> = {}): BibleScanStatus => ({
  ...INITIAL_SCAN_STATUS,
  projectId: "p1",
  state: "idle",
  counts: { chapters: 12, hidden: 1, empty: 1, upToDate: 7, localOnly: 2, waiting: 1, failed: 0, aiOwedParts: 3 },
  today: { day: "2026-09-25", aiCalls: 4, cap: 30, estIn: 12_345, estOut: 640, autoCreates: 2, autoCap: 20 },
  ...p,
});

describe("chip wording", () => {
  it("hidden when the engine is off (setting off / Bible off / no project)", () => {
    expect(chipText(base({ state: "off" }))).toBeNull();
    expect(chipText(base({ projectId: null }))).toBeNull();
  });

  it("idle: honest counts N/M over checkable chapters; hidden count in the tooltip", () => {
    const c = chipText(base())!;
    expect(c.text).toBe("Bible ✓ 7/10 chapters");
    expect(c.tooltip).toContain("1 hidden from AI (skipped)");
    expect(c.tooltip).toContain("2 checked locally (AI check pending)");
    expect(c.text).not.toMatch(/%/);
  });

  it("scanning: chapter, part and tier", () => {
    expect(chipText(base({ state: "scanning", current: { docId: "d", title: "Chapter 4: Guild", part: 2, parts: 3, tier: "ai" } }))!.text).toBe(
      "Bible · checking Chapter 4: Guild (part 2 of 3) · AI",
    );
    expect(chipText(base({ state: "scanning", current: { docId: "d", title: "Ch 2", part: 1, parts: 1, tier: "local" } }))!.text).toBe(
      "Bible · checking Ch 2 · local",
    );
  });

  it("AI tier pauses and user pause", () => {
    expect(chipText(base({ aiReason: "offline" }))!.text).toBe("Bible · names checked locally · AI offline");
    expect(chipText(base({ aiReason: "queue_full", reviewPending: 50 }))!.text).toBe("Bible · paused: 50 items waiting in Review");
    expect(chipText(base({ aiReason: "queue_full", reviewPending: 1 }))!.text).toBe("Bible · paused: 1 item waiting in Review");
    expect(chipText(base({ aiReason: "budget", today: { ...base().today, aiCalls: 30 } }))!.text).toBe(
      "Bible · AI paused: daily limit reached (30 of 30) · resumes tomorrow",
    );
    // Limit lowered below today's usage: never "31/30".
    expect(chipText(base({ aiReason: "budget", today: { ...base().today, aiCalls: 31, cap: 10 } }))!.text).toBe(
      "Bible · AI paused: daily limit of 10 reached · resumes tomorrow",
    );
    expect(chipText(base({ state: "paused" }))!.text).toBe("Bible · paused by you");
  });
});

describe("chip wording edge cases", () => {
  it("singular chapter and no checkable chapters", () => {
    const one = base({ counts: { ...base().counts, chapters: 1, hidden: 0, empty: 0, upToDate: 1, localOnly: 0, waiting: 0 } });
    expect(chipText(one)!.text).toBe("Bible ✓ 1/1 chapter");
    expect(chipText(one)!.tooltip).toBe("1 of 1 chapter up to date");
    const none = base({ counts: { ...base().counts, chapters: 2, hidden: 1, empty: 1, upToDate: 0, localOnly: 0, waiting: 0 } });
    expect(chipText(none)!.text).toBe("Bible · no chapters to check");
    expect(chipText(none)!.tooltip).not.toMatch(/0 of 0/);
    const zero = base({ counts: { chapters: 0, hidden: 0, empty: 0, upToDate: 0, localOnly: 0, waiting: 0, failed: 0, aiOwedParts: 0 } });
    expect(chipText(zero)!.text).toBe("Bible · no chapters to check");
  });

  it("offline chip keeps the progress in the tooltip, singular/plural correct", () => {
    const c = chipText(base({ aiReason: "offline" }))!;
    expect(c.tooltip).toMatch(/^7\/10 chapters · 7 of 10 chapters up to date/);
  });
});

describe("panel lines", () => {
  it("today line: used of limit, token numbers labelled as estimates and rounded", () => {
    expect(todayLine(base())).toBe(
      "AI checks today: 4 of 30 · ~12k tokens sent, ~640 received (estimated from text length; your provider's bill may differ)",
    );
    expect(todayLine(base({ today: { ...base().today, estOut: 206, estIn: 3_812 } }))).toContain("~3.8k tokens sent, ~210 received");
    expect(todayLine(base({ today: { ...base().today, aiCalls: 0, estIn: 0, estOut: 0 } }))).toBe("AI checks today: 0 of 30");
    expect(todayLine(base({ today: { ...base().today, aiCalls: 1, estIn: 900, estOut: 7 } }))).toContain("AI checks today: 1 of 30 · ~900 tokens sent, ~7 received");
    expect(todayLine(base({ today: { ...base().today, aiCalls: 30 } }))).toMatch(/^AI checks today: 30 of 30 \(daily limit reached, resumes tomorrow\)/);
    expect(todayLine(base({ today: { ...base().today, aiCalls: 31, cap: 10 } }))).toMatch(/^AI checks today: 31 \(limit 10 reached, resumes tomorrow\)/);
  });

  it("tokens: rounded to a sensible precision", () => {
    expect(tokens(7)).toBe("7");
    expect(tokens(206)).toBe("210");
    expect(tokens(640)).toBe("640");
    expect(tokens(995)).toBe("1.0k");
    expect(tokens(3_812)).toBe("3.8k");
    expect(tokens(12_345)).toBe("12k");
  });

  it("auto-create line: 'N of 20', never 'N/0'; limit 0 and limit reached are explicit", () => {
    const t = base().today;
    expect(autoCreatesLine({ ...t, autoCreates: 4, autoCap: 20 })).toBe(
      "New cards added automatically today: 4 of 20. After that, new names go to Review.",
    );
    expect(autoCreatesLine({ ...t, autoCreates: 0, autoCap: 20 })).toBe(
      "New cards added automatically today: 0 of 20. After that, new names go to Review.",
    );
    expect(autoCreatesLine({ ...t, autoCreates: 20, autoCap: 20 })).toBe(
      "Daily limit for new cards reached (20 of 20). New names go to Review until tomorrow.",
    );
    expect(autoCreatesLine({ ...t, autoCreates: 4, autoCap: 3 })).toBe(
      "Daily limit for new cards reached (4 added today, limit 3). New names go to Review until tomorrow.",
    );
    expect(autoCreatesLine({ ...t, autoCreates: 0, autoCap: 0 })).toBe(
      "Adding new cards automatically is off (limit 0 in Settings). New names go to Review.",
    );
    expect(autoCreatesLine({ ...t, autoCreates: 4, autoCap: 0 })).toBe(
      "Adding new cards automatically is off (limit 0 in Settings; 4 added earlier today). New names go to Review.",
    );
    expect(autoCreatesLine({ ...t, autoCreates: 1, autoCap: 0 })).toContain("1 added earlier today");
    for (const [n, cap] of [[4, 0], [0, 0], [4, 20], [20, 20], [4, 3]]) {
      expect(autoCreatesLine({ ...t, autoCreates: n!, autoCap: cap! })).not.toMatch(/\d\/\d/);
    }
  });

  it("panel AI pause line never repeats 'checked locally'", () => {
    expect(aiPauseLine("offline", base())).toBe("AI checks paused: AI offline. New names are still checked locally.");
    expect(aiPauseLine("budget", base({ today: { ...base().today, aiCalls: 30 } }))).toBe(
      "AI checks paused: daily limit reached (30 of 30), resumes tomorrow. New names are still checked locally.",
    );
    expect(aiPauseLine("breaker", base())).toBe(
      "AI checks paused after 3 errors in a row. Press Resume AI checks to try again. New names are still checked locally.",
    );
    expect(aiPauseLine("queue_full", base({ reviewPending: 50 }))).toBe(
      "Paused: 50 items waiting in Review. Parts with new names wait until you review some; parts without new names are still checked.",
    );
    for (const r of ["offline", "no_key", "mode_local", "ollama_off", "breaker", "budget"] as const) {
      expect(aiPauseLine(r, base()).match(/checked locally/g)?.length ?? 0).toBeLessThanOrEqual(1);
    }
  });

  it("Re-check all confirm: estimates labelled, days computed from calls left today", () => {
    const e = { parts: 12, estInTokens: 3_812, maxOutTokens: 9_600, callsLeftToday: 26, hidden: 1, model: "grok-3-mini" };
    const all = recheckConfirmText(e, 30);
    expect(all).toContain("12 parts will be asked again, one at a time, with grok-3-mini.");
    expect(all).toContain("~3.8k tokens sent and at most ~9.6k received (estimated from text length");
    expect(all).toContain("26 of 30 AI checks left today, enough for all of them.");
    expect(all).toContain("1 chapter hidden from AI stays skipped.");
    expect(all).not.toMatch(/about ~/);
    // 40 parts, 5 left today, 30 per day → 5 today + 30 tomorrow + 5 the day after = 3 days.
    const more = recheckConfirmText({ ...e, parts: 40, callsLeftToday: 5, hidden: 2 }, 30);
    expect(more).toContain("5 of 30 AI checks left today; the other 35 parts continue over the next 2 days (about 3 days in total).");
    expect(more).toContain("2 chapters hidden from AI stay skipped.");
    const none = recheckConfirmText({ ...e, parts: 31, callsLeftToday: 0, hidden: 0 }, 30);
    expect(none).toContain("No AI checks left today (limit 30), so this starts tomorrow and takes about 2 days.");
    expect(none).not.toMatch(/hidden/);
    expect(recheckConfirmText({ ...e, parts: 1, callsLeftToday: 1, model: null }, 30)).toContain("1 part will be asked again, one at a time.");
    expect(recheckConfirmText({ ...e, parts: 0 }, 30)).toBe("There are no chapter parts to check. Chapters hidden from AI are always skipped.");
  });

  it("per-chapter lines", () => {
    expect(chapterLine({ docId: "a", title: "A", kind: "hidden", parts: 0 })).toBe("Hidden from AI · skipped");
    expect(chapterLine({ docId: "a", title: "A", kind: "local", parts: 2, reason: "offline" })).toBe(
      "Checked locally · AI check pending (AI offline) · 2 parts",
    );
    expect(chapterLine({ docId: "a", title: "A", kind: "ai_not_needed", parts: 1 })).toBe("Checked locally · no new names");
    expect(chapterLine({ docId: "a", title: "A", kind: "ai", parts: 1, aiModel: "grok-3-mini" })).toBe("AI-checked · grok-3-mini");
    expect(chapterLine({ docId: "a", title: "A", kind: "empty", parts: 0 })).toBe("Empty · nothing to check");
    expect(chapterLine({ docId: "a", title: "A", kind: "waiting", parts: 1 })).toBe("Waiting for a check");
    expect(chapterLine({ docId: "a", title: "A", kind: "waiting", parts: 3, partsDone: 1 })).toBe("Waiting for a check · 1 of 3 parts done");
    expect(chapterLine({ docId: "a", title: "A", kind: "waiting", parts: 3, partsDone: 0 })).toBe("Waiting for a check · 3 parts");
    expect(chapterLine({ docId: "a", title: "A", kind: "waiting_edit", parts: 2 })).toBe(
      "Waiting while you edit (or a quiet update is pending) · 2 parts",
    );
    expect(chapterLine({ docId: "a", title: "A", kind: "failed", parts: 1, reason: "error:HTTP 500 upstream" })).toBe(
      "AI check failed (HTTP 500 upstream) · will retry",
    );
    expect(chapterLine({ docId: "a", title: "A", kind: "failed", parts: 1, reason: null })).toBe("AI check failed · will retry");
    expect(chapterLine({ docId: "a", title: "A", kind: "local", parts: 1, reason: "weird" })).toBe("Checked locally · AI check pending");
  });
});

describe("import hold wording", () => {
  it("is honest: names local, cloud waits for your OK, nothing sent", () => {
    expect(chipText(base({ aiReason: "import_hold" }))!.text).toBe("Bible · names checked locally · cloud AI waiting for your OK");
    expect(aiPauseLine("import_hold", base())).toMatch(/Nothing has been sent to the cloud/);
  });
});

describe("chipText while starting with the AI unavailable (QA r4)", () => {
  it("says AI offline instead of a bare 'starting'", () => {
    const c = chipText(base({ state: "starting", aiReason: "offline" }));
    expect(c?.text).toBe("Bible · names checked locally · AI offline");
    expect(c?.tooltip).toMatch(/AI offline/);
  });
  it("keeps the plain starting text when the AI is available", () => {
    expect(chipText(base({ state: "starting", aiReason: null }))?.text).toBe("Bible · background sync starting");
  });
});
