import type { ScanLedger } from "@/domain/bibleScan/types";

/**
 * Local calendar date `YYYY-MM-DD` (the ledger day). `timeZone` defaults to
 * the machine's zone, so the daily limit resets at the user's midnight.
 */
export function localDay(d: Date = new Date(), timeZone?: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Start of the next local day (when the daily limit resets). */
export function nextLocalMidnight(d: Date = new Date()): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 0, 0);
}

/**
 * Token estimate from text length (no adapter reports usage): ceil(chars/4).
 * The UI must say it is an estimate.
 */
export function estTokens(chars: number): number {
  return chars > 0 ? Math.ceil(chars / 4) : 0;
}

export function aiCallsLeft(ledger: Pick<ScanLedger, "aiCalls">, cap: number): number {
  return Math.max(0, cap - ledger.aiCalls);
}

export function autoCreatesLeft(ledger: Pick<ScanLedger, "autoCreates">, cap: number): number {
  return Math.max(0, cap - ledger.autoCreates);
}

/**
 * Ledger delta for one engine run. A background→main model retry is a second
 * request (counted twice, input estimated twice).
 */
export function usageDelta(opts: {
  projectId: string;
  day: string;
  aiCalled: boolean;
  retried: boolean;
  promptChars: number;
  replyChars: number;
  autoCreates: number;
}): ScanLedger {
  const calls = opts.aiCalled ? (opts.retried ? 2 : 1) : 0;
  return {
    projectId: opts.projectId,
    day: opts.day,
    aiCalls: calls,
    estInTokens: calls ? estTokens(opts.promptChars) * calls : 0,
    estOutTokens: calls ? estTokens(opts.replyChars) : 0,
    autoCreates: Math.max(0, opts.autoCreates),
  };
}
