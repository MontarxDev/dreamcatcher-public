import { toast } from "@/stores/toastStore";
import { useShellStore } from "@/stores/shellStore";

/** Tutorial step that explains highlighting and the selection limits. */
export const SELECTION_RULES_SLIDE = "selection-hero";

export function showSelectionRules(): void {
  useShellStore.getState().openTutorialAt(SELECTION_RULES_SLIDE);
}

/** Friendly refusal for an over-large selection, with a "Show me the rules" action. */
/** Already shown to the writer as a toast; callers must not show it again. */
export class SelectionTooLargeError extends Error {
  readonly toasted = true;
  constructor(message: string) {
    super(message);
    this.name = "SelectionTooLargeError";
  }
}

export function isToastedSelectionError(err: unknown): boolean {
  return err instanceof Error && err.name === "SelectionTooLargeError";
}

export function refuseTooBigSelection(message: string): never {
  toast(message, "info", {
    ttlMs: 12000,
    action: { label: "Show me the rules", onClick: showSelectionRules },
  });
  throw new SelectionTooLargeError(message);
}
