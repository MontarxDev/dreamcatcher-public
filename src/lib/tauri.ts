/** True when running inside the Tauri desktop WebView (not browser/Vite/Vitest). */
export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}
