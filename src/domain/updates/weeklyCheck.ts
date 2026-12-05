/** Seven days. Weekly checks never run unless the user turned the toggle on. */
export const UPDATE_CHECK_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000;

export function shouldRunWeeklyCheck(input: {
  enabled: boolean;
  lastCheckedAt: number | null;
  now: number;
}): boolean {
  if (!input.enabled) return false;
  if (input.lastCheckedAt == null || !Number.isFinite(input.lastCheckedAt)) return true;
  return input.now - input.lastCheckedAt >= UPDATE_CHECK_INTERVAL_MS;
}
