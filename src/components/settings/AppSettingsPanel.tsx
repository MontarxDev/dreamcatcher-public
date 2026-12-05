import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  addToAppMenu,
  readDesktopStatus,
  removeFromAppMenu,
} from "@/domain/desktop/desktopEntryClient";
import { checkForUpdates, openReleasePage } from "@/domain/updates/updateClient";
import { useSettingsStore } from "@/stores/settingsStore";

/**
 * Linux AppImage menu entry and the opt-in update check.
 * The weekly check never starts from this panel; the toggle only stores the choice.
 */
export function AppSettingsPanel() {
  const weekly = useSettingsStore((s) => s.updateCheckWeekly);
  const setWeekly = useSettingsStore((s) => s.setUpdateCheckWeekly);
  const [menuNote, setMenuNote] = useState("Checking the app menu…");
  const [updateNote, setUpdateNote] = useState<string | null>(null);
  const [pageUrl, setPageUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState<"add" | "remove" | "check" | null>(null);

  useEffect(() => {
    let cancelled = false;
    void readDesktopStatus().then((status) => {
      if (cancelled) return;
      if (!status.installed) {
        setMenuNote("DreamCatcher is not in the app menu.");
        return;
      }
      setMenuNote(
        status.execMatches
          ? "DreamCatcher is in the app menu."
          : "DreamCatcher is in the app menu. The entry will match this AppImage the next time it starts.",
      );
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function refreshMenu(note: string) {
    setMenuNote(note);
    const status = await readDesktopStatus();
    if (status.installed && status.execMatches) {
      setMenuNote("DreamCatcher is in the app menu.");
    } else if (!status.installed && note.startsWith("Removed")) {
      setMenuNote(note);
    }
  }

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <h3 className="text-sm font-semibold">App menu</h3>
        <p className="text-sm text-[var(--dc-ink-muted)]">
          Adds a menu entry for this AppImage, with icons under your local icon theme.
          If you move the AppImage, DreamCatcher updates that entry the next time it starts.
        </p>
        <p className="text-sm" aria-live="polite">
          {menuNote}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            disabled={busy !== null}
            onClick={() => {
              setBusy("add");
              void addToAppMenu()
                .then((message) => refreshMenu(message))
                .finally(() => setBusy(null));
            }}
          >
            Add DreamCatcher to app menu
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy !== null}
            onClick={() => {
              setBusy("remove");
              void removeFromAppMenu()
                .then((message) => refreshMenu(message))
                .finally(() => setBusy(null));
            }}
          >
            Remove from app menu
          </Button>
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold">Updates</h3>
        <p className="text-sm text-[var(--dc-ink-muted)]">
          Off unless you ask. A check only compares this version with the release feed
          and opens the release page. DreamCatcher never downloads or installs an update.
          If the feed cannot be read, the check says why.
        </p>
        <label className="flex items-center justify-between gap-3 text-sm">
          <span>Check weekly</span>
          <input
            type="checkbox"
            checked={weekly}
            onChange={(e) => setWeekly(e.target.checked)}
          />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={busy !== null}
            onClick={() => {
              setBusy("check");
              setPageUrl(null);
              void checkForUpdates()
                .then((result) => {
                  setUpdateNote(result.message);
                  setPageUrl(result.pageUrl);
                  useSettingsStore.getState().setUpdateCheckLastAt(Date.now());
                })
                .finally(() => setBusy(null));
            }}
          >
            Check for updates
          </Button>
          {pageUrl ? (
            <Button type="button" variant="ghost" onClick={() => void openReleasePage(pageUrl)}>
              View release
            </Button>
          ) : null}
        </div>
        {updateNote ? (
          <p className="text-sm" aria-live="polite">
            {updateNote}
          </p>
        ) : null}
      </section>
    </div>
  );
}
