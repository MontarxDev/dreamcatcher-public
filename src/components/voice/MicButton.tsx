import { useSttStore } from "@/stores/sttStore";
import { useSettingsStore } from "@/stores/settingsStore";
import type { InsertTarget } from "@/domain/stt/types";
import { cn } from "@/lib/utils";
import { Loader2, Mic, MicOff } from "lucide-react";

type Props = {
  fieldId: string;
  target: InsertTarget;
  className?: string;
  showLabel?: boolean;
};

export function MicButton({ fieldId, target, className, showLabel }: Props) {
  const status = useSttStore((s) => s.status);
  const activeFieldId = useSttStore((s) => s.activeFieldId);
  const startForField = useSttStore((s) => s.startForField);
  const stop = useSttStore((s) => s.stop);
  const cancel = useSttStore((s) => s.cancel);
  const mode = useSettingsStore((s) => s.sttMode);
  const openTo = useSettingsStore((s) => s.openTo);
  const active = activeFieldId === fieldId;
  const listening = active && (status === "listening" || status === "paused");
  const transcribing = active && status === "transcribing";
  const errored = status === "error" && (!activeFieldId || active);

  const onToggle = () => {
    if (listening) void stop();
    else if (transcribing) return;
    else void startForField(fieldId, target);
  };

  return (
    <button
      type="button"
      title={
        errored
          ? "Dictation error — click to retry or open Settings → Voice"
          : status === "paused" && active
            ? "Stop dictation (or use Resume in the tray)"
            : listening
              ? "Stop dictation"
              : transcribing
                ? "Transcribing…"
                : "Dictate"
      }
      aria-label="Dictate"
      className={cn(
        "inline-flex h-8 items-center justify-center gap-1 rounded-full px-2 text-[var(--dc-ink-muted)] transition hover:bg-[var(--dc-hover-fill)] hover:text-[var(--dc-ink)]",
        !showLabel && "size-8 px-0",
        listening &&
          status === "listening" &&
          "bg-[var(--dc-rec-bg)] text-[var(--dc-rec-fg)] ring-2 ring-[var(--dc-rec-ring)] animate-pulse",
        listening &&
          status === "paused" &&
          "bg-[color-mix(in_oklab,var(--dc-rec-bg)_70%,transparent)] text-[var(--dc-rec-soft-fg)] ring-2 ring-[var(--dc-rec-soft-ring)]",
        transcribing && "bg-[var(--dc-warn-bg)] text-[var(--dc-warn-fg)]",
        errored && "bg-[var(--dc-warn-bg)] text-[var(--dc-warn-fg)]",
        className,
      )}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        if (errored) {
          openTo("voice");
          cancel();
          return;
        }
        onToggle();
      }}
      onPointerDown={(e) => {
        if (mode !== "hold") return;
        e.preventDefault();
        if (!listening) void startForField(fieldId, target);
      }}
      onPointerUp={(e) => {
        if (mode !== "hold") return;
        e.preventDefault();
        if (listening) void stop();
      }}
      onKeyDown={(e) => {
        if (e.key === " " || e.key === "Enter") {
          e.preventDefault();
          onToggle();
        }
      }}
    >
      {transcribing ? (
        <Loader2 className="size-4 animate-spin" />
      ) : errored ? (
        <MicOff className="size-4" />
      ) : (
        <Mic className="size-4" />
      )}
      {showLabel && <span className="text-xs">Dictate</span>}
    </button>
  );
}
