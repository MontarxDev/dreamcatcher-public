/**
 * The background engine's AI call in flight (at most one app-wide). The idle
 * path waits for it before starting its own background call, and the engine
 * waits for the idle path's (router background counter), so two background
 * AI calls never overlap.
 */
let current: Promise<void> | null = null;

export function engineAiCallInFlight(): boolean {
  return current !== null;
}

/** Engine: register the call synchronously, before its first await. */
export function trackEngineAiCall<T>(run: Promise<T>): Promise<T> {
  const settled = run.then(
    () => undefined,
    () => undefined,
  );
  current = settled;
  void settled.then(() => {
    if (current === settled) current = null;
  });
  return run;
}

/** Resolves when no engine AI call is in flight. Never rejects. */
export async function waitForEngineAiCall(): Promise<void> {
  while (current) await current;
}

export function __resetEngineFlightForTests(): void {
  current = null;
}
