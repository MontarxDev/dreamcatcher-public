import { useEffect } from "react";
import { shouldAutoOpenTutorial } from "@/domain/onboarding/shouldAutoOpenTutorial";
import { useDepsStore } from "@/stores/depsStore";
import { useFirstTimeCleanupStore } from "@/stores/firstTimeCleanupStore";
import { useProjectStore } from "@/stores/projectStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useShellStore } from "@/stores/shellStore";

/**
 * Auto-open the first-run tutorial once when Home shows an empty library.
 * Uses the pure `shouldAutoOpenTutorial` gate; includes `tutorialOpen` in
 * exclusives so we do not loop while the modal is already open. After
 * Skip/Finish, `tutorialCompleted` stays true so the gate remains closed.
 */
export function useAutoOpenTutorial(): void {
  const hydrated = useProjectStore((s) => s.hydrated);
  const projectCount = useProjectStore((s) => s.projects.length);
  const tutorialCompleted = useSettingsStore((s) => s.tutorialCompleted);
  const settingsOpen = useSettingsStore((s) => s.open);
  const depsGateOpen = useDepsStore((s) => s.open);
  const aboutOpen = useShellStore((s) => s.aboutOpen);
  const helpOpen = useShellStore((s) => s.helpOpen);
  const tutorialOpen = useShellStore((s) => s.tutorialOpen);
  const newProjectOpen = useShellStore((s) => s.newProjectOpen);
  const setTutorialOpen = useShellStore((s) => s.setTutorialOpen);
  const cleanupPhase = useFirstTimeCleanupStore((s) => s.phase);

  const cleanupActive = cleanupPhase !== "idle" && cleanupPhase !== "done";
  const exclusiveOverlayOpen =
    settingsOpen ||
    aboutOpen ||
    helpOpen ||
    tutorialOpen ||
    newProjectOpen ||
    cleanupActive;

  useEffect(() => {
    if (
      !shouldAutoOpenTutorial({
        hydrated,
        tutorialCompleted,
        projectCount,
        depsGateOpen,
        exclusiveOverlayOpen,
      })
    ) {
      return;
    }
    setTutorialOpen(true);
  }, [
    hydrated,
    tutorialCompleted,
    projectCount,
    depsGateOpen,
    exclusiveOverlayOpen,
    setTutorialOpen,
  ]);
}
