/**
 * Pending quiet Bible updates survive a restart (see idleChapterSync):
 * - resume the open project's stored updates once it is open and settled
 *   (no open / close in flight, its Bible loaded);
 * - stamp pending updates with their chapter's text hash when the app closes
 *   or their project closes / switches.
 * Project-delete cleanup lives with the other per-project local state
 * (bibleSyncQueuePersist.forgetProjectReviewState).
 */
import {
  resumePendingQuietUpdates,
  stampPendingQuietUpdates,
  stampStoredPendingQuiet,
} from "@/domain/bibleSync/idleChapterSync";
import { registerCloseHook } from "@/lib/flushOnClose";
import { useBibleStore } from "@/stores/bibleStore";
import { useProjectStore } from "@/stores/projectStore";

/** Wire resume + close stamp. Returns an uninstaller. */
export function installQuietUpdatePersistence(): () => void {
  const tryResume = () => {
    resumePendingQuietUpdates();
  };
  const unsubProject = useProjectStore.subscribe((s, prev) => {
    if (prev.activeProjectId && s.activeProjectId !== prev.activeProjectId) {
      // Project closed / switched: its pending updates stay stored (they
      // resume on the next open); stamp them with the text they were for.
      stampStoredPendingQuiet(prev.activeProjectId, prev.documents);
    }
    if (s.activeProjectId !== prev.activeProjectId || s.navInFlight !== prev.navInFlight) {
      tryResume();
    }
  });
  const unsubBible = useBibleStore.subscribe((s, prev) => {
    if (s.projectId !== prev.projectId || s.hydrated !== prev.hydrated) tryResume();
  });
  const unhook = registerCloseHook(stampPendingQuietUpdates);
  tryResume();
  return () => {
    unsubProject();
    unsubBible();
    unhook();
  };
}
