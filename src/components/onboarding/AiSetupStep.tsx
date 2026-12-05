import { useEffect, useState } from "react";
import { cloudProviderLabel } from "@/ai/connectionStatus";
import { setSecretKey } from "@/ai/secrets";
import type { AiProviderId } from "@/ai/types";
import { assessLocalAi, type LocalAiAssessment } from "@/domain/hardware/assessLocalAi";
import { probeHardware, type HardwareProfile } from "@/domain/hardware/probe";
import { useCloudKeyStatusStore } from "@/stores/cloudKeyStatusStore";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { useSettingsStore } from "@/stores/settingsStore";

/** Every cloud provider the app already supports. "custom" covers OpenRouter. */
export const SETUP_PROVIDERS: { id: AiProviderId; label: string }[] = [
  { id: "grok", label: "Grok (xAI)" },
  { id: "openai", label: "OpenAI" },
  { id: "anthropic", label: "Anthropic (Claude)" },
  { id: "gemini", label: "Google Gemini" },
  { id: "custom", label: "OpenRouter / other OpenAI-compatible" },
];

const OPENROUTER_URL = "https://openrouter.ai/api/v1";

/**
 * Tutorial step: check local models + hardware; when local AI is missing or
 * unlikely to run, offer a provider + API key. Saving is the explicit opt-in
 * (allowCloudFallback) so a straight-to-import writer still gets chapters,
 * Story Bible fill and Match My Style. Mode is never switched silently.
 */
export function AiSetupStep({ probe = probeHardware }: { probe?: () => Promise<HardwareProfile> }) {
  const models = useOllamaStatusStore((s) => s.models);
  const checked = useOllamaStatusStore((s) => Boolean(s.lastCheckedAt));
  const [hw, setHw] = useState<HardwareProfile | null | undefined>(undefined);
  const cloudProvider = useSettingsStore((s) => s.cloudProvider);
  const [provider, setProvider] = useState<AiProviderId>(cloudProvider === "ollama" ? "grok" : cloudProvider);
  const [key, setKey] = useState("");
  const [baseUrl, setBaseUrl] = useState(OPENROUTER_URL);
  const [model, setModel] = useState("openai/gpt-4o-mini");
  const [useWhenNoLocal, setUseWhenNoLocal] = useState(true);
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    // Never blocks boot: both probes run in the background of this step.
    if (!checked) void useOllamaStatusStore.getState().refresh().catch(() => undefined);
    probe()
      .then((p) => live && setHw(p))
      .catch(() => live && setHw(null));
    return () => {
      live = false;
    };
  }, [checked, probe]);

  const a: LocalAiAssessment | null = hw === undefined ? null : assessLocalAi(hw, models);

  const save = async () => {
    setError(null);
    const value = key.trim();
    if (!value) {
      setError("Paste an API key first.");
      return;
    }
    try {
      const s = useSettingsStore.getState();
      if (provider === "custom") {
        let host = "";
        try {
          host = new URL(baseUrl).hostname;
        } catch {
          setError("That base URL doesn't look right.");
          return;
        }
        s.setCustomBaseUrl(baseUrl.trim());
        s.setCustomBaseUrlAllowlist([...new Set([...s.customBaseUrlAllowlist, host])]);
        if (model.trim()) s.setCustomModel(model.trim());
      }
      await setSecretKey(provider, value);
      s.setCloudProvider(provider);
      s.setAllowCloudFallback(useWhenNoLocal);
      useCloudKeyStatusStore.getState().setPresent(true);
      setKey("");
      setSaved(
        `${cloudProviderLabel(provider)} key saved. ` +
          (useWhenNoLocal
            ? "While no local model is installed, DreamCatcher uses it and asks before sending a whole manuscript."
            : "It is only used if you switch to Cloud or Hybrid mode."),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save the key.");
    }
  };

  return (
    <div className="dc-tutorial-scene dc-tutorial-ai-setup" data-testid="tutorial-ai-setup" data-art="ai-setup">
      <p className="dc-tutorial-body" role="status" data-testid="ai-setup-verdict">
        {a ? a.headline : "Checking this computer for local AI…"}
      </p>
      {a?.verdict === "ready" ? (
        <p className="dc-tutorial-body">Nothing else to do here. You can add a cloud key later in Settings → AI.</p>
      ) : a ? (
        <form
          className="dc-tutorial-ai-form grid gap-2 text-sm"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <label className="grid gap-1">
            <span>Provider</span>
            <select
              aria-label="AI provider"
              value={provider}
              onChange={(e) => setProvider(e.target.value as AiProviderId)}
              className="rounded border border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] px-2 py-1"
            >
              {SETUP_PROVIDERS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
          {provider === "custom" && (
            <>
              <label className="grid gap-1">
                <span>Base URL</span>
                <input
                  aria-label="Base URL"
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  className="rounded border border-[var(--dc-border)] px-2 py-1"
                />
              </label>
              <label className="grid gap-1">
                <span>Model</span>
                <input
                  aria-label="Model"
                  value={model}
                  onChange={(e) => setModel(e.target.value)}
                  className="rounded border border-[var(--dc-border)] px-2 py-1"
                />
              </label>
            </>
          )}
          <label className="grid gap-1">
            <span>API key</span>
            <input
              aria-label="API key"
              type="password"
              autoComplete="off"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              className="rounded border border-[var(--dc-border)] px-2 py-1"
            />
          </label>
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              checked={useWhenNoLocal}
              onChange={(e) => setUseWhenNoLocal(e.target.checked)}
            />
            <span>Use this key while no local model is installed (your text is sent to {cloudProviderLabel(provider)})</span>
          </label>
          <div>
            <button type="submit" className="rounded-md bg-[var(--dc-ink)] px-3 py-1.5 text-[var(--dc-panel-solid,#fff)]">
              Save key
            </button>
          </div>
          {saved && <p className="text-[var(--dc-success-fg)]" data-testid="ai-setup-saved">{saved}</p>}
          {error && <p className="text-[var(--dc-danger-fg)]">{error}</p>}
          <p className="text-xs text-[var(--dc-ink-muted)]">Optional — Next skips this. The key is kept in your system keyring.</p>
        </form>
      ) : null}
    </div>
  );
}
