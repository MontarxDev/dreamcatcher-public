/**
 * Writing goals (pure). Project word goal + optional deadline → a daily target.
 * Streaks are opt-in and only ever count up: a missed day just shows nothing.
 */

export type ProjectGoal = {
  targetWords: number;
  /** YYYY-MM-DD (local), inclusive. */
  deadline?: string;
  showStreak?: boolean;
};

export type GoalDay = { date: string; startWords: number };

export function localDate(d = new Date()): string {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

/** Days from today to deadline inclusive (today counts). ≥1, or null without a deadline. */
export function daysLeft(today: string, deadline?: string): number | null {
  if (!deadline) return null;
  const a = Date.parse(`${today}T00:00:00`);
  const b = Date.parse(`${deadline}T00:00:00`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(1, Math.round((b - a) / 86_400_000) + 1);
}

/**
 * Words to write today. Uses words at the START of today so the target does not
 * shrink while you write. null without a deadline.
 */
export function dailyTarget(goal: ProjectGoal, startOfTodayWords: number, today: string): number | null {
  const left = daysLeft(today, goal.deadline);
  if (left == null) return null;
  const remaining = Math.max(0, goal.targetWords - startOfTodayWords);
  return Math.ceil(remaining / left);
}

/** Consecutive days with words written, ending today (or yesterday if nothing yet today). */
export function streak(history: Record<string, number>, today: string): number {
  const d = new Date(`${today}T12:00:00`);
  if (!(history[today]! > 0)) d.setDate(d.getDate() - 1);
  let n = 0;
  for (;;) {
    const k = localDate(d);
    if (history[k]! > 0) {
      n++;
      d.setDate(d.getDate() - 1);
    } else break;
  }
  return n;
}

export function formatClock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
