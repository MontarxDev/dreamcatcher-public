import { cloudProviderLabel } from "@/ai/connectionStatus";
import { manuscriptAiRoute } from "@/ai/manuscriptAiRoute";

/**
 * Offer copy names the destination before any chapter text is sent.
 * Local mode (including a saved cloud key) stays on this computer.
 */
export function cleanupOfferDescription(): string {
  const lead =
    "Clean up obvious spelling, dictation, and light grammar on this computer? " +
    "No network. Keeps this book’s voice, and Story Bible names stay as written. " +
    "Fillers, stutters, repeated words, and clear misspellings only.";
  const route = manuscriptAiRoute();
  if (route.kind === "local") {
    return `${lead} Optional second pass runs on this computer with ${route.model}. Chapter text is not sent to a cloud host.`;
  }
  if (route.kind === "cloud") {
    return `${lead} Optional second pass sends chapter text to ${cloudProviderLabel(route.provider)} (${route.model}).`;
  }
  return `${lead} This offline pass does not need Ollama or a cloud key.`;
}
