import { AboutPanel } from "@/components/about/AboutPanel";
import { Button } from "@/components/ui/button";
import { OverlayDialog, useOverlayPresence } from "@/components/ui/OverlayDialog";
import { useShellStore } from "@/stores/shellStore";

/**
 * The header "?" button. Help and About are one surface now: same panel as
 * the command-palette About and Settings > About, so the copy and the actions
 * (replay tutorial, shortcuts, system check) are identical everywhere.
 */
export function HelpDialog() {
  const open = useShellStore((s) => s.helpOpen);
  const setHelpOpen = useShellStore((s) => s.setHelpOpen);
  const presence = useOverlayPresence(open);

  if (!presence.mounted) return null;

  return (
    <OverlayDialog
      open={open}
      onClose={() => setHelpOpen(false)}
      onExited={presence.onExited}
      titleId="dc-help-title"
      zClass="z-[var(--dc-z-overlay)]"
      panelClassName="flex max-h-[min(86vh,40rem)] w-full max-w-lg flex-col overflow-y-auto rounded-2xl bg-[var(--dc-panel-solid,#fff)] p-6 shadow-xl"
    >
      <AboutPanel titleId="dc-help-title" onNavigate={() => setHelpOpen(false)} />
      <div className="mt-6 flex justify-end">
        <Button type="button" variant="ghost" onClick={() => setHelpOpen(false)}>
          Close
        </Button>
      </div>
    </OverlayDialog>
  );
}
