import type {
  AiProviderId,
  AiRuntimeSettings,
  CallAiInput,
  HybridToolSource,
} from "@/ai/types";
import { DEFAULT_HYBRID_TOOL_SOURCE } from "@/ai/types";

/** Runtime readiness for hybrid fallback (not persisted settings). */
export type ResolveProviderRuntime = {
  /** Whether Ollama health check last reported connected. */
  ollamaConnected?: boolean;
  /**
   * Whether Ollama reported at least one installed model. `false` means
   * Ollama answered but has nothing to run — treat it like "down" so a saved
   * cloud key is used instead of a missing local model (first-run bug).
   */
  ollamaHasModel?: boolean;
  /** Whether the selected cloud provider has an API key. */
  cloudKeyPresent?: boolean;
};

/**
 * Effective cloud provider id for routing.
 * Only remaps invalid cloudProvider values (e.g. ollama selected as cloud).
 * Gemini is a first-class BYOK provider (Q12).
 */
export function cloudProviderId(settings: AiRuntimeSettings): AiProviderId {
  return settings.cloudProvider === "ollama" ? "grok" : settings.cloudProvider;
}

function hybridSourceForTool(
  settings: AiRuntimeSettings,
  tool: string,
): HybridToolSource {
  const map = settings.hybridToolSource ?? DEFAULT_HYBRID_TOOL_SOURCE;
  return map[tool] ?? DEFAULT_HYBRID_TOOL_SOURCE[tool] ?? "local";
}

/** Ollama known to be unusable: down, or up with no installed model. */
function localUnusable(runtime?: ResolveProviderRuntime): boolean {
  return runtime?.ollamaConnected === false || runtime?.ollamaHasModel === false;
}

/**
 * Resolve which provider should handle a call.
 * Order: forceProvider > mode rules (local / cloud / hybrid tool map)
 * > local/hybrid auto cloud when Ollama down + key present (Q1).
 */
export function resolveProvider(
  settings: AiRuntimeSettings,
  input: CallAiInput,
  runtime?: ResolveProviderRuntime,
): AiProviderId {
  if (input.options?.forceProvider) {
    return input.options.forceProvider;
  }

  if (settings.mode === "local") {
    // Usable cloud key + Ollama down → route to cloud (same as hybrid Q1).
    // Keeps status / canUseAi honest when a key is configured but mode is still local.
    // Privacy: Local mode only reaches the cloud when the writer opted in.
    if (
      settings.allowCloudFallback === true &&
      localUnusable(runtime) &&
      runtime?.cloudKeyPresent === true
    ) {
      return cloudProviderId(settings);
    }
    return "ollama";
  }

  if (settings.mode === "cloud") {
    return cloudProviderId(settings);
  }

  // hybrid: per-tool Local vs Cloud (selected cloud provider)
  if (hybridSourceForTool(settings, input.tool) === "cloud") {
    return cloudProviderId(settings);
  }

  // hybrid local-mapped: prefer Ollama when up; auto-route to cloud when down + key (Q1=A)
  if (localUnusable(runtime) && runtime?.cloudKeyPresent === true) {
    return cloudProviderId(settings);
  }

  return "ollama";
}
