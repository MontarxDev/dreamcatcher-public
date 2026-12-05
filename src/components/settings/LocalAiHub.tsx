import { useCallback, useEffect, useRef, useState } from "react";
import { AppWindow, CheckCircle2, CircleAlert, CircleX, ExternalLink, FolderOpen, Play, RefreshCw } from "lucide-react";
import { checkLmStudioHealth } from "@/ai/lmstudio";
import { localChat } from "@/ai/localEngine";
import { checkOllamaHealth, type OllamaHealth } from "@/ai/ollama";
import { OllamaSetupPanel } from "@/components/settings/OllamaSetupPanel";
import { LocalAiRuntimeCard } from "@/components/settings/LocalAiRuntimeCard";
import { useLocalAiStore } from "@/stores/localAiStore";
import { Button } from "@/components/ui/button";
import {
  decodePick,
  detectLmStudio,
  encodePick,
  foundModelsLine,
  lmStudioStartSteps,
  lmStudioState,
  ollamaState,
  openLmStudioApp,
  openLmStudioDownloadPage,
  pickModelsFolder,
  scanOllamaDisk,
  startLmStudioServer,
  type EngineState,
  type LmStudioDetect,
  type OllamaDiskScan,
} from "@/domain/localAi/hubStatus";
import { probeHardware, formatHardwareSummary } from "@/domain/hardware/probe";
import { detectOllama } from "@/domain/ollama/installOllama";
import { recommendModelsForHardware } from "@/domain/ollama/modelCatalog";
import type { OllamaDetectResult } from "@/domain/ollama/types";
import { useAiSetupFocusStore } from "@/stores/aiSetupFocusStore";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { effectiveOllamaBaseUrl, useSettingsStore } from "@/stores/settingsStore";
import { toast } from "@/stores/toastStore";

const STATE_TEXT: Record<EngineState, string> = {
  running: "Running",
  installed: "Installed, not running",
  missing: "Not installed",
};

function StateBadge({ state }: { state: EngineState }) {
  const Icon = state === "running" ? CheckCircle2 : state === "installed" ? CircleAlert : CircleX;
  const tone =
    state === "running"
      ? "bg-[var(--dc-success-bg)] text-[var(--dc-success-fg)] ring-[var(--dc-success-border)]"
      : "bg-[var(--dc-warn-bg)] text-[var(--dc-warn-fg)] ring-[var(--dc-warn-border)]";
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-sm font-medium ring-1 ${tone}`}
      data-testid="engine-state"
    >
      <Icon className="size-4" aria-hidden />
      {STATE_TEXT[state]}
    </span>
  );
}

/**
 * "Found N models in <folder>" plus a way to point DreamCatcher at another
 * models folder (folder chooser or typed path). Empty = the usual places.
 */
function ModelsFolderRow({
  app,
  line,
  value,
  onChange,
}: {
  app: "LM Studio" | "Ollama";
  line: string;
  value: string;
  onChange: (v: string) => void;
}) {
  const slug = app === "LM Studio" ? "lmstudio" : "ollama";
  const choose = async () => {
    try {
      const dir = await pickModelsFolder();
      if (dir) onChange(dir);
    } catch {
      toast("Couldn't open the folder chooser. Type the folder path instead.", "error");
    }
  };
  return (
    <div className="space-y-1.5 text-sm" data-testid={`${slug}-models-folder`}>
      <p data-testid={`${slug}-found-line`} className="break-all">
        {line}
        {value && <span className="text-[var(--dc-ink-muted)]"> (your chosen folder)</span>}
      </p>
      <details>
        <summary className="cursor-pointer" aria-label={`${app} models folder`}>
          Models in another folder?
        </summary>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void choose()}
            data-testid={`${slug}-choose-folder`}
            data-tooltip={`Pick the folder where ${app} keeps its downloaded models`}
          >
            <FolderOpen aria-hidden />
            Choose models folder…
          </Button>
          {value && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onChange("")}
              data-testid={`${slug}-reset-folder`}
              data-tooltip={`Go back to looking in ${app}'s usual folders`}
            >
              Use the usual folders
            </Button>
          )}
        </div>
        <input
          key={value}
          className="mt-2 w-full rounded-lg border border-[var(--dc-border)] bg-transparent px-3 py-2 font-mono text-xs"
          defaultValue={value}
          onBlur={(e) => {
            if (e.target.value.trim() !== value) onChange(e.target.value);
          }}
          placeholder={app === "LM Studio" ? "~/.lmstudio/models" : "~/.ollama/models"}
          aria-label={`${app} models folder path`}
          data-testid={`${slug}-folder-input`}
          data-tooltip={`Type the full path to ${app}'s models folder. Leave empty to use the usual places.`}
        />
      </details>
    </div>
  );
}

