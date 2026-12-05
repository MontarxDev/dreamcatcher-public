import { checkLmStudioHealth, lmStudioChat } from "@/ai/lmstudio";
import { checkOllamaHealth, ollamaChat, type OllamaHealth } from "@/ai/ollama";
import type { AiRuntimeSettings, CallAiInput, CallAiResult, LocalEngine } from "@/ai/types";
import { preferInstalledOllamaModel } from "@/domain/ollama/installedModel";

/**
 * One door for every "Local" AI call: Ollama or LM Studio, whichever the
 * writer picked in Settings → AI & Models. Nothing here ever reaches the cloud.
 */
/** The settings a local call needs (runtime settings or the settings store). */
export type LocalAiSettings = Pick<
  AiRuntimeSettings,
  "ollamaBaseUrl" | "ollamaModel" | "localEngine" | "lmstudioBaseUrl" | "lmstudioModel"
>;

export function localEngineOf(s: Pick<AiRuntimeSettings, "localEngine">): LocalEngine {
  return s.localEngine === "lmstudio" ? "lmstudio" : "ollama";
}

export function localEngineLabel(e: LocalEngine): string {
  return e === "lmstudio" ? "LM Studio" : "Ollama";
}

export function checkLocalHealth(s: LocalAiSettings, signal?: AbortSignal): Promise<OllamaHealth> {
  return localEngineOf(s) === "lmstudio"
    ? checkLmStudioHealth(s.lmstudioBaseUrl, signal)
    : checkOllamaHealth(s.ollamaBaseUrl, signal);
}

/** The model a local call will use, given what the engine reports as available. */
export function localModelFor(s: LocalAiSettings, available: readonly string[]): string {
  if (localEngineOf(s) === "lmstudio") {
    const saved = (s.lmstudioModel ?? "").trim();
    if (saved && (available.length === 0 || available.includes(saved))) return saved;
    return available[0] ?? "";
  }
  return preferInstalledOllamaModel(available, s.ollamaModel).trim();
}

export function noLocalModelMessage(s: LocalAiSettings): string {
  return localEngineOf(s) === "lmstudio"
    ? "No LM Studio model is ready. Start LM Studio's server and pick a model in Settings → AI & Models."
    : "No Ollama model is installed. Pull one in Settings → AI & Models.";
}

/** Chat with the chosen local engine. `model` overrides the saved choice. */
export async function localChat(
  s: LocalAiSettings,
  model: string,
  input: CallAiInput,
): Promise<CallAiResult> {
  return localEngineOf(s) === "lmstudio"
    ? lmStudioChat(s.lmstudioBaseUrl, model, input)
    : ollamaChat(s.ollamaBaseUrl, model, input);
}
