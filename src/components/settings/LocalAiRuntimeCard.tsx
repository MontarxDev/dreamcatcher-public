import { useEffect, useId } from "react";
import { Button } from "@/components/ui/button";
import { localAiStatusLine } from "@/domain/ollama/localAi";
import { useLocalAiStore } from "@/stores/localAiStore";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { toast } from "@/stores/toastStore";
import { LoaderCircle, Play, Square } from "lucide-react";

/**
 * DreamCatcher's own local AI: big, high-contrast status + Start/Stop and the
 * "only while DreamCatcher is open" setting. Shown once it is installed.
 */
export function LocalAiRuntimeCard() {
  const status = useLocalAiStore((s) => s.status);
  const busy = useLocalAiStore((s) => s.busy);
  const error = useLocalAiStore((s) => s.error);
  const refresh = useLocalAiStore((s) => s.refresh);
  const start = useLocalAiStore((s) => s.start);
  const stop = useLocalAiStore((s) => s.stop);
  const onlyWhileOpen = useSettingsStore((s) => s.localAiOnlyWhileOpen);
  const setOnlyWhileOpen = useSettingsStore((s) => s.setLocalAiOnlyWhileOpen);
  const refreshEngine = useOllamaStatusStore((s) => s.refresh);
  const toggleId = useId();
  const helpId = useId();

  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (!status?.installed) return null;

  const running = status.running && !busy;
  const line = localAiStatusLine(status, busy);

  const onStart = async () => {
    const ok = await start();
    if (ok) {
      toast("Local AI is running", "success");
      await refreshEngine();
    } else {
      const msg = useLocalAiStore.getState().error ?? "Local AI did not start";
      toast(msg, "error");
    }
  };

  const onStop = async () => {
    await stop();
    await refreshEngine();
    toast("Local AI stopped", "info");
  };

  return (
    <section
      className="space-y-3 rounded-lg border-2 border-[var(--dc-ink)] bg-[var(--dc-surface)] p-4 text-[var(--dc-ink)]"
      aria-label="DreamCatcher local AI"
      data-testid="local-ai-runtime-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p
          className={`inline-flex items-center gap-2 rounded-md px-3 py-1.5 text-base font-semibold ring-2 ${
            running
              ? "bg-[var(--dc-success-bg)] text-[var(--dc-success-fg)] ring-[var(--dc-success-border)]"
              : "bg-[var(--dc-well)] text-[var(--dc-ink)] ring-[var(--dc-border)]"
          }`}
          role="status"
          aria-live="polite"
          data-testid="local-ai-status-line"
        >
          <span
            aria-hidden
            className={`inline-block size-3 rounded-full ${
              running ? "bg-[var(--dc-success-fg)]" : "bg-[var(--dc-ink-muted)]"
            }`}
          />
          {line}
        </p>
        {running ? (
          <Button
            type="button"
            variant="outline"
            className="h-10 gap-2 px-4 text-base"
            disabled={busy != null}
            onClick={() => void onStop()}
          >
            <Square className="size-4" />
            Stop local AI
          </Button>
        ) : (
          <Button
            type="button"
            className="h-10 gap-2 px-4 text-base"
            disabled={busy != null}
            onClick={() => void onStart()}
          >
            {busy === "starting" ? (
              <LoaderCircle className="size-4 animate-spin" />
            ) : (
              <Play className="size-4" />
            )}
            Start local AI
          </Button>
        )}
      </div>

      <div className="flex items-start gap-3">
        <input
          id={toggleId}
          type="checkbox"
          className="mt-1 size-5 shrink-0 cursor-pointer accent-[var(--dc-accent)]"
          checked={onlyWhileOpen}
          aria-describedby={helpId}
          onChange={(e) => {
            const on = e.target.checked;
            setOnlyWhileOpen(on);
            if (on && !status.running) void onStart();
          }}
        />
        <div className="space-y-1">
          <label htmlFor={toggleId} className="block cursor-pointer text-base font-medium">
            Run local AI only while DreamCatcher is open
          </label>
          <p id={helpId} className="text-sm text-[var(--dc-ink)]">
            {onlyWhileOpen
              ? "On: it starts when DreamCatcher opens and stops when you close DreamCatcher."
              : "Off: DreamCatcher won't start it by itself — press Start local AI when you want it."}{" "}
            Either way, it never keeps running after you close DreamCatcher.
          </p>
        </div>
      </div>

      {status.running && status.modelsDir && (
        <p className="text-sm text-[var(--dc-ink)]">
          Using your models in <code className="font-mono">{status.modelsDir}</code>
        </p>
      )}
      {error && !busy && (
        <p
          className="rounded-md border-2 border-[var(--dc-warn-border)] bg-[var(--dc-warn-bg)] px-3 py-2 text-sm font-medium text-[var(--dc-warn-fg)]"
          role="alert"
        >
          {error}
        </p>
      )}
    </section>
  );
}
