import { anthropicChat } from "@/ai/anthropic";
import { cloudProviderLabel } from "@/ai/connectionStatus";
import { geminiChat } from "@/ai/gemini";
import { grokChat } from "@/ai/grok";
import { imagineWithGrok } from "@/ai/imagine";
import { localChat, localModelFor, noLocalModelMessage } from "@/ai/localEngine";
import {
  openaiCompatChat,
  type OpenAiCompatConfig,
} from "@/ai/openaiCompat";
import { imagineWithOpenAI } from "@/ai/openaiImages";
import { isTauri } from "@/ai/proxyClient";
import { cloudProviderId, resolveProvider } from "@/ai/resolveProvider";
import { getSecretKey, hasSecretKey } from "@/ai/secrets";
import {
  DEFAULT_AI_SETTINGS,
  VisualizeNeedsGrokError,
  type AiProviderId,
  type AiRuntimeSettings,
  type CallAiInput,
  type CallAiResult,
} from "@/ai/types";
import { selectedCloudKeyPresent } from "@/stores/cloudKeyStatusStore";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";

let runtimeSettings: AiRuntimeSettings = { ...DEFAULT_AI_SETTINGS };

/** Last call routing metadata (for History provider chips). */
export type LastRouteMeta = {
  provider: AiProviderId;
  fallback: boolean;
};

let lastRouteMeta: LastRouteMeta | null = null;

export function getLastRouteMeta(): LastRouteMeta | null {
  return lastRouteMeta;
}

export function getAiSettings(): AiRuntimeSettings {
  return runtimeSettings;
}

export function setAiSettings(partial: Partial<AiRuntimeSettings>): void {
  runtimeSettings = { ...runtimeSettings, ...partial };
}

function readinessRuntime() {
  return {
    ollamaConnected: useOllamaStatusStore.getState().connected,
    ollamaHasModel: useOllamaStatusStore.getState().models.length > 0,
    cloudKeyPresent: selectedCloudKeyPresent(),
  };
}

function setRouteMeta(provider: AiProviderId, fallback = false) {
  lastRouteMeta = { provider, fallback };
}

// ── In-flight counters (background Bible sync waits for foreground calls) ──

const inFlight = { foreground: 0, background: 0 };
const inFlightListeners = new Set<() => void>();

/** AI calls running right now, split by `options.background`. */
export function aiCallsInFlight(): { foreground: number; background: number } {
  return { ...inFlight };
}

/** Called whenever {@link aiCallsInFlight} changes. Returns the unsubscriber. */
export function subscribeAiInFlight(listener: () => void): () => void {
  inFlightListeners.add(listener);
  return () => {
    inFlightListeners.delete(listener);
  };
}

function bumpInFlight(key: "foreground" | "background", delta: 1 | -1): void {
  inFlight[key] = Math.max(0, inFlight[key] + delta);
  for (const l of inFlightListeners) l();
}

// ── Route info side channel (which model answered) ──────────────────────────

export type RouteInfo = { provider: AiProviderId; model: string; retried: boolean };

/**
 * Keyed by the result object, so results keep their exact shape (callers and
 * tests compare them as plain `{ kind, text }` values).
 */
const routeInfo = new WeakMap<object, RouteInfo>();

function tagRoute<T extends CallAiResult>(result: T, info: RouteInfo): T {
  if (result && typeof result === "object") routeInfo.set(result, info);
  return result;
}

/**
 * Provider + model that produced `result` (retried = background→main fallback).
 * Also works on a thrown error: an error flagged `retried` means the
 * background model and the main model were both asked (2 requests sent).
 */
export function routeInfoOf(result: unknown): RouteInfo | undefined {
  return result && typeof result === "object" ? routeInfo.get(result) : undefined;
}

/**
 * Single AI entry point — Local Ollama, cloud providers, Hybrid fallbacks, Visualize.
 * Tool `temperature` / `maxTokens` pass through to cloud adapters (token budgets).
 */
export async function callAI(input: CallAiInput): Promise<CallAiResult> {
  const key = input.options?.background ? "background" : "foreground";
  bumpInFlight(key, 1);
  try {
    return await callAIRouted(input);
  } finally {
    bumpInFlight(key, -1);
  }
}

