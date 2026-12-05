export type ShouldAutoOpenTutorialInput = {
  hydrated: boolean;
  tutorialCompleted: boolean;
  projectCount: number;
  depsGateOpen: boolean;
  exclusiveOverlayOpen: boolean;
};

export function shouldAutoOpenTutorial(i: ShouldAutoOpenTutorialInput): boolean {
  if (!i.hydrated) return false;
  if (i.tutorialCompleted) return false;
  if (i.projectCount > 0) return false;
  if (i.depsGateOpen) return false;
  if (i.exclusiveOverlayOpen) return false;
  return true;
}
