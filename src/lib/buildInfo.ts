/**
 * Filled in by Vite at build time (`VITE_DC_COMMIT`, `VITE_DC_DATE`).
 * Tests and a dev server that didn't inject them say "dev".
 */
export const BUILD_COMMIT = import.meta.env.VITE_DC_COMMIT?.trim() || "dev";
export const BUILD_DATE = import.meta.env.VITE_DC_DATE?.trim() || "";

export function buildLine(commit = BUILD_COMMIT, date = BUILD_DATE): string {
  if (date) return `Build ${commit} · ${date}`;
  return `Build ${commit}`;
}
