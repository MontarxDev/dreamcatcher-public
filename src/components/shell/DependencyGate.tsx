import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { MicDevicePicker } from "@/components/voice/MicDevicePicker";
import { DEPS_LOG_PATH_HINT } from "@/domain/deps/installLog";
import { formatBytes } from "@/domain/deps/runDepChecks";
import type { DepStatus, InstallActionState } from "@/domain/deps/types";
import { selectedMicLabel } from "@/domain/stt/resolveMicSelection";
import type { SttInputDevice } from "@/domain/stt/types";
import { cn } from "@/lib/utils";
import { useDepsStore } from "@/stores/depsStore";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useSelectedCloudKeyPresent } from "@/stores/cloudKeyStatusStore";
import { toast } from "@/stores/toastStore";
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Info,
  LoaderCircle,
  Sparkles,
  XCircle,
} from "lucide-react";

function StatusIcon({ status }: { status: DepStatus }) {
  switch (status) {
    case "ok":
      return <CheckCircle2 className="size-4 text-[var(--dc-success-fg)]" />;
    case "fail":
      return <XCircle className="size-4 text-[var(--dc-danger-fg)]" />;
    case "warn":
      return <AlertTriangle className="size-4 text-amber-600" />;
    default:
      return <Info className="size-4 text-[var(--dc-ink-muted)]" />;
  }
}

function ActionStateLabel({
  state,
  actionId,
}: {
  state?: InstallActionState;
  actionId?: string;
}) {
  if (!state || state === "pending") return null;
  const label =
    state === "authorizing"
      ? actionId === "request_microphone"
        ? "Checking microphone…"
        : "Waiting for password…"
      : state === "installing"
        ? "Installing…"
        : state === "downloading"
          ? "Downloading…"
          : state === "complete"
            ? "Done"
            : "Failed";
  return (
    <span
      className={cn(
        "text-xs font-medium uppercase tracking-wide",
        state === "complete" && "text-[var(--dc-success-fg)]",
        state === "failed" && "text-[var(--dc-danger-fg)]",
        (state === "authorizing" ||
          state === "installing" ||
          state === "downloading") &&
          "text-[var(--dc-warn-fg)]",
      )}
    >
      {label}
    </span>
  );
}

