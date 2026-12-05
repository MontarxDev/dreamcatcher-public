import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { isTauri } from "@/ai/proxyClient";

export type UpdateOutcome =
  | "up_to_date"
  | "available"
  | "unreachable"
  | "no_stable"
  | "desktop_only";

export type UpdateCheck = {
  outcome: UpdateOutcome;
  message: string;
  latestVersion: string | null;
  pageUrl: string | null;
};

/** Only release pages we built from a tag. Never a download URL. */
export const RELEASE_PAGE_PREFIX =
  "https://github.com/MontarxDev/DreamCatcher-releases/releases/tag/";

export function isReleasePage(url: string): boolean {
  if (!url.startsWith(RELEASE_PAGE_PREFIX)) return false;
  const tag = url.slice(RELEASE_PAGE_PREFIX.length);
  return tag.length > 0 && !/[/?#\s]/.test(tag);
}

const UNREACHABLE: UpdateCheck = {
  outcome: "unreachable",
  message: "Couldn't check for updates. The release feed could not be reached.",
  latestVersion: null,
  pageUrl: null,
};

export async function checkForUpdates(): Promise<UpdateCheck> {
  if (!isTauri()) {
    return {
      outcome: "desktop_only",
      message: "Update checks run in the desktop app.",
      latestVersion: null,
      pageUrl: null,
    };
  }
  try {
    const result = await invoke<UpdateCheck>("updates_check");
    if (!result || typeof result.message !== "string") return UNREACHABLE;
    if (result.pageUrl && !isReleasePage(result.pageUrl)) {
      return { ...result, pageUrl: null };
    }
    return result;
  } catch {
    return UNREACHABLE;
  }
}

export async function openReleasePage(url: string): Promise<void> {
  if (!isReleasePage(url)) return;
  if (isTauri()) {
    await openUrl(url);
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}