async function callAIRouted(input: CallAiInput): Promise<CallAiResult> {
  const settings = getAiSettings();
  const provider = resolveProvider(settings, input, readinessRuntime());
  setRouteMeta(provider, false);

  if (input.tool === "visualize") {
    return runVisualize(settings, provider, input);
  }

  if (provider === "ollama") {
    const installed = useOllamaStatusStore.getState().models;
    const model = localModelFor(settings, installed);
    if (!model) {
      throw new Error(noLocalModelMessage(settings));
    }
    try {
      const result = await localChat(settings, model, input);
      setRouteMeta("ollama", false);
      return tagRoute(result, { provider: "ollama", model, retried: false });
    } catch (err) {
      // Hybrid: ollama→cloud when local-mapped call fails and a cloud key is present (Q1).
      if (
        settings.mode === "hybrid" &&
        shouldFallbackToCloud(err) &&
        selectedCloudKeyPresent()
      ) {
        const cloud = cloudProviderId(settings);
        const result = await runCloudChatMaybeBackground(settings, cloud, input);
        setRouteMeta(cloud, true);
        return result;
      }
      throw err;
    }
  }

  try {
    const result = await runCloudChatMaybeBackground(settings, provider, input);
    setRouteMeta(provider, false);
    return result;
  } catch (err) {
    if (settings.mode === "hybrid" && shouldFallbackToOllama(err)) {
      const installed = useOllamaStatusStore.getState().models;
      const model = localModelFor(settings, installed);
      if (!model) {
        throw new Error(noLocalModelMessage(settings));
      }
      const result = await localChat(settings, model, input);
      setRouteMeta("ollama", true);
      return tagRoute(result, { provider: "ollama", model, retried: false });
    }
    throw err;
  }
}

async function runVisualize(
  settings: AiRuntimeSettings,
  provider: AiProviderId,
  input: CallAiInput,
): Promise<CallAiResult> {
  if (provider === "ollama") {
    throw new Error(
      "Visualize needs Cloud for this tool. In Hybrid, set Visualize → Cloud in Settings → AI.",
    );
  }

  if (provider === "grok") {
    const grokKeyPresent = await hasSecretKey("grok");
    if (!grokKeyPresent) {
      throw new VisualizeNeedsGrokError();
    }
    try {
      return await imagineWithGrok(input, settings.grokImageModel);
    } catch (err) {
      if (err instanceof VisualizeNeedsGrokError) throw err;
      throw new Error(
        `Visualize failed (${err instanceof Error ? err.message : "error"}).`,
      );
    }
  }

  if (provider === "openai") {
    const keyPresent = await hasSecretKey("openai");
    if (!keyPresent) {
      throw new Error(
        "Visualize with OpenAI needs an OpenAI API key. Open Settings → AI & Models.",
      );
    }
    return imagineWithOpenAI(input, settings.openaiImageModel);
  }

  throw new Error(
    "Visualize needs Grok or OpenAI. Switch cloud provider or set Visualize → Cloud with Grok/OpenAI.",
  );
}

/**
 * Missing API key for a cloud-mapped call (fail loud, P1-2). Never caught by
 * the Hybrid "cloud call failed → retry on Ollama" logic below: that fallback
 * is reserved for real runtime errors after an actual cloud attempt, not for
 * silently swapping in Ollama because a key was never configured.
 */
export class MissingCloudKeyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MissingCloudKeyError";
  }
}

/**
 * Missing-key error, fail loud (no silent Hybrid→Ollama swap, P1-2).
 * Hybrid gets an extra hint since the tool could instead be mapped to Local.
 */
function missingCloudKeyError(
  provider: AiProviderId,
  settings: AiRuntimeSettings,
): MissingCloudKeyError {
  const label = cloudProviderLabel(provider);
  const base = `No ${label} API key. Add one in Settings → AI & Models`;
  if (settings.mode === "hybrid") {
    return new MissingCloudKeyError(
      `${base}, switch AI Mode, or map this tool to Local in the Hybrid tool map.`,
    );
  }
  return new MissingCloudKeyError(`${base}.`);
}

/** Main chat model configured for a cloud provider. */
function mainCloudModel(settings: AiRuntimeSettings, provider: AiProviderId): string {
  switch (provider) {
    case "grok":
      return settings.grokModel;
    case "openai":
      return settings.openaiModel;
    case "anthropic":
      return settings.anthropicModel;
    case "gemini":
      return settings.geminiModel || "gemini-2.0-flash";
    case "custom":
      return settings.customModel;
    default:
      return "";
  }
}

/**
 * Model for a background call on a cloud provider: "auto" → the provider's
 * cheap default (main model for Custom, whose models we can't know), "same"
 * → main model, anything else → that model id.
 */
export function backgroundCloudModel(
  settings: AiRuntimeSettings,
  provider: AiProviderId,
): string {
  const main = mainCloudModel(settings, provider);
  const pref = (settings.bibleBackgroundModel ?? "auto").trim();
  if (pref === "same") return main;
  if (pref === "" || pref === "auto") {
    if (provider === "custom" || provider === "ollama") return main;
    return mainCloudModel(DEFAULT_AI_SETTINGS, provider) || main;
  }
  return pref;
}

/**
 * `provider:model` background models that failed this session while the
 * main model then worked (e.g. an id the provider doesn't know, or an id for
 * another provider after a switch). Skipped until restart, so a bad id costs
 * one failed call per session, not one per idle run. A new id is tried again.
 */
const failedBackgroundModels = new Set<string>();

/** True when `model` failed as the background model for `provider` this session. */
export function backgroundModelFailed(provider: AiProviderId, model: string): boolean {
  return failedBackgroundModels.has(`${provider}:${model}`);
}

export function __resetBackgroundModelMemoryForTests(): void {
  failedBackgroundModels.clear();
}