export function DependencyGate() {
  const open = useDepsStore((s) => s.open);
  const checking = useDepsStore((s) => s.checking);
  const result = useDepsStore((s) => s.result);
  const error = useDepsStore((s) => s.error);
  const step = useDepsStore((s) => s.step);
  const actions = useDepsStore((s) => s.actions);
  const selected = useDepsStore((s) => s.selected);
  const review = useDepsStore((s) => s.review);
  const actionStates = useDepsStore((s) => s.actionStates);
  const installing = useDepsStore((s) => s.installing);
  const installMessage = useDepsStore((s) => s.installMessage);
  const installDetails = useDepsStore((s) => s.installDetails);
  const refresh = useDepsStore((s) => s.refresh);
  const dismiss = useDepsStore((s) => s.dismiss);
  const openGateIfNeeded = useDepsStore((s) => s.openGateIfNeeded);
  const toggleSelected = useDepsStore((s) => s.toggleSelected);
  const goReview = useDepsStore((s) => s.goReview);
  const goBackToChecks = useDepsStore((s) => s.goBackToChecks);
  const runInstall = useDepsStore((s) => s.runInstall);
  const retryFailedDownloads = useDepsStore((s) => s.retryFailedDownloads);
  const openTo = useSettingsStore((s) => s.openTo);
  const aiMode = useSettingsStore((s) => s.aiMode);
  const sttDeviceId = useSettingsStore((s) => s.sttDeviceId);
  const ollamaConnected = useOllamaStatusStore((s) => s.connected);
  const cloudKeyPresent = useSelectedCloudKeyPresent();
  const [gateDevices, setGateDevices] = useState<SttInputDevice[]>([]);

  /** Soft CTA — not part of package install; opens Ollama one-stop setup.
   * Skip when a cloud key already makes AI usable. */
  const showLocalAiCta =
    step === "checks" &&
    (aiMode === "local" || aiMode === "hybrid") &&
    !ollamaConnected &&
    !cloudKeyPresent;

  useEffect(() => {
    void openGateIfNeeded();
  }, [openGateIfNeeded]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Progress has no Cancel; don't abandon an in-flight install.
      if (step === "progress" || installing) return;
      e.preventDefault();
      e.stopPropagation();
      dismiss();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [open, step, installing, dismiss]);

  const selectedMicName = useMemo(
    () => selectedMicLabel(gateDevices, sttDeviceId),
    [gateDevices, sttDeviceId],
  );

  if (!open) return null;

  const copyHint = async (hint: string) => {
    try {
      await navigator.clipboard.writeText(hint);
      toast("Copied", "success");
    } catch {
      toast("Could not copy — select the text manually", "error");
    }
  };

  const failedRetries = (
    Object.entries(actionStates) as Array<[string, InstallActionState]>
  ).filter(
    ([id, s]) =>
      s === "failed" &&
      (id === "preload_whisper" ||
        id === "install_vosk" ||
        id === "request_microphone"),
  );

  const reviewMicLines =
    review?.optionalLines.filter((l) => l.id === "request_microphone") ?? [];
  const reviewDownloadLines =
    review?.optionalLines.filter((l) => l.id !== "request_microphone") ?? [];

  const dismissIfIdle = () => {
    if (step === "progress" || installing) return;
    dismiss();
  };

  return (
    <div
      className="fixed inset-0 z-[var(--dc-z-overlay)] flex items-center justify-center bg-[var(--dc-scrim,rgb(0_0_0/0.68))] p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) dismissIfIdle();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="dc-system-check-title"
        className="flex max-h-[min(90vh,40rem)] w-full max-w-xl flex-col overflow-hidden rounded-2xl bg-[var(--dc-panel-solid,#fff)] shadow-2xl"
      >
        <div data-dialog-header="" className="border-b border-[var(--dc-border)] px-5 py-4">
          <h2 id="dc-system-check-title" className="dc-serif text-xl">
            {step === "review"
              ? "Review install"
              : step === "progress"
                ? "Installing…"
                : step === "done"
                  ? "Install result"
                  : "System check"}
          </h2>
          <p className="mt-1 text-sm text-[var(--dc-ink-muted)]">
            {step === "checks" &&
              "Select missing packages, microphone access, and optional voice assets. You will see an exact summary before any password prompt."}
            {step === "review" &&
              "Confirm exactly what will run. For apt packages, PolicyKit will ask for your password for apt update and apt install — DreamCatcher never sees it."}
            {step === "progress" &&
              "Do not close the app while packages, microphone permission, or models are installing."}
            {step === "done" && (installMessage ?? "Finished.")}
          </p>
        </div>

        <div className="min-h-0 flex-1 space-y-3 overflow-auto px-5 py-4">
          {checking && !result && step === "checks" && (
            <p className="inline-flex items-center gap-2 text-sm text-[var(--dc-ink-muted)]">
              <LoaderCircle className="size-4 animate-spin" />
              Checking…
            </p>
          )}
          {error && (
            <p className="whitespace-pre-wrap rounded-lg bg-[var(--dc-warn-bg)] px-3 py-2 text-sm text-[var(--dc-warn-fg)]">
              {error}
            </p>
          )}

          {step === "checks" && (
            <>
              {result?.checks.map((c) => (
                <div
                  key={c.id}
                  className={cn(
                    "rounded-xl border border-[var(--dc-border)] px-3 py-2.5",
                    c.status === "fail" && "border-[var(--dc-danger-border)] bg-[var(--dc-danger-bg)]/50",
                    c.status === "warn" && "border-[var(--dc-warn-border)] bg-[var(--dc-warn-bg)]/40",
                  )}
                >
                  <div className="flex items-start gap-2">
                    <StatusIcon status={c.status} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">
                        {c.label}
                        {c.blocking && c.status === "fail" ? " (required)" : ""}
                      </p>
                      <p className="mt-0.5 text-xs text-[var(--dc-ink-muted)]">
                        {c.detail}
                      </p>
                      {c.id === "mic_devices" && (
                        <MicDevicePicker
                          variant="compact"
                          className="mt-2"
                          onDevicesChange={setGateDevices}
                        />
                      )}
                      {c.installHint && !c.installActionId && (
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <code className="max-w-full flex-1 truncate rounded bg-[var(--dc-well)] px-2 py-1 text-xs">
                            {c.installHint}
                          </code>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="shrink-0 gap-1"
                            onClick={() => void copyHint(c.installHint!)}
                          >
                            <Copy className="size-3" />
                            Copy
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}

              {showLocalAiCta && (
                <div
                  className="rounded-xl border border-[var(--dc-accent)]/30 bg-[var(--dc-accent)]/5 px-3 py-2.5"
                  data-testid="gate-local-ai-cta"
                >
                  <div className="flex items-start gap-2">
                    <Sparkles className="mt-0.5 size-4 shrink-0 text-[var(--dc-accent-text)]" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">Local AI (Ollama)</p>
                      <p className="mt-0.5 text-xs text-[var(--dc-ink-muted)]">
                        Optional for writing tools. DreamCatcher can install
                        Ollama and recommend the best writing model for this
                        PC&apos;s RAM/GPU — no terminal required.
                      </p>
                      <Button
                        type="button"
                        size="sm"
                        className="mt-2 gap-1"
                        onClick={() => {
                          dismiss();
                          openTo("ai");
                        }}
                      >
                        <Sparkles className="size-3.5" />
                        Set up local AI
                      </Button>
                    </div>
                  </div>
                </div>
              )}

              {actions.length > 0 && (
                <div className="space-y-2 rounded-xl border border-[var(--dc-border)] p-3">
                  <p className="text-xs font-medium uppercase tracking-wide text-[var(--dc-ink-muted)]">
                    Install from this dialog
                  </p>
                  {actions.map((a) => (
                    <label
                      key={a.id}
                      className="flex cursor-pointer items-start gap-2 rounded-lg px-1 py-1.5 hover:bg-[var(--dc-hover-fill)]"
                    >
                      <input
                        type="checkbox"
                        className="mt-1"
                        checked={selected.includes(a.id)}
                        onChange={() => toggleSelected(a.id)}
                      />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium">
                          {a.label}
                          {a.requiresAdmin ? " · needs admin" : " · no sudo"}
                          {a.approxBytes
                            ? ` · ${formatBytes(a.approxBytes)}`
                            : ""}
                        </span>
                        <span className="block text-xs text-[var(--dc-ink-muted)]">
                          {a.detail}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
              )}

              {result && (
                <p className="text-xs text-[var(--dc-ink-muted)]">
                  Distro: {result.distroHint}. Auto-install:{" "}
                  {result.canAutoInstall ? "available" : "manual only"}. Build
                  tools like cmake are never installed from this dialog.
                </p>
              )}
            </>
          )}

          {step === "review" && review && (
            <div className="space-y-3 text-sm">
              {review.packages.length > 0 ? (
                <div className="rounded-xl border border-[var(--dc-border)] p-3">
                  <p className="text-xs font-medium uppercase tracking-wide text-[var(--dc-ink-muted)]">
                    Apt packages (PolicyKit password)
                  </p>
                  <p className="mt-1 text-xs text-[var(--dc-ink-muted)]">
                    Will prompt for your password for{" "}
                    <code className="rounded bg-[var(--dc-well)] px-1">apt update</code>{" "}
                    then{" "}
                    <code className="rounded bg-[var(--dc-well)] px-1">apt install</code>
                    .
                  </p>
                  <ul className="mt-2 list-inside list-disc text-xs">
                    {review.packages.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ul>
                  <code className="mt-2 block whitespace-pre-wrap break-all rounded bg-[var(--dc-well)] px-2 py-2 text-xs">
                    {review.commandDisplay}
                  </code>
                </div>
              ) : (
                <p className="text-xs text-[var(--dc-ink-muted)]">
                  No system packages selected — only microphone access and/or
                  optional downloads (no password prompt).
                </p>
              )}

              {(reviewMicLines.length > 0 || selectedMicName) && (
                <div className="rounded-xl border border-[var(--dc-border)] p-3">
                  <p className="text-xs font-medium uppercase tracking-wide text-[var(--dc-ink-muted)]">
                    Microphone (no admin)
                  </p>
                  <ul className="mt-2 space-y-2 text-xs">
                    {selectedMicName ? (
                      <li>
                        <span className="font-medium">Selected mic</span>
                        <br />
                        <span className="text-[var(--dc-ink-muted)]">
                          {selectedMicName}
                        </span>
                      </li>
                    ) : (
                      <li>
                        <span className="font-medium">No microphone detected</span>
                        <br />
                        <span className="text-[var(--dc-ink-muted)]">
                          Installing PipeWire cannot create a physical
                          microphone. Plug one in, then refresh.
                        </span>
                      </li>
                    )}
                    {reviewMicLines.map((line) => (
                      <li key={line.id}>
                        <span className="font-medium">{line.label}</span>
                        <br />
                        <span className="text-[var(--dc-ink-muted)]">
                          Re-check host audio devices via PipeWire/Pulse.
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {reviewDownloadLines.length > 0 && (
                <div className="rounded-xl border border-[var(--dc-border)] p-3">
                  <p className="text-xs font-medium uppercase tracking-wide text-[var(--dc-ink-muted)]">
                    Optional downloads (no admin)
                  </p>
                  <ul className="mt-2 space-y-2 text-xs">
                    {reviewDownloadLines.map((line) => (
                      <li key={line.id}>
                        <span className="font-medium">{line.label}</span>
                        {line.approxBytes
                          ? ` · ${formatBytes(line.approxBytes)}`
                          : ""}
                        <br />
                        <span className="text-[var(--dc-ink-muted)]">
                          {line.id === "preload_whisper"
                            ? "Source: Hugging Face (Xenova/whisper-base.en) → browser/webview model cache"
                            : "Source: alphacephei.com / GitHub → ~/.local/share/DreamCatcher/models/stt/"}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <ul className="space-y-1 text-xs text-[var(--dc-ink-muted)]">
                {review.notes.map((n) => (
                  <li key={n}>• {n}</li>
                ))}
                <li>
                  • Microphone permission and optional model downloads do not
                  need administrator access.
                </li>
                <li>
                  • Diagnostics are written to{" "}
                  <code className="rounded bg-[var(--dc-well)] px-1">
                    {DEPS_LOG_PATH_HINT}
                  </code>
                  .
                </li>
              </ul>
            </div>
          )}

          {(step === "progress" || step === "done") && (
            <div className="space-y-2">
              {selected.map((id) => {
                const action = actions.find((a) => a.id === id);
                return (
                  <div
                    key={id}
                    className="flex items-center justify-between rounded-lg border border-[var(--dc-border)] px-3 py-2 text-sm"
                  >
                    <span>{action?.label ?? id}</span>
                    <ActionStateLabel
                      state={actionStates[id]}
                      actionId={id}
                    />
                  </div>
                );
              })}
              {installMessage && step === "done" && (
                <p className="whitespace-pre-wrap text-xs text-[var(--dc-ink-muted)]">
                  {installMessage}
                </p>
              )}
              {installDetails.length > 0 && (
                <details className="rounded-lg border border-[var(--dc-border)] px-3 py-2">
                  <summary className="cursor-pointer text-xs font-medium">
                    Details
                  </summary>
                  <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-all text-xs text-[var(--dc-ink-muted)]">
                    {installDetails.join("\n")}
                  </pre>
                </details>
              )}
            </div>
          )}
        </div>

        <div data-dialog-footer="" className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--dc-border)] px-5 py-3">
          {step === "checks" && (
            <>
              <Button
                type="button"
                variant="outline"
                disabled={checking}
                onClick={() => void refresh()}
              >
                {checking ? "Checking…" : "Retry checks"}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  dismiss();
                  openTo("voice");
                }}
              >
                Open Voice settings
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={selected.length === 0 || checking}
                onClick={() => void goReview()}
              >
                Review & install
              </Button>
              <Button type="button" onClick={() => dismiss()}>
                Continue anyway
              </Button>
            </>
          )}
          {step === "review" && (
            <>
              <Button
                type="button"
                variant="outline"
                disabled={installing}
                onClick={() => goBackToChecks()}
              >
                Back
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={installing}
                onClick={() => dismiss()}
              >
                Cancel
              </Button>
              <Button
                type="button"
                disabled={installing}
                onClick={() => void runInstall()}
              >
                Install selected
              </Button>
            </>
          )}
          {step === "progress" && (
            <Button type="button" disabled>
              <LoaderCircle className="mr-2 size-4 animate-spin" />
              Working…
            </Button>
          )}
          {step === "done" && (
            <>
              {failedRetries.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={installing}
                  onClick={() => void retryFailedDownloads()}
                >
                  Retry failed steps
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  goBackToChecks();
                  void refresh();
                }}
              >
                Back to checks
              </Button>
              <Button type="button" onClick={() => dismiss()}>
                Done
              </Button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
