import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { scaleFromPercent } from "@/components/ui/MeterBar";
import { checkOllamaHealth } from "@/ai/ollama";
import {
  canCancelInstallPhase,
  cancelOllamaInstall,
  copyLinuxInstallCommand,
  detectOllama,
  ensureOllamaRunning,
  formatApproxBytes,
  openOllamaDownloadPage,
  previewOllamaInstall,
  startOllamaInstall,
  OLLAMA_LINUX_INSTALL_HINT,
} from "@/domain/ollama/installOllama";
import {
  estimateRamGb,
  isOllamaModelInstalled,
  recommendModelsForHardware,
  type RecommendedModel,
} from "@/domain/ollama/modelCatalog";
import { pullOllamaModel } from "@/domain/ollama/pullModel";
import { appendOllamaSetupLog, OLLAMA_SETUP_LOG_HINT } from "@/domain/ollama/setupLog";
import { listenOllamaSetupProgress } from "@/domain/ollama/setupProgress";
import type {
  OllamaDetectResult,
  OllamaInstallPreview,
  OllamaSetupProgressEvent,
} from "@/domain/ollama/types";
import {
  bytesToGiB,
  formatHardwareSummary,
  probeHardware,
  type HardwareProfile,
} from "@/domain/hardware/probe";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { useLocalAiStore } from "@/stores/localAiStore";
import { effectiveOllamaBaseUrl, useSettingsStore } from "@/stores/settingsStore";
import { toast } from "@/stores/toastStore";
import {
  Download,
  ExternalLink,
  HardDrive,
  LoaderCircle,
  Play,
  RefreshCw,
  X,
} from "lucide-react";

type InstallUiStep = "idle" | "review" | "progress" | "done";

type PullUiState = {
  modelId: string;
  status: string;
  percent: number | null;
};

/**
 * One-stop Ollama: detect → guided tarball install → hardware-aware model pull.
 */

/** Labels for the Ollama panel's typed state ("local" = Ollama answered a health probe on this PC). */
const OLLAMA_PANEL_LABEL = {
  installing: "Installing",
  pulling: "Pulling",
  local: "Running",
  offline: "Not running",
} as const;

