import type { AiProviderId, AiProviderMode, LocalEngine } from "@/ai/types";

/** Display name for a cloud provider. */
export function cloudProviderLabel(id: AiProviderId): string {
  switch (id) {
    case "grok":
      return "Grok";
    case "openai":
      return "OpenAI";
    case "anthropic":
      return "Anthropic";
    case "gemini":
      return "Gemini";
    case "custom":
      return "Custom";
    case "ollama":
      return "Ollama";
    default:
      return "Cloud";
  }
}

/**
 * Secret-store key id for a cloud provider (matches Settings).
 * Keys live in secrets.json / secure store only — never SQLite.
 */
export function cloudProviderKeyId(id: AiProviderId): string {
  if (id === "custom") return "custom";
  if (id === "openai") return "openai";
  if (id === "anthropic") return "anthropic";
  if (id === "gemini") return "gemini";
  return "grok";
}

/**
 * Pure readiness for text AI tools / status chrome.
 * Single source of truth for {@link canUseAi} and {@link formatAiStatusLabel}.connected:
 * - A usable cloud API key always counts as ready (active cloud backend).
 * - Else local/hybrid need Ollama; cloud mode without a key is not ready.
 *
 * Ollama-offline messaging must not dominate when a cloud key is present.
 * Local-only users (no key) are unchanged.
 */
export function isAiReady(input: {
  mode: AiProviderMode;
  ollamaConnected: boolean;
  cloudKeyPresent: boolean;
  /** Local mode only: the writer opted in to using the key when no local model runs. */
  allowCloudFallback?: boolean;
}): boolean {
  if (input.mode === "local") {
    if (input.ollamaConnected) return true;
    return input.cloudKeyPresent && input.allowCloudFallback === true;
  }
  if (input.cloudKeyPresent) return true;
  if (input.mode === "cloud") return false;
  return input.ollamaConnected;
}

/**
 * The one typed source of AI connectivity for status chrome (honest-status rule).
 * - "checking": a probe is in flight; UI must stay neutral.
 * - "local": Ollama answered a health probe on this PC.
 * - "cloud-key": a cloud API key is on file. This is NOT a live probe, so UI must never call it "online" or "synced".
 * - "offline": nothing usable.
 * Components read `state` (or `connected`, derived from it); they never invent their own Online/Offline wording.
 */
export type ConnectivityState = "checking" | "local" | "cloud-key" | "offline";

export function isConnectedState(state: ConnectivityState): boolean {
  return state === "local" || state === "cloud-key";
}

export type AiStatusParts = {
  /** Typed connectivity; every label below is derived from it in this module. */
  state: ConnectivityState;
  /** True when the active backend looks ready (Ollama up or cloud key present). Always isConnectedState(state). */
  connected: boolean;
  /**
   * True while a required probe is still in flight. UI must show a neutral
   * "Checking…" state — never Offline / not-connected — until this clears.
   */
  checking?: boolean;
  /** Short pill/chip label, e.g. "Grok key ready" or "Ollama offline". */
  pill: string;
  /** Footer-style line, e.g. "Grok · key on file" or "llama3 · local". */
  footer: string;
  /** Extra detail for offline Ollama (error or hint). */
  detail?: string;
};

/**
 * Steady-state hybrid when Ollama is down but a cloud key is present.
 * “Fallback” is reserved for per-generation History cards, not this readiness pill.
 */
export const HYBRID_CLOUD_READY_PILL = "Hybrid · Cloud ready";

/** Steady-state hybrid when Ollama is up. */
export const HYBRID_LOCAL_READY_PILL = "Hybrid · Local ready";

/**
 * Whether the status chrome should stay on a neutral "Checking…" state
 * instead of claiming Offline / not connected.
 *
 * Pending when readiness is false and a probe we still need has not settled:
 * - Any mode: cloud key probe in flight or never run for the selected provider
 *   (a saved key must not flash as Ollama offline first).
 * - local/hybrid: also Ollama still probing.
 */
