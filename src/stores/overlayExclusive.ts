export type OverlayId =
  | "settings"
  | "bible"
  | "draft"
  | "canvas"
  | "worldMap"
  | "storyTools"
  | "recycle"
  | "find"
  | "analyze"
  | "promise"
  | "about"
  | "tutorial"
  | "help"
  | "whatsNew"
  | "newProject"
  | "writeSettings"
  | "deps"
  | "pov";

const closers = new Map<OverlayId, () => void>();

export function registerOverlayCloser(id: OverlayId, close: () => void): void {
  closers.set(id, close);
}

/** Close every exclusive overlay except `keep`. Confirm dialogs are not registered. */
export function closePeerOverlays(keep: OverlayId): void {
  for (const [id, close] of closers) {
    if (id !== keep) close();
  }
}

export function closeAllOverlays(): void {
  for (const close of closers.values()) close();
}
