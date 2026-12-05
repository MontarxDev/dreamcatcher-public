import { useEffect, useState } from "react";
import { APP_VERSION } from "@/lib/appVersion";
import { shouldShowWhatsNew } from "@/domain/whatsNew";
import { useSettingsStore } from "@/stores/settingsStore";
import { useShellStore } from "@/stores/shellStore";

function useSettingsHydrated(): boolean {
  const [hydrated, setHydrated] = useState(() => useSettingsStore.persist.hasHydrated());
  useEffect(() => {
    if (useSettingsStore.persist.hasHydrated()) {
      setHydrated(true);
      return;
    }
    return useSettingsStore.persist.onFinishHydration(() => setHydrated(true));
  }, []);
  return hydrated;
}

/** Opens What's new once after a version change. First-run tutorial keeps the screen. */
export function useWhatsNewOnce(): void {
  const hydrated = useSettingsHydrated();
  useEffect(() => {
    if (!hydrated) return;
    const settings = useSettingsStore.getState();
    if (!settings.tutorialCompleted) return;
    if (!shouldShowWhatsNew(settings.whatsNewSeenVersion, APP_VERSION)) return;
    useShellStore.getState().setWhatsNewOpen(true);
  }, [hydrated]);
}
