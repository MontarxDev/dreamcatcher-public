import { useEffect, useState } from "react";
import { isTauri } from "@/ai/proxyClient";
import { checkForUpdates } from "@/domain/updates/updateClient";
import { shouldRunWeeklyCheck } from "@/domain/updates/weeklyCheck";
import { afterFirstPaint } from "@/lib/afterFirstPaint";
import { useSettingsStore } from "@/stores/settingsStore";
import { toast } from "@/stores/toastStore";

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

/**
 * At most one GitHub check per week, and only after the user turns the toggle on.
 * A failure stays quiet here; the Settings button is where the honest message shows.
 * An available release is the only automatic notice, and it is a link, not a download.
 */
export function useWeeklyUpdateCheck(): void {
  const hydrated = useSettingsHydrated();
  const enabled = useSettingsStore((s) => s.updateCheckWeekly);
  const lastCheckedAt = useSettingsStore((s) => s.updateCheckLastAt);

  useEffect(() => {
    if (!hydrated || !isTauri()) return;
    if (!shouldRunWeeklyCheck({ enabled, lastCheckedAt, now: Date.now() })) return;
    let cancelled = false;
    return afterFirstPaint(() => {
      void checkForUpdates().then((result) => {
        if (cancelled) return;
        useSettingsStore.getState().setUpdateCheckLastAt(Date.now());
        if (result.outcome === "available") {
          toast(result.message, "info");
        }
      });
      return () => {
        cancelled = true;
      };
    });
  }, [hydrated, enabled, lastCheckedAt]);
}
