import type { ReactNode } from "react";
import { RecordingTray } from "@/components/voice/RecordingTray";
import { cn } from "@/lib/utils";

export function VoiceFieldFrame({
  children,
  mic,
  fieldId,
  overlay,
  className,
}: {
  children: ReactNode;
  mic: ReactNode;
  /** When set, shows the recording tray for this field while dictating. */
  fieldId?: string;
  overlay?: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("relative", className)}>
      {children}
      {overlay}
      <div className="pointer-events-auto absolute bottom-1.5 right-1.5 z-10 flex flex-col items-end gap-1.5">
        {fieldId ? <RecordingTray fieldId={fieldId} /> : null}
        {mic}
      </div>
    </div>
  );
}
