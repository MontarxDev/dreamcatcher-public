/**
 * Keyboard fallback for the native File-menu accelerators on Linux/Windows.
 *
 * Live AppImage (6648a8a, Linux): Ctrl+Q with the editor focused did nothing,
 * while the window X (same close-requested flush) worked. The accelerators
 * live in a GTK accel group on the window; whether they fire depends on the
 * GTK/WebKitGTK build, the window manager / input method and how the key
 * event is delivered (on Xvfb, real XTEST key presses fired the accelerator,
 * but events sent straight to the window were dropped by GTK and never fired
 * it). Rather than depend on that, the page handles Ctrl+Q / Ctrl+N /
 * Ctrl+Shift+H itself (F11 already had a page-level handler), running exactly
 * the menu's paths (Quit → Rust `app_quit` → main window close →
 * flushOnClose).
 *
 * macOS is excluded: the Cmd menu handles its key equivalents natively.
 * If both the accelerator and the page see the key, the action still runs
 * once: menu events and keys share one de-duplicating dispatcher, and
 * overlapping close requests share one close-flush (flushOnClose.ts).
 */

export type MenuShortcutAction =
  | "quit"
  | "new-project"
  | "open-home"
  | "focus-mode"
  | "find"
  | "replace"
  | "new-chapter";

export type ShortcutKeyEvent = {
  key: string;
  code?: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
  repeat?: boolean;
};

export function isMacPlatform(platform: string): boolean {
  return /mac|iphone|ipad|ipod/i.test(platform);
}

/** Letter for the shortcut: layout key if Latin, else the physical key. */
function letterOf(e: ShortcutKeyEvent): string {
  const k = e.key.toLowerCase();
  if (/^[a-z]$/.test(k)) return k;
  const m = /^Key([A-Z])$/.exec(e.code ?? "");
  return m ? m[1]!.toLowerCase() : "";
}

export function matchMenuShortcut(
  e: ShortcutKeyEvent,
  platform: string,
): MenuShortcutAction | null {
  if (isMacPlatform(platform)) return null;
  if (!e.ctrlKey || e.metaKey || e.altKey || e.repeat) return null;
  const letter = letterOf(e);
  if (!e.shiftKey && letter === "q") return "quit";
  if (!e.shiftKey && letter === "n") return "new-project";
  if (e.shiftKey && letter === "h") return "open-home";
  if (e.shiftKey && letter === "n") return "new-chapter";
  return null;
}

/**
 * Ctrl/Cmd+F → Find, Ctrl/Cmd+H → Replace (project-wide Find & Replace).
 * The page claims the key so the browser's own Find and History never fire,
 * and a Linux text field does not treat Ctrl+H as Backspace. Shift and Alt
 * combinations are left alone.
 */
export function matchFindShortcut(e: ShortcutKeyEvent): "find" | "replace" | null {
  if (e.repeat || e.shiftKey || e.altKey) return null;
  if (!(e.ctrlKey || e.metaKey) || (e.ctrlKey && e.metaKey)) return null;
  const letter = letterOf(e);
  if (letter === "f") return "find";
  if (letter === "h") return "replace";
  return null;
}

/**
 * Runs each action's handler at most once per `dedupeMs`, whether it came
 * from the native menu event or the keyboard fallback.
 */
export function createMenuActionDispatcher(
  handlers: Partial<Record<MenuShortcutAction, () => void>>,
  opts: { now?: () => number; dedupeMs?: number } = {},
): (action: MenuShortcutAction) => boolean {
  const now = opts.now ?? (() => Date.now());
  const dedupeMs = opts.dedupeMs ?? 600;
  const lastAt = new Map<MenuShortcutAction, number>();
  return (action) => {
    const handler = handlers[action];
    if (!handler) return false;
    const t = now();
    const prev = lastAt.get(action);
    if (prev !== undefined && t - prev < dedupeMs) return false;
    lastAt.set(action, t);
    handler();
    return true;
  };
}

/**
 * Single-flight quit: one close request at a time (plus a short cooldown), so
 * a held or double-pressed Ctrl+Q can't queue several closes. After the
 * close settles, pressing again is allowed — that is how the user confirms
 * "quit anyway" when the close-flush cancelled the first close.
 */
export function createQuitRequester(
  close: () => Promise<void>,
  opts: { cooldownMs?: number } = {},
): () => Promise<boolean> {
  const cooldownMs = opts.cooldownMs ?? 800;
  let busy = false;
  return async () => {
    if (busy) return false;
    busy = true;
    let ok = false;
    try {
      await close();
      ok = true;
    } catch (err) {
      console.error("Quit failed", err);
    } finally {
      if (cooldownMs > 0) setTimeout(() => (busy = false), cooldownMs);
      else busy = false;
    }
    return ok;
  };
}

/** Same path as the native File → Quit item (src-tauri `app_quit`). */
export const requestAppQuit = createQuitRequester(async () => {
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("app_quit");
});
