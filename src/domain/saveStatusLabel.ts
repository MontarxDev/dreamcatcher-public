/**
 * Honest save clock. A missing timestamp never becomes "just now".
 */
export function formatSavedLabel(
  savedAtMs: number | null | undefined,
  now: number,
): string | null {
  if (savedAtMs == null || !Number.isFinite(savedAtMs)) return null;
  const delta = Math.max(0, now - savedAtMs);
  if (delta < 60_000) return "Saved just now";
  const mins = Math.floor(delta / 60_000);
  if (mins < 60) return `Saved ${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 48) return `Saved ${hours} hr ago`;
  const days = Math.floor(hours / 24);
  return `Saved ${days} days ago`;
}

export function parseSavedAt(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : null;
}

/** Local clock used in the crash note and restored project names. */
export function formatBackupClock(iso: string | null | undefined): string | null {
  const ms = parseSavedAt(iso ?? null);
  if (ms == null) return null;
  const d = new Date(ms);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function crashNoticeMessage(lastBackupAt: string | null | undefined): string {
  const clock = formatBackupClock(lastBackupAt);
  if (!clock) return "DreamCatcher closed unexpectedly.";
  return `DreamCatcher closed unexpectedly. Your work was backed up at ${clock}.`;
}