/**
 * Cloud chat honouring `options.background`: tries the background model
 * first, then once more with the main model on any non-abort, non-missing-key
 * error. When the main model then answers, the background model is blamed
 * and skipped for the rest of the session.
 */
async function runCloudChatMaybeBackground(
  settings: AiRuntimeSettings,
  provider: AiProviderId,
  input: CallAiInput,
): Promise<CallAiResult> {
  const main = mainCloudModel(settings, provider);
  const tagMain = (r: CallAiResult, retried = false) =>
    tagRoute(r, { provider, model: main, retried });
  if (!input.options?.background) return tagMain(await runCloudChat(settings, provider, input));
  const bg = backgroundCloudModel(settings, provider);
  if (!bg || bg === main || backgroundModelFailed(provider, bg)) {
    return tagMain(await runCloudChat(settings, provider, input));
  }
  try {
    const result = await runCloudChat(settings, provider, input, bg);
    return tagRoute(result, { provider, model: bg, retried: false });
  } catch (err) {
    if (isAbortError(err) || err instanceof MissingCloudKeyError) throw err;
    if (input.options?.signal?.aborted) throw err;
    let result: CallAiResult;
    try {
      result = await runCloudChat(settings, provider, input);
    } catch (mainErr) {
      // Both models were asked: flag the error so usage counts 2 requests.
      const thrown = mainErr && typeof mainErr === "object" ? mainErr : new Error(String(mainErr));
      routeInfo.set(thrown, { provider, model: main, retried: true });
      throw thrown;
    }
    failedBackgroundModels.add(`${provider}:${bg}`);
    return tagMain(result, true);
  }
}

async function runCloudChat(
  settings: AiRuntimeSettings,
  provider: AiProviderId,
  input: CallAiInput,
  /** Model override (background calls); defaults to the provider's main model. */
  modelOverride?: string,
): Promise<CallAiResult> {
  if (provider === "grok") {
    const keyPresent = await hasSecretKey("grok");
    if (!keyPresent) {
      throw missingCloudKeyError("grok", settings);
    }
    return grokChat(modelOverride || settings.grokModel, input);
  }

  if (provider === "anthropic") {
    const keyPresent = await hasSecretKey("anthropic");
    if (!keyPresent) {
      throw missingCloudKeyError("anthropic", settings);
    }
    return anthropicChat(modelOverride || settings.anthropicModel, input);
  }

  if (provider === "gemini") {
    const keyPresent = await hasSecretKey("gemini");
    if (!keyPresent) {
      throw missingCloudKeyError("gemini", settings);
    }
    return geminiChat(
      modelOverride || settings.geminiModel || "gemini-2.0-flash",
      input,
    );
  }

  if (provider === "openai" || provider === "custom") {
    const keyId = provider === "custom" ? "custom" : "openai";
    const keyPresent = await hasSecretKey(keyId);
    if (!keyPresent) {
      throw missingCloudKeyError(provider, settings);
    }
    // Tauri path: the Rust proxy reads the key from the OS keyring — never
    // put it in this config. Browser/Vite fallback needs the actual key for
    // its fetch adapter (see openaiCompatChat's isTauri() branch).
    const config: OpenAiCompatConfig = {
      baseUrl:
        provider === "custom"
          ? settings.customBaseUrl
          : "https://api.openai.com/v1",
      apiKey: isTauri() ? "" : ((await getSecretKey(keyId)) ?? ""),
      model:
        modelOverride ||
        (provider === "custom" ? settings.customModel : settings.openaiModel),
      provider,
      allowedExtraHosts:
        provider === "custom" ? settings.customBaseUrlAllowlist : undefined,
    };
    return openaiCompatChat(config, input);
  }

  throw new Error(
    `Provider "${provider}" is not wired yet. Use Grok, OpenAI, Anthropic, Gemini, Custom, or Ollama.`,
  );
}

function isAbortError(err: unknown): boolean {
  if (err instanceof DOMException && err.name === "AbortError") return true;
  if (err instanceof Error && err.name === "AbortError") return true;
  return false;
}

function shouldFallbackToOllama(err: unknown): boolean {
  if (err instanceof VisualizeNeedsGrokError) return false;
  if (err instanceof MissingCloudKeyError) return false;
  if (isAbortError(err)) return false;
  return true;
}

function shouldFallbackToCloud(err: unknown): boolean {
  if (err instanceof VisualizeNeedsGrokError) return false;
  if (isAbortError(err)) return false;
  return true;
}

/** Effective mode badge label for the toolbar. */
export function aiModeBadgeLabel(settings: AiRuntimeSettings): string {
  if (settings.mode === "cloud") {
    if (settings.cloudProvider === "grok") return "Grok Mode";
    if (settings.cloudProvider === "anthropic") return "Anthropic Mode";
    if (settings.cloudProvider === "openai") return "OpenAI Mode";
    if (settings.cloudProvider === "gemini") return "Gemini Mode";
    return "Cloud Mode";
  }
  if (settings.mode === "hybrid") {
    return "Hybrid Mode";
  }
  return "Local Mode";
}
