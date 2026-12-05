/**
 * Run work after the browser has had a turn to paint. A macrotask yields
 * past the current render so startup IPC (backups, crash log, update check)
 * does not sit in front of the first interactive frame.
 */
export function afterFirstPaint(run: () => void | (() => void)): () => void {
  let cancelled = false;
  let stop: void | (() => void);
  const id = window.setTimeout(() => {
    if (cancelled) return;
    stop = run() ?? undefined;
  }, 0);
  return () => {
    cancelled = true;
    window.clearTimeout(id);
    if (typeof stop === "function") stop();
  };
}
