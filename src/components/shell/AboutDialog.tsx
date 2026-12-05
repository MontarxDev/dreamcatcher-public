import { AboutPanel } from "@/components/about/AboutPanel";
import { Button } from "@/components/ui/button";
import { OverlayDialog, useOverlayPresence } from "@/components/ui/OverlayDialog";
import { useShellStore } from "@/stores/shellStore";

export function AboutDialog() {
  const open = useShellStore((s) => s.aboutOpen);
  const setAboutOpen = useShellStore((s) => s.setAboutOpen);
  const presence = useOverlayPresence(open);

  if (!presence.mounted) return null;

  return (
    <OverlayDialog
      open={open}
      onClose={() => setAboutOpen(false)}
      onExited={presence.onExited}
      titleId="dc-about-title"
      zClass="z-[var(--dc-z-overlay)]"
      panelClassName="flex max-h-[min(90vh,46rem)] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-[var(--dc-panel-solid,#fff)] shadow-xl"
    >
      {/* Body scrolls; Close stays pinned (larger text must never push it out of reach). */}
      <div data-dc-dialog-body="" className="min-h-0 flex-1 overflow-y-auto p-6 pb-2">
        <AboutPanel titleId="dc-about-title" onNavigate={() => setAboutOpen(false)} />
      </div>
      <div className="flex shrink-0 justify-end border-t border-[var(--dc-border)] px-6 py-3">
        <Button type="button" onClick={() => setAboutOpen(false)}>
          Close
        </Button>
      </div>
    </OverlayDialog>
  );
}
