import { localChat, localModelFor } from "@/ai/localEngine";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { cloudProviderId } from "@/ai/resolveProvider";
import { callAI, getAiSettings } from "@/ai/router";
import { planRambleProvider, type RamblePlan } from "@/domain/stt/rambleFilter";

export function currentRamblePlan(): RamblePlan {
  const s = getAiSettings();
  return planRambleProvider({
    mode: s.mode,
    cloudProvider: s.cloudProvider,
    ollamaModel: s.ollamaModel,
  });
}

/**
 * Model call for the ramble filter. Local/Hybrid go to Ollama DIRECTLY (not
 * through the router, whose Hybrid fallback could silently use the cloud);
 * only an explicit Cloud mode uses the chosen cloud provider.
 */
export function makeRambleChat(
  signal?: AbortSignal,
): (system: string, prompt: string, opts?: { maxTokens?: number }) => Promise<string> {
  return async (system, prompt, callOpts) => {
    const maxTokens = callOpts?.maxTokens ?? 600;
    const s = getAiSettings();
    const base = {
      tool: "voice-ramble",
      system,
      prompt,
    };
    const result =
      s.mode === "cloud"
        ? await callAI({
            ...base,
            options: {
              forceProvider: cloudProviderId(s),
              temperature: 0,
              maxTokens,
              stream: false,
              signal,
            },
          })
        : await localChat(s, localModelFor(s, useOllamaStatusStore.getState().models), {
            ...base,
            options: { temperature: 0, maxTokens, stream: false, signal },
          });
    if (result.kind !== "text") throw new Error("The model did not return text.");
    return result.text;
  };
}