export function OllamaSetupPanel() {
  const ollamaBaseUrl = useSettingsStore(effectiveOllamaBaseUrl);
  const localAiInstalled = useLocalAiStore((s) => s.status?.installed === true);
  const refreshLocalAi = useLocalAiStore((s) => s.refresh);
  const startLocalAi = useLocalAiStore((s) => s.start);
  const ollamaModel = useSettingsStore((s) => s.ollamaModel);
  const setOllamaModel = useSettingsStore((s) => s.setOllamaModel);
  const refresh = useOllamaStatusStore((s) => s.refresh);
  const connected = useOllamaStatusStore((s) => s.connected);
  const models = useOllamaStatusStore((s) => s.models);
  const checking = useOllamaStatusStore((s) => s.checking);

  const [hardware, setHardware] = useState<HardwareProfile | null>(null);
  const [hardwareError, setHardwareError] = useState<string | null>(null);
  const [hardwareLoading, setHardwareLoading] = useState(false);

  const [detectInfo, setDetectInfo] = useState<OllamaDetectResult | null>(null);
  const [statusNote, setStatusNote] = useState<string>("");

  const [installStep, setInstallStep] = useState<InstallUiStep>("idle");
  const [preview, setPreview] = useState<OllamaInstallPreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [progress, setProgress] = useState<OllamaSetupProgressEvent | null>(null);
  const [installResult, setInstallResult] = useState<string | null>(null);
  const [installOk, setInstallOk] = useState<boolean | null>(null);
  const [logLines, setLogLines] = useState<string[]>([]);
  const [starting, setStarting] = useState(false);

  const [pullUi, setPullUi] = useState<PullUiState | null>(null);
  const pullAbortRef = useRef<AbortController | null>(null);

  const loadHardware = useCallback(async () => {
    setHardwareLoading(true);
    setHardwareError(null);
    try {
      const profile = await probeHardware();
      setHardware(profile);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Hardware probe unavailable";
      setHardware(null);
      setHardwareError(msg);
    } finally {
      setHardwareLoading(false);
    }
  }, []);

  const loadDetect = useCallback(async () => {
    try {
      const d = await detectOllama();
      setDetectInfo(d);
      return d;
    } catch {
      setDetectInfo(null);
      return null;
    }
  }, []);

  useEffect(() => {
    void loadHardware();
    void loadDetect();
  }, [loadHardware, loadDetect]);

  useEffect(() => {
    return () => {
      pullAbortRef.current?.abort();
    };
  }, []);

  const rec = useMemo(() => {
    if (hardware && hardware.ramTotalBytes > 0) {
      return recommendModelsForHardware(hardware, models);
    }
    // Probe failed — conservative browser RAM fallback (honest estimate wording)
    return recommendModelsForHardware(
      {
        ramTotalGb: estimateRamGb(),
        estimate: true,
      },
      models,
    );
  }, [hardware, models]);
  const probeOk = Boolean(hardware && hardware.ramTotalBytes > 0);

  type OllamaPanelState = "installing" | "pulling" | "local" | "offline";
  const panelState: OllamaPanelState =
    installStep === "progress" ? "installing" : pullUi ? "pulling" : connected ? "local" : "offline";
  const statusLabel = OLLAMA_PANEL_LABEL[panelState];

  const statusStripClass =
    panelState === "local"
      ? "bg-[var(--dc-success-bg)] text-[var(--dc-success-fg)] ring-1 ring-[var(--dc-success-border)]"
      : panelState === "installing" || panelState === "pulling"
        ? "bg-[var(--dc-tool-bar)] text-[var(--dc-ink)] ring-1 ring-[var(--dc-border)]"
        : "bg-[var(--dc-warn-bg)] text-[var(--dc-warn-fg)] ring-1 ring-[var(--dc-warn-border)]";

  const recheck = async () => {
    setStatusNote("Checking Ollama…");
    await refresh();
    const d = await loadDetect();
    const health = await checkOllamaHealth(ollamaBaseUrl);
    setStatusNote(
      health.ok
        ? `Ollama online · ${health.models.length} model(s)`
        : (health.error ?? "Ollama not reachable"),
    );
    if (health.ok && health.models.length > 0 && !ollamaModel) {
      setOllamaModel(health.models[0]);
    }
    if (d?.binaryPath && !health.ok) {
      setStatusNote(
        `Binary at ${d.binaryPath}${d.version ? ` (${d.version})` : ""} · service not reachable`,
      );
    }
  };

  const beginInstallReview = async () => {
    setPreviewLoading(true);
    setPreviewError(null);
    setPreview(null);
    setInstallResult(null);
    setInstallOk(null);
    try {
      const p = await previewOllamaInstall();
      setPreview(p);
      setInstallStep("review");
      void appendOllamaSetupLog([`preview opened arch=${p.arch}`]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not build install preview";
      setPreviewError(msg);
      toast(msg, "error");
    } finally {
      setPreviewLoading(false);
    }
  };

  const runInstall = async () => {
    setInstallStep("progress");
    setProgress({ phase: "preparing", message: "Starting…" });
    setLogLines([]);
    setInstallResult(null);
    setInstallOk(null);

    const unlisten = await listenOllamaSetupProgress((ev) => {
      setProgress(ev);
      setLogLines((prev) => {
        const line = `[${ev.phase}] ${ev.message}`;
        const next = [...prev, line];
        return next.length > 80 ? next.slice(-80) : next;
      });
    });

    try {
      void appendOllamaSetupLog(["UI: install continue clicked"]);
      const outcome = await startOllamaInstall();
      setInstallOk(outcome.ok);
      setInstallResult(outcome.message);
      setInstallStep("done");
      if (outcome.ok) {
        toast(outcome.message, "success");
        await refreshLocalAi();
        if (useSettingsStore.getState().localAiOnlyWhileOpen) {
          await startLocalAi();
        }
        await refresh();
        await loadDetect();
      } else if (outcome.code === "auth_cancelled") {
        toast(outcome.message, "info");
      } else if (outcome.code === "cancelled") {
        toast(outcome.message, "info");
      } else {
        toast(outcome.message, "error");
      }
      void appendOllamaSetupLog([
        `UI: install finished ok=${outcome.ok} code=${outcome.code}`,
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Install failed";
      setInstallOk(false);
      setInstallResult(msg);
      setInstallStep("done");
      toast(msg, "error");
    } finally {
      unlisten();
    }
  };

  const onCancelInstall = async () => {
    const phase = progress?.phase;
    if (!canCancelInstallPhase(phase)) {
      toast("The download is done and Ollama is being unpacked — this takes about a minute.", "info");
      return;
    }
    const r = await cancelOllamaInstall();
    toast(r.message, r.ok ? "info" : "error");
  };

  const onStartOllama = async () => {
    setStarting(true);
    setStatusNote("Starting Ollama…");
    try {
      const outcome = await ensureOllamaRunning();
      setStatusNote(outcome.message);
      if (outcome.ok) {
        toast("Ollama is running", "success");
        await refresh();
        await loadDetect();
      } else if (outcome.code === "auth_cancelled") {
        toast(outcome.message, "info");
      } else {
        toast(outcome.message, "error");
      }
      void appendOllamaSetupLog([
        `ensure_running ok=${outcome.ok} code=${outcome.code}`,
      ]);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not start Ollama";
      setStatusNote(msg);
      toast(msg, "error");
    } finally {
      setStarting(false);
    }
  };

  const pull = async (m: RecommendedModel) => {
    pullAbortRef.current?.abort();
    const ac = new AbortController();
    pullAbortRef.current = ac;
    setPullUi({ modelId: m.id, status: "Starting download…", percent: null });
    try {
      await pullOllamaModel(ollamaBaseUrl, m.id, {
        signal: ac.signal,
        onProgress: (p) => {
          setPullUi({
            modelId: m.id,
            status: p.status,
            percent: p.percent ?? null,
          });
        },
      });
      setOllamaModel(m.id);
      await refresh();
      toast(`Model ready: ${m.id}`, "success");
      setPullUi({ modelId: m.id, status: "Done", percent: 100 });
      void appendOllamaSetupLog([`pull ok model=${m.id}`]);
    } catch (err) {
      if (ac.signal.aborted) {
        setPullUi(null);
        toast("Model download cancelled", "info");
        void appendOllamaSetupLog([`pull cancelled model=${m.id}`]);
        return;
      }
      const msg = err instanceof Error ? err.message : "Pull failed";
      toast(msg, "error");
      setPullUi({ modelId: m.id, status: msg, percent: null });
      void appendOllamaSetupLog([`pull failed model=${m.id} ${msg}`]);
    } finally {
      if (pullAbortRef.current === ac) pullAbortRef.current = null;
      // Brief status then clear so download buttons re-enable
      window.setTimeout(() => {
        setPullUi((cur) => (cur?.modelId === m.id ? null : cur));
      }, 1500);
    }
  };

  const onCancelPull = () => {
    pullAbortRef.current?.abort();
  };

  const downloadPercent =
    progress?.percent != null
      ? Math.round(Math.min(100, Math.max(0, progress.percent)))
      : progress?.bytesTotal && progress.bytesTotal > 0 && progress.bytesReceived != null
        ? Math.min(
            100,
            Math.round((progress.bytesReceived / progress.bytesTotal) * 100),
          )
        : null;

  const installBarWidth =
    progress?.phase === "complete"
      ? "100%"
      : downloadPercent != null
        ? `${downloadPercent}%`
        : progress?.phase === "downloading"
          ? "15%"
          : progress?.phase === "installing"
            ? "70%"
            : progress?.phase === "starting"
              ? "90%"
              : progress?.phase === "verifying"
                ? "55%"
                : "8%";

  const canCancelNow =
    installStep === "progress" && canCancelInstallPhase(progress?.phase);

  const pullBarWidth =
    pullUi?.percent != null
      ? `${Math.min(100, Math.max(0, pullUi.percent))}%`
      : pullUi
        ? "12%"
        : "0%";

  return (
    <div className="space-y-4 border-t border-[var(--dc-border)] pt-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-base font-semibold">Local AI (Ollama)</p>
          <p className="text-sm text-[var(--dc-ink)]">
            Install a local AI engine inside DreamCatcher (no password), then
            download a writing model that fits this machine.
          </p>
        </div>
        <span
          className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${statusStripClass}`}
          data-testid="ollama-status-strip"
        >
          {statusLabel}
        </span>
      </div>

      {/* Engine card */}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          // Already running (e.g. a user-local install): installing is not the next step.
          variant={connected ? "outline" : "default"}
          className="gap-1"
          disabled={previewLoading || installStep === "progress" || pullUi != null}
          onClick={() => void beginInstallReview()}
        >
          {previewLoading ? (
            <LoaderCircle className="size-3.5 animate-spin" />
          ) : (
            <Download className="size-3.5" />
          )}
          {localAiInstalled ? "Update local AI" : "Install local AI (no password)"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="gap-1"
          disabled={checking || starting}
          onClick={() => void recheck()}
        >
          <RefreshCw className={`size-3.5 ${checking ? "animate-spin" : ""}`} />
          Recheck
        </Button>
        {/* For an Ollama the writer installed themselves (DreamCatcher's own copy has its card above). */}
        {!localAiInstalled && detectInfo?.binaryPath && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="gap-1"
            disabled={starting || installStep === "progress"}
            onClick={() => void onStartOllama()}
          >
            {starting ? (
              <LoaderCircle className="size-3.5 animate-spin" />
            ) : (
              <Play className="size-3.5" />
            )}
            Start my Ollama
          </Button>
        )}
      </div>

      {detectInfo && (
        <p className="text-xs text-[var(--dc-ink-muted)]">
          {detectInfo.binaryPath
            ? `Binary: ${detectInfo.binaryPath}${detectInfo.version ? ` · ${detectInfo.version}` : ""}`
            : "Binary: not found"}
          {" · "}
          systemd: {detectInfo.systemdUnit}
          {" · "}
          HTTP: {detectInfo.httpUp ? "up" : "down"}
          {!detectInfo.archSupported && " · this PC type isn't supported for the built-in install"}
        </p>
      )}
      {statusNote && (
        <p className="text-xs text-[var(--dc-ink-muted)]">{statusNote}</p>
      )}
      {previewError && (
        <p className="rounded-lg bg-[var(--dc-warn-bg)] px-3 py-2 text-xs text-[var(--dc-warn-fg)]">
          {previewError}
        </p>
      )}

      {/* Install review */}
      {installStep === "review" && preview && (
        <div className="space-y-3 rounded-lg border-2 border-[var(--dc-border)] bg-[var(--dc-surface)] px-4 py-3 text-sm text-[var(--dc-ink)]">
          <p className="text-base font-semibold">Install local AI into DreamCatcher</p>
          <ul className="list-inside list-disc space-y-1">
            {preview.steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
          <p>
            <span className="font-medium">Download size:</span>{" "}
            {formatApproxBytes(preview.approxTarballBytes)}
            {preview.savedBytes > 0
              ? ` (${formatApproxBytes(preview.savedBytes)} already downloaded)`
              : ""}
          </p>
          <p>
            <span className="font-medium">Installs into:</span>{" "}
            <code className="font-mono text-xs">{preview.installRootDisplay}</code>
          </p>
          <ul className="space-y-1">
            {preview.notes.map((n) => (
              <li key={n}>• {n}</li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button type="button" className="h-10 px-4 text-base" onClick={() => void runInstall()}>
              {preview.savedBytes > 0 ? "Continue install" : "Start install"}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-10 px-4 text-base"
              onClick={() => {
                setInstallStep("idle");
                setPreview(null);
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}

      {/* Install progress — real bar */}
      {installStep === "progress" && (
        <div className="space-y-2 rounded-lg border-2 border-[var(--dc-border)] bg-[var(--dc-surface)] px-4 py-3 text-sm text-[var(--dc-ink)]">
          <div className="flex items-center justify-between gap-2">
            <p className="inline-flex items-center gap-2 text-base font-semibold" role="status" aria-live="polite">
              <LoaderCircle className="size-4 animate-spin" />
              {progress?.message ?? "Installing…"}
            </p>
            {canCancelNow ? (
              <Button
                type="button"
                variant="outline"
                className="h-9 gap-1 px-3 text-sm"
                onClick={() => void onCancelInstall()}
              >
                <X className="size-4" />
                Pause download
              </Button>
            ) : (
              <span className="text-sm font-medium">
                Unpacking — please keep DreamCatcher open (about a minute)
              </span>
            )}
          </div>
          <div
            className="h-4 w-full overflow-hidden rounded-full bg-[var(--dc-well)] ring-1 ring-[var(--dc-border)]"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={downloadPercent ?? undefined}
            aria-label="Ollama install progress"
          >
            <div
              className="h-full w-full origin-left rounded-full bg-[var(--dc-ink)]"
              style={{ transform: `scaleX(${scaleFromPercent(installBarWidth)})` }}
            />
          </div>
          <p className="text-sm">
            {downloadPercent != null ? `${downloadPercent}%` : ""}
            {progress?.bytesTotal && progress.bytesTotal > 0
              ? ` · ${formatApproxBytes(progress.bytesReceived ?? 0)} / ${formatApproxBytes(progress.bytesTotal)}`
              : ""}
          </p>
          <details>
            <summary className="cursor-pointer text-sm font-medium">
              Details ({OLLAMA_SETUP_LOG_HINT})
            </summary>
            <pre className="mt-1 max-h-28 overflow-auto whitespace-pre-wrap font-mono text-xs">
              {logLines.join("\n") || "…"}
            </pre>
          </details>
        </div>
      )}

      {/* Install done */}
      {installStep === "done" && (
        <div
          className={`space-y-2 rounded-lg px-4 py-3 text-sm ring-2 ${
            installOk
              ? "bg-[var(--dc-success-bg)] text-[var(--dc-success-fg)] ring-[var(--dc-success-border)]"
              : "bg-[var(--dc-warn-bg)] text-[var(--dc-warn-fg)] ring-[var(--dc-warn-border)]"
          }`}
        >
          <p className="text-base font-semibold">{installOk ? "Install finished" : "Install stopped"}</p>
          <p className="text-base" role={installOk ? undefined : "alert"}>{installResult}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setInstallStep("idle");
                setProgress(null);
                void recheck();
              }}
            >
              Done
            </Button>
            {!installOk && (
              <Button
                type="button"
                className="h-10 px-4 text-base"
                onClick={() => void beginInstallReview()}
              >
                Try again
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Hardware card */}
      <div className="rounded-lg bg-[var(--dc-surface)] px-3 py-2 text-xs ring-1 ring-[var(--dc-border)]">
        <div className="mb-1 flex items-center justify-between gap-2">
          <p className="inline-flex items-center gap-1 font-medium">
            <HardDrive className="size-3.5" />
            Hardware
          </p>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="h-7 gap-1 px-2 text-xs"
            disabled={hardwareLoading}
            onClick={() => void loadHardware()}
          >
            <RefreshCw
              className={`size-3 ${hardwareLoading ? "animate-spin" : ""}`}
            />
            Refresh
          </Button>
        </div>
        {hardwareLoading && !hardware && (
          <p className="text-[var(--dc-ink-muted)]">Probing this machine…</p>
        )}
        {hardwareError && !hardware && (
          <p className="text-[var(--dc-warn-fg)]">
            Couldn’t read this PC’s hardware ({hardwareError}). Using a rough
            browser RAM estimate for model suggestions — not a desktop probe.
          </p>
        )}
        {hardware && (
          <div className="space-y-1 text-[var(--dc-ink-muted)]">
            <p className="text-[var(--dc-ink)]">
              {formatHardwareSummary(hardware)}
            </p>
            <ul className="mt-1 grid gap-0.5 sm:grid-cols-2">
              <li>
                <span className="font-medium text-[var(--dc-ink)]">RAM:</span>{" "}
                {bytesToGiB(hardware.ramTotalBytes)} GB total
                {hardware.ramAvailableBytes > 0
                  ? ` · ${bytesToGiB(hardware.ramAvailableBytes)} GB free`
                  : ""}
              </li>
              <li>
                <span className="font-medium text-[var(--dc-ink)]">CPU:</span>{" "}
                {hardware.cpuCores} cores
                {hardware.cpuModel ? ` · ${hardware.cpuModel}` : ""}
              </li>
              <li className="sm:col-span-2">
                <span className="font-medium text-[var(--dc-ink)]">GPU:</span>{" "}
                {hardware.gpus.length === 0
                  ? "none detected"
                  : hardware.gpus
                      .map((g) => {
                        const vram =
                          g.vramBytes != null && g.vramBytes > 0
                            ? ` (${bytesToGiB(g.vramBytes)} GB VRAM)`
                            : "";
                        return `${g.name}${vram}`;
                      })
                      .join("; ")}
              </li>
              <li>
                <span className="font-medium text-[var(--dc-ink)]">Disk:</span>{" "}
                {bytesToGiB(hardware.diskHomeFreeBytes)} GB free on home
              </li>
              <li>
                <span className="font-medium text-[var(--dc-ink)]">Arch:</span>{" "}
                {hardware.arch}
              </li>
            </ul>
            {hardware.notes.length > 0 && (
              <details className="mt-1">
                <summary className="cursor-pointer text-xs">
                  Probe notes ({hardware.notes.length})
                </summary>
                <ul className="mt-0.5 list-inside list-disc text-xs">
                  {hardware.notes.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
              </details>
            )}
          </div>
        )}
        <p className="mt-2 text-[var(--dc-ink-muted)]">{rec.headline}</p>
        {rec.diskNotes.length > 0 && (
          <ul className="mt-1 space-y-0.5 text-xs text-[var(--dc-warn-fg)]">
            {rec.diskNotes.map((n) => (
              <li key={n}>• {n}</li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--dc-ink-muted)]">
          {probeOk
            ? "Recommended for writers on this PC"
            : "Suggested models (browser estimate)"}
        </p>
        <ul className="space-y-2">
          {rec.recommended.map((m, index) => {
            const installed = isOllamaModelInstalled(models, m.id);
            const bestMatch = index === 0;
            return (
              <li
                key={m.id}
                className={`flex flex-col gap-1 rounded-lg border px-3 py-2 sm:flex-row sm:items-center sm:justify-between ${
                  bestMatch
                    ? "border-[var(--dc-accent)]/40 bg-[var(--dc-accent)]/5"
                    : "border-[var(--dc-border)]"
                }`}
                data-testid={bestMatch ? "ollama-best-model" : undefined}
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium">
                    {bestMatch && probeOk && (
                      <span className="mr-1.5 inline-block rounded bg-[var(--dc-accent)] px-1.5 py-0.5 text-xs font-semibold tracking-wide text-[var(--dc-on-accent)]">
                        Best for your PC
                      </span>
                    )}
                    {bestMatch && !probeOk && (
                      <span className="mr-1.5 inline-block rounded bg-[var(--dc-tool-bar)] px-1.5 py-0.5 text-xs font-semibold tracking-wide text-[var(--dc-ink-muted)]">
                        Estimate pick
                      </span>
                    )}
                    <span className="mr-1.5 inline-block rounded bg-[var(--dc-tool-bar)] px-1.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-[var(--dc-ink-muted)]">
                      {m.bandLabel}
                    </span>
                    {m.label}{" "}
                    <span className="text-xs font-normal text-[var(--dc-ink-muted)]">
                      {m.sizeLabel}
                    </span>
                    {installed && (
                      <span className="ml-2 text-xs text-[var(--dc-success-fg)]">
                        installed
                      </span>
                    )}
                  </p>
                  <p className="text-xs text-[var(--dc-ink-muted)]">{m.reason}</p>
                  <p className="text-xs text-[var(--dc-ink-muted)]">
                    Best for: {m.goodFor}
                  </p>
                  {m.diskWarning && (
                    <p className="text-xs text-[var(--dc-warn-fg)]">{m.diskWarning}</p>
                  )}
                </div>
                <Button
                  type="button"
                  size="sm"
                  className="shrink-0 gap-1"
                  disabled={
                    !connected ||
                    pullUi != null ||
                    installStep === "progress" ||
                    Boolean(m.diskWarning)
                  }
                  onClick={() => void pull(m)}
                >
                  <Download className="size-3.5" />
                  {pullUi?.modelId === m.id
                    ? "Downloading…"
                    : installed
                      ? "Use / update"
                      : "Download"}
                </Button>
              </li>
            );
          })}
        </ul>
      </div>

      {/* Model pull progress bar */}
      {pullUi && (
        <div className="space-y-1.5 rounded-lg border border-[var(--dc-border)] bg-[var(--dc-tool-bar)]/60 px-3 py-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <p className="inline-flex items-center gap-2 font-medium text-[var(--dc-info-text)]">
              <LoaderCircle className="size-3.5 animate-spin" />
              Pulling <code className="font-mono">{pullUi.modelId}</code>
            </p>
            {pullUi.status !== "Done" && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 gap-1 px-2"
                onClick={onCancelPull}
              >
                <X className="size-3" />
                Cancel
              </Button>
            )}
          </div>
          <div
            className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--dc-tool-bar)]"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pullUi.percent ?? undefined}
            aria-label="Model download progress"
          >
            <div
              className="h-full w-full origin-left rounded-full bg-sky-600"
              style={{ transform: `scaleX(${scaleFromPercent(pullBarWidth)})` }}
            />
          </div>
          <p className="text-xs text-[var(--dc-ink)]">
            {pullUi.status}
            {pullUi.percent != null ? ` · ${pullUi.percent}%` : ""}
          </p>
        </div>
      )}

      <details className="text-xs">
        <summary className="cursor-pointer font-medium text-[var(--dc-ink-muted)]">
          More models (heavier)
        </summary>
        <ul className="mt-2 space-y-2">
          {rec.others.map((m) => (
            <li
              key={m.id}
              className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-[var(--dc-border)] px-2 py-1.5"
            >
              <span>
                <span className="mr-1 text-xs text-[var(--dc-ink-muted)]">
                  {m.bandLabel}
                </span>
                {m.label}{" "}
                <span className="text-[var(--dc-ink-muted)]">
                  ({m.sizeLabel}, ≥{m.ramGbMin} GB)
                </span>
                {m.diskWarning && (
                  <span className="ml-1 text-[var(--dc-warn-fg)]">· disk tight</span>
                )}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={
                  !connected ||
                  pullUi != null ||
                  Boolean(m.diskWarning)
                }
                onClick={() => void pull(m)}
              >
                Pull
              </Button>
            </li>
          ))}
        </ul>
      </details>

      {/* Honesty footer + advanced manual */}
      <div className="space-y-1 border-t border-[var(--dc-border)] pt-3 text-xs text-[var(--dc-ink-muted)]">
        <p>
          What installs: the official Ollama engine, inside DreamCatcher&apos;s own
          folder — no password, no system service. Models stay in{" "}
          <code className="font-mono">~/.ollama/models</code> (or the folder you
          chose). A paused or failed download continues where it left off. Log:{" "}
          <code className="font-mono">{OLLAMA_SETUP_LOG_HINT}</code>
        </p>
        <details>
          <summary className="cursor-pointer font-medium">
            Advanced / manual install
          </summary>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 gap-1 text-xs"
              onClick={() => void openOllamaDownloadPage()}
            >
              <ExternalLink className="size-3" />
              Open ollama.com
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-7 text-xs"
              onClick={() =>
                void copyLinuxInstallCommand().then(() =>
                  toast("Manual install command copied", "success"),
                )
              }
            >
              Copy curl | sh
            </Button>
          </div>
          <p className="mt-1 font-mono text-xs">{OLLAMA_LINUX_INSTALL_HINT}</p>
        </details>
      </div>
    </div>
  );
}
