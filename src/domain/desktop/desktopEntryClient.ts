import { invoke } from "@tauri-apps/api/core";
import { isTauri } from "@/ai/proxyClient";

export type DesktopStatus = {
  appimage: string | null;
  installed: boolean;
  execMatches: boolean;
};

const EMPTY_STATUS: DesktopStatus = {
  appimage: null,
  installed: false,
  execMatches: false,
};

function errorText(err: unknown, fallback: string): string {
  if (typeof err === "string" && err.trim()) return err;
  if (err instanceof Error && err.message.trim()) return err.message;
  return fallback;
}

export async function readDesktopStatus(): Promise<DesktopStatus> {
  if (!isTauri()) return EMPTY_STATUS;
  try {
    return await invoke<DesktopStatus>("desktop_status");
  } catch {
    return EMPTY_STATUS;
  }
}

export async function addToAppMenu(): Promise<string> {
  if (!isTauri()) {
    return "Open the DreamCatcher AppImage to add it to the menu.";
  }
  try {
    return await invoke<string>("desktop_install");
  } catch (err) {
    return errorText(err, "Couldn't add DreamCatcher to the app menu.");
  }
}

export async function removeFromAppMenu(): Promise<string> {
  if (!isTauri()) {
    return "Open the DreamCatcher AppImage to change the app menu.";
  }
  try {
    return await invoke<string>("desktop_remove");
  } catch (err) {
    return errorText(err, "Couldn't remove DreamCatcher from the app menu.");
  }
}
