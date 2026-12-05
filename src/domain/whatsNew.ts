import { CHANGELOG, type ChangelogEntry } from "@/content/changelog";

/** True once per version, and only when that version has notes to show. */
export function shouldShowWhatsNew(
  seenVersion: string | null | undefined,
  currentVersion: string,
  entries: readonly ChangelogEntry[] = CHANGELOG,
): boolean {
  if (!entries.some((entry) => entry.version === currentVersion)) return false;
  return seenVersion !== currentVersion;
}
