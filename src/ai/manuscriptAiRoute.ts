import { cloudProviderId } from "@/ai/resolveProvider";
import { backgroundCloudModel, getAiSettings } from "@/ai/router";
import type { AiProviderId } from "@/ai/types";
import { preferInstalledOllamaModel } from "@/domain/ollama/installedModel";
import { selectedCloudKeyPresent, useCloudKeyStatusStore } from "@/stores/cloudKeyStatusStore";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { useSettingsStore } from "@/stores/settingsStore";

/**
 * Where manuscript import (chapter split + Story Bible / style fill) and
 * chapter cleanup are allowed to send the writer's text.
 *
 * Local mode stays on this computer when a local model can actually run.
 * When it cannot (Ollama missing, down, or no model pulled) and a cloud key
 * is saved, the cheap Grok pass is used instead — first-run bug: a fresh
 * install defaults to Local, the writer had added a Grok key, there was no
 * local model, and chapter split / Story Bible fill / style all silently
 * did nothing. Only import and the manual Story Bible fill opt in
 * (`allowCloudFallback`), and they ask before sending anything.
 * Cloud mode, and Hybrid with a saved key, keep the cheap Grok pass.
 */
export type ManuscriptAiRoute =
  | { kind: "local"; model: string; provider: "ollama" }
  | {
      kind: "cloud";
      model: string;
      /** The writer's selected cloud provider (not always Grok). */
      provider: AiProviderId;
      /** Local mode fell back to the key because no local model can run: ask before any send. */
      fallback?: true;
    }
  | { kind: "unavailable" };

/** Selected cloud provider + its cheap background model (Grok, OpenAI, Anthropic, Gemini, Custom/OpenRouter). */
function cheapCloud(): { kind: "cloud"; provider: AiProviderId; model: string } {
  useSettingsStore.getState().applyAiRuntime();
  const rt = { ...getAiSettings(), cloudProvider: useSettingsStore.getState().cloudProvider };
  const provider = cloudProviderId(rt);
  return { kind: "cloud", provider, model: backgroundCloudModel(rt, provider) };
}

export function manuscriptAiRoute(
  opts: { allowCloudFallback?: boolean } = {},
): ManuscriptAiRoute {
  const settings = useSettingsStore.getState();
  const ollamaUp = useOllamaStatusStore.getState().connected;
  const keySaved = selectedCloudKeyPresent();
  const installed = useOllamaStatusStore.getState().models;
  const model = preferInstalledOllamaModel(installed, settings.ollamaModel).trim();

  // An empty installed list must not count: preferInstalledOllamaModel falls
  // back to the saved name, which made a missing model look usable.
  const localUsable = ollamaUp && installed.length > 0 && Boolean(model);
  if (settings.aiMode === "local" || (settings.aiMode === "hybrid" && !keySaved)) {
    if (localUsable) return { kind: "local", model, provider: "ollama" };
    if (keySaved && opts.allowCloudFallback) {
      return { ...cheapCloud(), fallback: true };
    }
    return { kind: "unavailable" };
  }

  if (keySaved) return cheapCloud();
  return { kind: "unavailable" };
}

/** Cloud import / cleanup is only offered when the route is actually cloud. */
export function cloudImportAllowed(): boolean {
  return manuscriptAiRoute().kind === "cloud";
}

/**
 * Same as {@link manuscriptAiRoute}, but first waits for the key and Ollama
 * probes that have not run yet (first launch: import can start before the
 * boot checks finish, which made a saved key look absent).
 */
export async function manuscriptAiRouteReady(
  opts: { allowCloudFallback?: boolean } = {},
): Promise<ManuscriptAiRoute> {
  const provider = useSettingsStore.getState().cloudProvider;
  const keys = useCloudKeyStatusStore.getState();
  const waits: Promise<unknown>[] = [];
  if (!Object.prototype.hasOwnProperty.call(keys.byProvider, provider)) {
    waits.push(keys.refresh().catch(() => undefined));
  }
  const ollama = useOllamaStatusStore.getState();
  if (
    !ollama.lastCheckedAt &&
    !ollama.connected &&
    useSettingsStore.getState().aiMode !== "cloud"
  ) {
    waits.push(ollama.refresh().catch(() => undefined));
  }
  if (waits.length) await Promise.all(waits);
  return manuscriptAiRoute(opts);
}
