import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { OverlayDialog, useOverlayPresence } from "@/components/ui/OverlayDialog";
import { useConfirmStore, type ConfirmRequest } from "@/stores/confirmStore";

export function ConfirmDialog() {
  const request = useConfirmStore((s) => s.request);
  const respond = useConfirmStore((s) => s.respond);
  const presence = useOverlayPresence(Boolean(request));
  const [shown, setShown] = useState<ConfirmRequest | null>(request);

  useEffect(() => {
    if (request) setShown(request);
  }, [request]);

  if (!presence.mounted || !shown) return null;

  const confirmLabel =
    shown.confirmLabel ??
    (shown.mode === "soft"
      ? "Move to Bin"
      : shown.mode === "permanent"
        ? "Delete permanently"
        : "Delete");

  return (
    <OverlayDialog
      open={Boolean(request)}
      onClose={() => respond(false)}
      onExited={() => {
        presence.onExited();
        setShown(null);
      }}
      role="alertdialog"
      titleId="dc-confirm-title"
      describedBy="dc-confirm-desc"
      zClass="z-[var(--dc-z-confirm)]"
      panelClassName="w-full max-w-md rounded-2xl bg-[var(--dc-panel-solid,#fff)] p-6 shadow-xl"
    >
      <h2 id="dc-confirm-title" className="dc-serif text-xl text-[var(--dc-ink)]">
        {shown.title}
      </h2>
      <p
        id="dc-confirm-desc"
        className="mt-2 text-sm leading-relaxed text-[var(--dc-ink-muted)]"
      >
        {shown.description}
      </p>
      <div className="mt-6 flex justify-end gap-2">
        <Button
          type="button"
          variant="outline"
          className="border-2 border-[var(--dc-accent-text)] bg-[var(--dc-toast-info-bg)] text-[var(--dc-accent-text)]"
          onClick={() => respond(false)}
          autoFocus
        >
          {shown.cancelLabel ?? "Cancel"}
        </Button>
        <Button
          type="button"
          className={
            shown.neutral
              ? undefined
              : "bg-[var(--dc-danger-fg)] text-[var(--dc-panel-solid)] hover:opacity-90"
          }
          onClick={() => respond(true)}
        >
          {confirmLabel}
        </Button>
      </div>
    </OverlayDialog>
  );
}