/**
 * Settings → AI & Models → "Local AI on this computer". Shown in every mode
 * (Local, Cloud, Hybrid): finds Ollama and LM Studio, helps install or start
 * them, lets the writer pick any model either one has, and tests it.
 */
export function LocalAiHub() {
  const aiMode = useSettingsStore((s) => s.aiMode);
  const setAiMode = useSettingsStore((s) => s.setAiMode);
  const localEngine = useSettingsStore((s) => s.localEngine);
  const setLocalEngine = useSettingsStore((s) => s.setLocalEngine);
  const ollamaBaseUrl = useSettingsStore(effectiveOllamaBaseUrl);
  const ollamaModel = useSettingsStore((s) => s.ollamaModel);
  const setOllamaModel = useSettingsStore((s) => s.setOllamaModel);
  const lmstudioBaseUrl = useSettingsStore((s) => s.lmstudioBaseUrl);
  const setLmstudioBaseUrl = useSettingsStore((s) => s.setLmstudioBaseUrl);
  const lmstudioModel = useSettingsStore((s) => s.lmstudioModel);
  const setLmstudioModel = useSettingsStore((s) => s.setLmstudioModel);
  const lmstudioModelsDir = useSettingsStore((s) => s.lmstudioModelsDir);
  const setLmstudioModelsDir = useSettingsStore((s) => s.setLmstudioModelsDir);
  const ollamaModelsDir = useSettingsStore((s) => s.ollamaModelsDir);
  const setOllamaModelsDir = useSettingsStore((s) => s.setOllamaModelsDir);
  const refreshStatus = useOllamaStatusStore((s) => s.refresh);
  const request = useAiSetupFocusStore((s) => s.request);
  const clearRequest = useAiSetupFocusStore((s) => s.clear);

  const [ollamaDetect, setOllamaDetect] = useState<OllamaDetectResult | null>(null);
  const [ollamaHealth, setOllamaHealth] = useState<OllamaHealth | null>(null);
  const [lms, setLms] = useState<LmStudioDetect | null>(null);
  const [lmsHealth, setLmsHealth] = useState<OllamaHealth | null>(null);
  const [ollamaDisk, setOllamaDisk] = useState<OllamaDiskScan | null>(null);
  const [opening, setOpening] = useState(false);
  const [checking, setChecking] = useState(false);
  const [starting, setStarting] = useState(false);
  const [startNote, setStartNote] = useState("");
  const [testing, setTesting] = useState(false);
  const [testNote, setTestNote] = useState<{ ok: boolean; text: string } | null>(null);
  const rootRef = useRef<HTMLElement | null>(null);
  const [pcLine, setPcLine] = useState<string>("");

  useEffect(() => {
    let alive = true;
    probeHardware()
      .then((hw) => {
        if (!alive) return;
        const rec = recommendModelsForHardware(hw);
        const top = rec.recommended[0];
        setPcLine(
          `${formatHardwareSummary(hw)}. ${rec.headline}${top ? ` Best fit to download: ${top.id}.` : ""}`,
        );
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const recheck = useCallback(async () => {
    setChecking(true);
    try {
      const [od, oh, ld, lh, odisk] = await Promise.all([
        detectOllama().catch(() => null),
        checkOllamaHealth(ollamaBaseUrl),
        detectLmStudio(lmstudioModelsDir).catch(() => null),
        checkLmStudioHealth(lmstudioBaseUrl),
        scanOllamaDisk(ollamaModelsDir).catch(() => null),
      ]);
      setOllamaDetect(od);
      setOllamaHealth(oh);
      setLms(ld);
      setLmsHealth(lh);
      setOllamaDisk(odisk);
      await refreshStatus();
    } finally {
      setChecking(false);
    }
  }, [ollamaBaseUrl, lmstudioBaseUrl, lmstudioModelsDir, ollamaModelsDir, refreshStatus]);

  useEffect(() => {
    void recheck();
  }, [recheck]);

  const appAiInstalled = useLocalAiStore((s) => s.status?.installed === true);
  const detectedOState = ollamaState(ollamaDetect, Boolean(ollamaHealth?.ok));
  // DreamCatcher's own copy counts as installed even with no system Ollama.
  const oState = detectedOState === "missing" && appAiInstalled ? "installed" : detectedOState;
  const lState = lmStudioState(lms, Boolean(lmsHealth?.ok));
  const ollamaModels = ollamaHealth?.ok ? ollamaHealth.models : [];
  const lmsModels = lmsHealth?.ok ? lmsHealth.models : [];
  const chosenModel = localEngine === "lmstudio" ? lmstudioModel : ollamaModel;
  const chosenValue = chosenModel ? encodePick({ engine: localEngine, model: chosenModel }) : "";
  const anyModel = ollamaModels.length + lmsModels.length > 0;
  const ollamaDiskModels = ollamaDisk?.models ?? [];

  const runTest = useCallback(async () => {
    const s = useSettingsStore.getState();
    const model = s.localEngine === "lmstudio" ? s.lmstudioModel : s.ollamaModel;
    const engineName = s.localEngine === "lmstudio" ? "LM Studio" : "Ollama";
    if (!model) {
      setTestNote({ ok: false, text: `Pick a model first (${engineName} has none chosen).` });
      return;
    }
    setTesting(true);
    setTestNote(null);
    const started = performance.now();
    try {
      const res = await localChat(s, model, {
        tool: "test",
        prompt: "Reply with exactly these words: Ready to write.",
        options: { stream: false, temperature: 0, maxTokens: 30 },
      });
      const secs = ((performance.now() - started) / 1000).toFixed(1);
      const text = res.kind === "text" ? res.text.trim() : "";
      setTestNote({
        ok: text.length > 0,
        text: text
          ? `${engineName} · ${model} answered in ${secs} s: “${text.slice(0, 120)}”`
          : `${engineName} · ${model} answered with nothing. Try another model.`,
      });
    } catch (err) {
      setTestNote({
        ok: false,
        text: `${engineName} · ${model} did not answer: ${err instanceof Error ? err.message : String(err)}`,
      });
    } finally {
      setTesting(false);
    }
  }, []);

  // AI menu → "Set Up Local AI…" / "Test Local AI Model".
  useEffect(() => {
    if (!request) return;
    rootRef.current?.scrollIntoView?.({ block: "start" });
    if (request.kind === "test") void runTest();
    clearRequest();
  }, [request, clearRequest, runTest]);

  const pick = (value: string) => {
    const p = decodePick(value);
    if (!p) return;
    if (p.engine === "lmstudio") setLmstudioModel(p.model);
    else setOllamaModel(p.model);
    setLocalEngine(p.engine);
    setTestNote(null);
    void refreshStatus();
  };

  const startLms = async () => {
    setStarting(true);
    setStartNote("Starting LM Studio's server…");
    try {
      const out = await startLmStudioServer();
      setStartNote(out.message || (out.ok ? "Started." : "Could not start it."));
      if (!out.ok) toast("LM Studio's server did not start. Use the steps below.", "error");
    } finally {
      setStarting(false);
      await recheck();
    }
  };

  const openLms = async () => {
    setOpening(true);
    try {
      const out = await openLmStudioApp();
      setStartNote(
        out.ok
          ? `${out.message || "Opening LM Studio."} When it's open, turn its server on (steps below), then press “Check again”.`
          : out.message || "Could not open LM Studio.",
      );
      if (!out.ok) toast("LM Studio didn't open. Open it from your apps menu instead.", "error");
    } finally {
      setOpening(false);
    }
  };

  return (
    <section
      ref={rootRef}
      className="space-y-4 rounded-lg border-2 border-[var(--dc-accent)] p-4"
      data-testid="local-ai-hub"
      aria-labelledby="local-ai-hub-title"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id="local-ai-hub-title" className="text-base font-semibold">
          Local AI on this computer
        </h3>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={checking}
          onClick={() => void recheck()}
          data-tooltip="Look again for Ollama and LM Studio and the models they have"
        >
          <RefreshCw className={checking ? "animate-spin" : undefined} aria-hidden />
          {checking ? "Checking…" : "Check again"}
        </Button>
      </div>
      <p className="text-sm text-[var(--dc-ink-muted)]">
        Local AI is free and private: your writing never leaves this computer. DreamCatcher can use{" "}
        <strong>Ollama</strong> or <strong>LM Studio</strong>. Cloud AI stays optional.
      </p>

      {pcLine && (
        <p className="text-sm" data-testid="local-ai-hardware">
          <strong>This computer:</strong> {pcLine}
        </p>
      )}

      {/* Model picker across both apps */}
      <div className="space-y-2 rounded-md bg-[var(--dc-tool-bar)] p-3">
        <label className="block text-sm">
          <span className="mb-1 block font-medium">Model DreamCatcher uses for local AI</span>
          <select
            className="w-full rounded-lg border border-[var(--dc-border)] bg-[var(--dc-paper)] px-3 py-2 text-sm"
            value={anyModel ? chosenValue : ""}
            onChange={(e) => pick(e.target.value)}
            disabled={!anyModel}
            data-testid="local-model-picker"
            data-tooltip="Choose any model from Ollama or LM Studio. DreamCatcher sends all local AI work to it."
          >
            {!anyModel && <option value="">No local models found yet — see the steps below</option>}
            {anyModel && !ollamaModels.concat(lmsModels).includes(chosenModel) && (
              <option value={chosenValue}>Choose a model…</option>
            )}
            {ollamaModels.length > 0 && (
              <optgroup label="Ollama">
                {ollamaModels.map((m) => (
                  <option key={`o-${m}`} value={encodePick({ engine: "ollama", model: m })}>
                    {m}
                  </option>
                ))}
              </optgroup>
            )}
            {lmsModels.length > 0 && (
              <optgroup label="LM Studio">
                {lmsModels.map((m) => (
                  <option key={`l-${m}`} value={encodePick({ engine: "lmstudio", model: m })}>
                    {m}
                  </option>
                ))}
              </optgroup>
            )}
          </select>
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            disabled={testing || !anyModel}
            onClick={() => void runTest()}
            data-testid="local-model-test"
            data-tooltip="Send one short line to the chosen model and show its answer and how long it took"
          >
            <Play aria-hidden />
            {testing ? "Testing…" : "Test this model"}
          </Button>
          {aiMode === "cloud" && anyModel && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setAiMode("local");
                toast("Switched to Local AI. Your cloud key is kept; switch back with Mode → Cloud.");
              }}
              data-testid="use-local-mode"
              data-tooltip="Use this local model for all AI work. Your cloud key stays saved."
            >
              Use local AI for everything
            </Button>
          )}
        </div>
        {aiMode === "cloud" && (
          <p className="text-sm text-[var(--dc-ink-muted)]">
            Right now DreamCatcher uses <strong>Cloud mode</strong>. Local models are used once you pick
            Local or Hybrid.
          </p>
        )}
        {testNote && (
          <p
            role="status"
            className={`text-sm ${testNote.ok ? "text-[var(--dc-success-fg)]" : "text-[var(--dc-warn-fg)]"}`}
            data-testid="local-test-note"
          >
            {testNote.text}
          </p>
        )}
      </div>

      {/* LM Studio */}
      <div className="space-y-2 rounded-md border border-[var(--dc-border)] p-3" data-testid="lmstudio-card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold">LM Studio</p>
          <StateBadge state={lState} />
        </div>
        {lState === "running" && (
          <p className="text-sm">
            Server is on at <code>{lmsHealth?.baseUrl}</code> with {lmsModels.length} model
            {lmsModels.length === 1 ? "" : "s"}. Pick one above.
          </p>
        )}
        {lState === "installed" && (
          <>
            <p className="text-sm">
              LM Studio is installed
              {lms && lms.diskModels.length > 0
                ? ` and has ${lms.diskModels.length} model${lms.diskModels.length === 1 ? "" : "s"} downloaded`
                : ""}
              , but its local server is off. DreamCatcher talks to LM Studio through that server.
            </p>
            {lms && lms.diskModels.length > 0 && (
              <ul className="list-disc pl-5 text-sm" data-testid="lmstudio-disk-models">
                {lms.diskModels.map((m) => (
                  <li key={`${m.id}/${m.file}`}>
                    {m.id} <span className="text-[var(--dc-ink-muted)]">({(m.sizeBytes / 1e9).toFixed(1)} GB)</span>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap gap-2">
              {lms?.appPath && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={opening}
                  onClick={() => void openLms()}
                  data-testid="lmstudio-open-app"
                  data-tooltip={`Open the LM Studio app (${lms.appPath})`}
                >
                  <AppWindow aria-hidden />
                  {opening ? "Opening…" : "Open LM Studio"}
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                disabled={starting || !lms?.cliPath}
                onClick={() => void startLms()}
                data-tooltip={
                  lms?.cliPath
                    ? "Start LM Studio's local server for you (runs LM Studio's own “lms server start”)"
                    : "Open LM Studio once so it installs its “lms” helper, then this button works"
                }
              >
                {starting ? "Starting…" : "Start LM Studio server"}
              </Button>
            </div>
            {startNote && <p className="text-sm text-[var(--dc-ink-muted)]">{startNote}</p>}
            <ol className="list-decimal space-y-0.5 pl-5 text-sm">
              {lmStudioStartSteps(lms?.cliPath ?? null).map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ol>
          </>
        )}
        {lState === "missing" && (
          <>
            <p className="text-sm">LM Studio isn&apos;t on this computer. It&apos;s a free app for running AI models.</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void openLmStudioDownloadPage()}
              data-tooltip="Open lmstudio.ai/download in your web browser"
            >
              <ExternalLink aria-hidden />
              Get LM Studio (free)
            </Button>
          </>
        )}
        {lms && (
          <ModelsFolderRow
            app="LM Studio"
            line={foundModelsLine(lms.diskModels.length, lms.modelDirs)}
            value={lmstudioModelsDir}
            onChange={setLmstudioModelsDir}
          />
        )}
        <details className="text-sm">
          <summary className="cursor-pointer" aria-label="LM Studio server address">
            Server address
          </summary>
          <input
            className="mt-2 w-full rounded-lg border border-[var(--dc-border)] bg-transparent px-3 py-2 font-mono text-xs"
            defaultValue={lmstudioBaseUrl}
            onBlur={(e) => setLmstudioBaseUrl(e.target.value)}
            placeholder="http://127.0.0.1:1234/v1"
            data-tooltip="LM Studio's local server. Only this computer (127.0.0.1 / localhost) is allowed."
          />
        </details>
      </div>

      {/* Ollama */}
      <div className="space-y-2 rounded-md border border-[var(--dc-border)] p-3" data-testid="ollama-card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold">Ollama</p>
          <StateBadge state={oState} />
        </div>
        <LocalAiRuntimeCard />
        {oState === "running" && (
          <p className="text-sm">
            Running with {ollamaModels.length} model{ollamaModels.length === 1 ? "" : "s"}. You can download
            another below.
          </p>
        )}
        {oState === "installed" && (
          <p className="text-sm">
            {appAiInstalled
              ? "DreamCatcher’s local AI is installed but stopped. Press “Start local AI” above."
              : "Ollama is installed but not running. Use “Start my Ollama” below."}
          </p>
        )}
        {oState === "missing" && ollamaDiskModels.length === 0 && (
          <p className="text-sm">
            Ollama isn&apos;t installed. The steps below install it and download a model sized for this
            computer, with a progress bar.
          </p>
        )}
        {oState === "missing" && ollamaDiskModels.length > 0 && (
          <p className="text-sm" data-testid="ollama-models-without-app">
            Ollama models are already on this computer, but the Ollama app isn&apos;t installed. Install
            Ollama below to use them. Nothing needs downloading again.
          </p>
        )}
        {oState !== "running" && ollamaDiskModels.length > 0 && (
          <ul className="list-disc pl-5 text-sm" data-testid="ollama-disk-models">
            {ollamaDiskModels.map((m) => (
              <li key={`${m.folder}/${m.id}`}>{m.id}</li>
            ))}
          </ul>
        )}
        {ollamaDisk && (
          <ModelsFolderRow
            app="Ollama"
            line={foundModelsLine(ollamaDiskModels.length, ollamaDisk.modelDirs)}
            value={ollamaModelsDir}
            onChange={setOllamaModelsDir}
          />
        )}
        <details open={oState !== "running" && lState !== "running" && lState !== "installed"}>
          <summary
            className="cursor-pointer text-sm font-medium"
            aria-label="Install Ollama and download a model"
          >
            Install Ollama &amp; download a model
          </summary>
          <div className="mt-2">
            <OllamaSetupPanel />
          </div>
        </details>
      </div>
    </section>
  );
}
