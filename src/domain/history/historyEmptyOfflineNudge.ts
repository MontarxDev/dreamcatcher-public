import type { AiProviderMode } from "@/ai/types";

export type HistoryEmptyContent = {
  title: string;
  body: string;
  /** Unused. Setup lives on the footer status, not a second card. */
  actionLabel?: string;
  /** Always false. Offline setup is the footer pill, not this rail. */
  offlineNudge: boolean;
};

const INBOX =
  "Run Write, Rewrite, Brainstorm, Describe, Draft, or Visualize. Finished cards land here for Insert, Replace, Keep, and map apply.";

/**
 * Copy for the History rail when there are zero cards.
 * When Ollama is stopped, one extra sentence says local AI is off.
 * Setup stays on the footer pill (`offlineNudge` stays false).
 * Caller must only use this when History is empty (`cards.length === 0`).
 */
export function historyEmptyContent(input: {
  mode: AiProviderMode;
  ollamaConnected: boolean;
  cloudKeyPresent: boolean;
}): HistoryEmptyContent {
  return {
    title: "No AI results yet",
    body: input.ollamaConnected ? INBOX : `${INBOX} Local AI is off.`,
    offlineNudge: false,
  };
}
