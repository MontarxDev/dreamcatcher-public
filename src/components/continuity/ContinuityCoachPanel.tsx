import { MarkdownText } from "@/components/ui/MarkdownText";
import { useEscapeToClose } from "@/components/ui/useEscapeToClose";
import { aiOfflineHint, canUseAi, useCanUseAi } from "@/ai/canUseAi";
import { runContinuityCoach } from "@/domain/tools/runContinuityCoach";
import { useProjectStore } from "@/stores/projectStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { create } from "zustand";
import { ListChecks, X } from "lucide-react";

type CoachPhase = "idle" | "running" | "ready" | "error";

type ContinuityCoachState = {
  panelOpen: boolean;
  phase: CoachPhase;
  note: string;
  error: string | null;
  setPanelOpen: (open: boolean) => void;
  /** One advisory pass. History only — never writes the manuscript. */
  check: () => Promise<void>;
};

export const useContinuityCoachStore = create<ContinuityCoachState>((set) => ({
  panelOpen: false,
  phase: "idle",
  note: "",
  error: null,
  setPanelOpen: (open) => set({ panelOpen: open }),
  check: async () => {
    if (!canUseAi()) {
      set({ phase: "idle", error: null });
      return;
    }
    set({ phase: "running", error: null });
    try {
      const text = (await runContinuityCoach()).trim();
      set({ phase: "ready", note: text, error: null });
    } catch (err) {
      set({
        phase: "error",
        error:
          err instanceof Error ? err.message : "Continuity Coach failed",
      });
    }
  },
}));

/**
 * Open Continuity Coach panel (Ctrl+K / More Tools / pin).
 * Starts a check when AI + project are available; stays open offline.
 */
export function openContinuityCoachPanel(): void {
  const coach = useContinuityCoachStore.getState();
  coach.setPanelOpen(true);
  if (!canUseAi()) return;
  if (!useProjectStore.getState().activeProjectId) return;
  void coach.check();
}

/** Named Continuity Coach surface. Stays open offline instead of toasting. */
export function ContinuityCoachPanel() {
  const open = useContinuityCoachStore((s) => s.panelOpen);
  const setOpen = useContinuityCoachStore((s) => s.setPanelOpen);
  const phase = useContinuityCoachStore((s) => s.phase);
  const note = useContinuityCoachStore((s) => s.note);
  const error = useContinuityCoachStore((s) => s.error);
  const check = useContinuityCoachStore((s) => s.check);
  const online = useCanUseAi();
  const aiMode = useSettingsStore((s) => s.aiMode);
  const projectId = useProjectStore((s) => s.activeProjectId);

  useEscapeToClose(open, () => setOpen(false));

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label="Continuity Coach"
      className="fixed bottom-4 right-4 z-[var(--dc-z-overlay)] flex max-h-[min(70vh,28rem)] w-[min(92vw,22rem)] flex-col rounded-2xl border border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] shadow-xl">
      <div className="flex items-center justify-between border-b border-[var(--dc-border)] px-3 py-2">
        <div className="flex items-center gap-1.5 text-sm font-medium">
          <ListChecks className="size-4" />
          Continuity Coach
        </div>
        <button
          type="button"
          className="dc-icon-btn-sm opacity-60 hover:opacity-100"
          onClick={() => setOpen(false)}
          aria-label="Close Continuity Coach"
        >
          <X className="size-4" />
        </button>
      </div>
      <p className="px-3 pt-2 text-xs text-[var(--dc-muted)]">
        Advisory only — never edits the manuscript. Notes also land in History
        when a model can run.
      </p>
      <div className="min-h-0 flex-1 space-y-2 overflow-auto p-3 text-sm">
        {!online ? (
          <div className="py-6 text-center text-[var(--dc-muted)]">
            <p>{aiOfflineHint(aiMode)}</p>
            <button
              type="button"
              className="mt-3 text-xs underline"
              onClick={() => {
                setOpen(false);
                useSettingsStore.getState().openTo("ai");
              }}
            >
              Settings → AI
            </button>
          </div>
        ) : !projectId ? (
          <p className="py-6 text-center text-[var(--dc-muted)]">
            Open a project to use Continuity Coach.
          </p>
        ) : (
          <>
            {phase === "running" && (
              <p className="text-center text-[var(--dc-muted)]">
                Checking continuity…
              </p>
            )}
            {error && (
              <p className="rounded-lg border border-[var(--dc-border)] px-2 py-2 text-[var(--dc-ink)]">
                {error}
              </p>
            )}
            {note.trim() ? (
              <MarkdownText text={note} className="text-[var(--dc-ink)]" />
            ) : phase === "ready" ? (
              <p className="py-6 text-center text-[var(--dc-muted)]">
                No continuity issues found in the checked passage.
              </p>
            ) : phase !== "running" && !error ? (
              <p className="py-6 text-center text-[var(--dc-muted)]">
                No continuity notes yet.
              </p>
            ) : null}
            {phase !== "running" && (
              <button
                type="button"
                className="w-full rounded-lg border border-[var(--dc-border)] px-2 py-1.5 text-xs hover:bg-[var(--dc-surface)]"
                onClick={() => void check()}
              >
                Check continuity
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
