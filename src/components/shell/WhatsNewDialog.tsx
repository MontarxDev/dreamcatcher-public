import { changelogFor } from "@/content/changelog";
import { Button } from "@/components/ui/button";
import { OverlayDialog, useOverlayPresence } from "@/components/ui/OverlayDialog";
import { APP_VERSION } from "@/lib/appVersion";
import { useSettingsStore } from "@/stores/settingsStore";
import { useShellStore } from "@/stores/shellStore";

export function WhatsNewDialog() {
  const open = useShellStore((s) => s.whatsNewOpen);
  const setOpen = useShellStore((s) => s.setWhatsNewOpen);
  const presence = useOverlayPresence(open);
  if (!presence.mounted) return null;

  const entry = changelogFor(APP_VERSION) ?? null;

  const dismiss = () => {
    useSettingsStore.getState().setWhatsNewSeenVersion(APP_VERSION);
    setOpen(false);
  };

  return (
    <OverlayDialog
      open={open}
      onClose={dismiss}
      onExited={presence.onExited}
      titleId="dc-whats-new-title"
      zClass="z-[var(--dc-z-overlay)]"
      panelClassName="flex max-h-[min(86vh,40rem)] w-full max-w-lg flex-col overflow-y-auto rounded-2xl bg-[var(--dc-panel-solid,#fff)] p-6 shadow-xl"
    >
      <h2 id="dc-whats-new-title" className="dc-serif text-2xl">
        What's new
      </h2>
      <p className="mt-1 text-sm text-[var(--dc-ink-muted)]">Version {APP_VERSION}</p>
      {entry ? (
        <ul className="mt-4 space-y-3 text-sm">
          {entry.items.map((item) => (
            <li key={item.title}>
              <p className="font-medium">{item.title}</p>
              <p className="text-[var(--dc-ink-muted)]">{item.body}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-sm text-[var(--dc-ink-muted)]">
          Nothing new to show for this version.
        </p>
      )}
      <div className="mt-6 flex justify-end">
        <Button type="button" onClick={dismiss}>
          Got it
        </Button>
      </div>
    </OverlayDialog>
  );
}