export function aiStatusChecking(input: {
  mode: AiProviderMode;
  ready: boolean;
  ollamaChecking: boolean;
  cloudChecking: boolean;
  /** True once byProvider has an entry for the selected cloud provider. */
  cloudProviderChecked: boolean;
}): boolean {
  if (input.ready) return false;
  const cloudPending = input.cloudChecking || !input.cloudProviderChecked;
  if (input.mode === "cloud") return cloudPending;
  // local + hybrid: either backend can win once a key exists
  return input.ollamaChecking || cloudPending;
}

export function formatAiStatusLabel(input: {
  mode: AiProviderMode;
  cloudProvider: AiProviderId;
  ollamaConnected: boolean;
  ollamaModel?: string;
  ollamaError?: string;
  cloudKeyPresent: boolean;
  /** When true and not yet ready, return Checking… instead of Offline. */
  checking?: boolean;
  allowCloudFallback?: boolean;
  /** Local app shown in labels. Missing = Ollama. */
  localEngine?: LocalEngine;
}): AiStatusParts {
  const engine = input.localEngine === "lmstudio" ? "LM Studio" : "Ollama";
  const connected = isAiReady({
    mode: input.mode,
    ollamaConnected: input.ollamaConnected,
    cloudKeyPresent: input.cloudKeyPresent,
    allowCloudFallback: input.allowCloudFallback,
  });

  if (input.checking && !connected) {
    return {
      state: "checking",
      connected: false,
      checking: true,
      pill: "Checking…",
      footer: "Checking AI status…",
    };
  }

  if (input.mode === "cloud") {
    const name = cloudProviderLabel(input.cloudProvider);
    if (connected) {
      return {
        state: "cloud-key",
        connected: true,
        // Key on file — not a live API probe (H-005).
        pill: `${name} key ready`,
        footer: `${name} · key on file`,
      };
    }
    return {
      state: "offline",
      connected: false,
      pill: `${name} no key`,
      footer: `${name} · no key`,
      detail: "Add an API key in Settings → AI",
    };
  }

  if (input.ollamaConnected) {
    const model = input.ollamaModel || engine;
    return {
      state: "local",
      connected: true,
      pill:
        input.mode === "hybrid"
          ? HYBRID_LOCAL_READY_PILL
          : `Local Mode · ${engine} connected`,
      footer: `${model} · local`,
    };
  }

  // Cloud key present (Ollama down): primary status is the cloud provider —
  // never lead with "Ollama offline" / Set up local AI.
  if (input.cloudKeyPresent) {
    const name = cloudProviderLabel(input.cloudProvider);
    if (input.mode === "hybrid") {
      return {
        state: "cloud-key",
        connected: true,
        pill: `${HYBRID_CLOUD_READY_PILL} (${name})`,
        footer: `Hybrid · Cloud ready (${name})`,
        detail: "Ollama offline — cloud key ready",
      };
    }
    // Local mode, key saved but not opted in: say text stays here (privacy).
    if (input.allowCloudFallback !== true) {
      return {
        state: "offline",
        connected: false,
        pill: "Local Mode · no local model",
        footer: `Local · ${name} key not used`,
        detail: `Text stays on this computer. Install a local model, or allow DreamCatcher to use your ${name} key in Settings → AI.`,
      };
    }
    // local mode, opted in to the cloud key: honest about where text goes
    return {
      state: "cloud-key",
      connected: true,
      pill: `${name} key ready`,
      footer: `${name} · key on file`,
      detail: `No local model — your text is sent to ${name} with your key`,
    };
  }

  if (input.mode === "hybrid") {
    return {
      state: "offline",
      connected: false,
      pill: "Hybrid · offline",
      footer: "Hybrid · offline",
      detail:
        input.ollamaError ||
        "Install or start Ollama in Settings → AI, or add a cloud API key",
    };
  }

  return {
    state: "offline",
    connected: false,
    pill: `${engine} offline`,
    footer: `${engine} offline`,
    detail:
      input.ollamaError ||
      (engine === "LM Studio"
        ? "Start LM Studio's local server (AI menu → Set Up Local AI)"
        : "Install or start Ollama in Settings → AI — we recommend a model for this PC"),
  };
}
