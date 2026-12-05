import { useSttStore } from "@/stores/sttStore";
import { cn } from "@/lib/utils";
import { meterScale } from "@/components/ui/MeterBar";
import { Loader2, Pause, Play, Square, X } from "lucide-react";

function formatElapsed(ms: number): string {
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const mm = String(m).padStart(2, "0");
  const ss = String(s).padStart(2, "0");
  if (h > 0) return `${h}:${mm}:${ss}`;
  return `${mm}:${ss}`;
}

type Props = {
  fieldId: string;
  className?: string;
};

export function RecordingTray({ fieldId, className }: Props) {
  const status = useSttStore((s) => s.status);
  const activeFieldId = useSttStore((s) => s.activeFieldId);
  const level = useSttStore((s) => s.level);
  const elapsedMs = useSttStore((s) => s.elapsedMs);
  const progressCompleted = useSttStore((s) => s.progressCompleted);
  const progressTotal = useSttStore((s) => s.progressTotal);
  const phaseNote = useSttStore((s) => s.phaseNote);
  const pause = useSttStore((s) => s.pause);
  const resume = useSttStore((s) => s.resume);
  const stop = useSttStore((s) => s.stop);
  const cancel = useSttStore((s) => s.cancel);

  if (activeFieldId !== fieldId) return null;
  if (
    status !== "listening" &&
    status !== "paused" &&
    status !== "transcribing"
  ) {
    return null;
  }

  const listening = status === "listening";
  const paused = status === "paused";
  const transcribing = status === "transcribing";
  const levelPct = Math.min(100, Math.round(level * 400));

  return (
    <div
      className={cn(
        "flex min-w-[12.5rem] flex-col gap-1.5 rounded-xl border border-[var(--dc-border)] bg-[var(--dc-surface)]/95 px-2.5 py-2 shadow-md backdrop-blur",
        className,
      )}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between gap-2 text-xs font-medium">
        <span
          className={cn(
            "inline-flex items-center gap-1.5",
            listening && "text-[var(--dc-rec-fg)]",
            paused && "text-[var(--dc-ink-muted)]",
            transcribing && "text-[var(--dc-warn-fg)]",
          )}
        >
          {listening && (
            <span className="size-1.5 animate-pulse rounded-full bg-rose-500" />
          )}
          {transcribing && <Loader2 className="size-3 animate-spin" />}
          {listening
            ? "Recording"
            : paused
              ? "Paused"
              : phaseNote
                ? phaseNote.label
                : progressTotal > 0
                  ? `Transcribing ${progressCompleted}/${progressTotal}`
                  : "Transcribing…"}
        </span>
        <span className="tabular-nums text-[var(--dc-ink-muted)]">
          {formatElapsed(elapsedMs)}
        </span>
      </div>

      {!transcribing && (
        <div className="h-1.5 overflow-hidden rounded-full bg-[var(--dc-well)]">
          <div
            className={cn(
              "h-full w-full origin-left",
              paused ? "bg-[var(--dc-ink-muted)]" : "bg-rose-400",
            )}
            style={{ transform: `scaleX(${meterScale(paused ? 0 : levelPct / 100)})` }}
          />
        </div>
      )}

      {transcribing && phaseNote && (
        <p className="max-w-[14rem] text-xs leading-snug text-[var(--dc-ink-muted)]" data-testid="stt-phase-detail">
          {phaseNote.detail}
        </p>
      )}

      {transcribing && progressTotal > 0 && (
        <div className="h-1.5 overflow-hidden rounded-full bg-[var(--dc-well)]">
          <div
            className="h-full w-full origin-left bg-amber-400"
            style={{
              transform: `scaleX(${meterScale(progressCompleted / progressTotal)})`,
            }}
          />
        </div>
      )}

      <div className="flex items-center justify-end gap-1">
        {!transcribing && (
          <button
            type="button"
            title={paused ? "Resume" : "Pause"}
            className="inline-flex size-7 items-center justify-center rounded-full hover:bg-[var(--dc-hover-fill)]"
            onClick={() => void (paused ? resume() : pause())}
          >
            {paused ? (
              <Play className="size-3.5" />
            ) : (
              <Pause className="size-3.5" />
            )}
          </button>
        )}
        <button
          type="button"
          title={transcribing ? "Cancel transcription" : "Stop and transcribe"}
          className="inline-flex size-7 items-center justify-center rounded-full hover:bg-[var(--dc-hover-fill)]"
          onClick={() => {
            if (transcribing) cancel();
            else void stop();
          }}
        >
          <Square className="size-3.5 fill-current" />
        </button>
        {!transcribing && (
          <button
            type="button"
            title="Cancel recording"
            className="inline-flex size-7 items-center justify-center rounded-full hover:bg-[var(--dc-hover-fill)]"
            onClick={() => cancel()}
          >
            <X className="size-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}

export function formatSttElapsed(ms: number): string {
  return formatElapsed(ms);
}
