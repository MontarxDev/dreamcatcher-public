import { openLogFolder, crashStartup } from "@/domain/crash/client";
import { crashNoticeMessage } from "@/domain/saveStatusLabel";
import { afterFirstPaint } from "@/lib/afterFirstPaint";
import { toast } from "@/stores/toastStore";
import { useEffect, useState } from "react";

type Notice = {
  message: string;
  lastError: string | null;
};

export function CrashRecoveryNote() {
  const [notice, setNotice] = useState<Notice | null>(null);

  useEffect(() => {
    let cancelled = false;
    return afterFirstPaint(() => {
      void crashStartup()
        .then((startup) => {
          if (cancelled || !startup?.unexpected) return;
          setNotice({
            message: crashNoticeMessage(startup.lastBackupAt),
            lastError: startup.lastError,
          });
        })
        .catch((err) => console.error("crash startup", err));
      return () => {
        cancelled = true;
      };
    });
  }, []);

  if (!notice) return null;

  return (
    <div
      role="status"
      data-testid="crash-recovery-note"
      className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-[var(--dc-border)] bg-[var(--dc-tool-bar)] px-3 py-2 text-sm text-[var(--dc-ink)]"
    >
      <p className="min-w-0 flex-1">{notice.message}</p>
      <button
        type="button"
        className="underline"
        onClick={() =>
          void openLogFolder().catch((err) =>
            toast(err instanceof Error ? err.message : "Couldn't open the log folder", "error"),
          )
        }
      >
        Open log folder
      </button>
      <button
        type="button"
        className="underline"
        onClick={() => {
          const text = notice.lastError?.trim() || "No error was recorded.";
          void navigator.clipboard?.writeText(text).then(
            () => toast("Copied the last error", "success"),
            () => toast("Couldn't copy the last error", "error"),
          );
        }}
      >
        Copy last error
      </button>
      <button type="button" className="underline" onClick={() => setNotice(null)}>
        Dismiss
      </button>
    </div>
  );
}
