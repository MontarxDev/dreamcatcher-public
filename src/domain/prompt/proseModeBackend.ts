import { cloudProviderLabel } from "@/ai/connectionStatus";
import { resolveProvider } from "@/ai/resolveProvider";
import type {
  AiProviderId,
  AiProviderMode,
  AiRuntimeSettings,
  HybridToolSource,
} from "@/ai/types";
import { DEFAULT_HYBRID_TOOL_SOURCE } from "@/ai/types";

/**
 * Inputs needed to predict which backend Write/Draft will use.
 * Pure — no store reads (callers pass snapshot values).
 *
 * Intentionally has **no proseMode id**: craft profiles do not switch
 * model suites; only AI mode / hybrid map / readiness does (Q7 honesty).
 */
export type ProseModeBackendInput = {
  mode: AiProviderMode;
  cloudProvider: AiProviderId;
  ollamaModel: string;
  hybridToolSource?: Record<string, HybridToolSource>;
  /** Tool used for routing (Write settings → write; Draft full chapter → draft). */
  tool?: string;
  ollamaConnected?: boolean;
  cloudKeyPresent?: boolean;
};

/**
 * Honest label for the backend that will run for the given prose tool.
 * Format: `Local · <model>` or `Cloud · <provider>` (Q7 / prose-mode-honesty).
 * Independent of selected craft profile.
 */
export function describeProseModeBackend(
  input: ProseModeBackendInput,
): string {
  const tool = input.tool ?? "write";
  const settings: AiRuntimeSettings = {
    mode: input.mode,
    ollamaBaseUrl: "http://127.0.0.1:11434",
    ollamaModel: input.ollamaModel || "Ollama",
    cloudProvider: input.cloudProvider,
    hybridToolSource: {
      ...DEFAULT_HYBRID_TOOL_SOURCE,
      ...(input.hybridToolSource ?? {}),
    },
    grokModel: "",
    grokImageModel: "",
    openaiModel: "",
    openaiImageModel: "",
    anthropicModel: "",
    geminiModel: "",
    customBaseUrl: "",
    customBaseUrlAllowlist: [],
    customModel: "",
    bibleBackgroundModel: "auto",
  };

  const provider = resolveProvider(
    settings,
    { tool, prompt: "" },
    {
      ollamaConnected: input.ollamaConnected,
      cloudKeyPresent: input.cloudKeyPresent,
    },
  );

  if (provider === "ollama") {
    const model = (input.ollamaModel || "Ollama").trim() || "Ollama";
    return `Local · ${model}`;
  }

  return `Cloud · ${cloudProviderLabel(provider)}`;
}
