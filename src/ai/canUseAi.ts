import { useCallback, useEffect } from "react";
import {
  aiStatusChecking,
  formatAiStatusLabel,
  isAiReady,
  type AiStatusParts,
} from "@/ai/connectionStatus";
import {
  selectedCloudKeyPresent,
  useCloudKeyStatusStore,
  useSelectedCloudKeyPresent,
} from "@/stores/cloudKeyStatusStore";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { useSettingsStore } from "@/stores/settingsStore";

/** Mode-aware offline copy — cloud mode should not sound Ollama-only. */
export function aiOfflineHint(mode?: "local" | "cloud" | "hybrid"): string {
  const aiMode = mode ?? useSettingsStore.getState().aiMode;
  if (aiMode === "cloud") {
    return "Add a cloud API key in Settings → AI.";
  }
  if (aiMode === "hybrid") {
    return "Install or start Ollama in Settings → AI, or add a cloud API key.";
  }
  return "Install or start Ollama in Settings → AI.";
}

/**
 * @deprecated Prefer {@link aiOfflineHint}. Hybrid-style fallback for legacy mocks.
 */
export const AI_OFFLINE_HINT = aiOfflineHint("hybrid");

/**
 * Whether text AI tools should be enabled (not image-specific).
 *
 * Mirrors {@link formatAiStatusLabel} / {@link isAiReady} readiness:
 * - cloud API key present → ready (any mode; active cloud backend)
 * - else local/hybrid: Ollama connected
 * - cloud mode without a key → not ready
 *
 * Never true when Ollama is down AND no cloud key.
 */
export function canUseAi(opts?: {
  ollamaConnected?: boolean;
  aiMode?: "local" | "cloud" | "hybrid";
  cloudKeyPresent?: boolean;
}): boolean {
  const connected =
    opts?.ollamaConnected ?? useOllamaStatusStore.getState().connected;
  const aiMode = opts?.aiMode ?? useSettingsStore.getState().aiMode;
  const cloudKeyPresent =
    opts?.cloudKeyPresent ?? selectedCloudKeyPresent();

  return isAiReady({
    mode: aiMode,
    ollamaConnected: connected,
    cloudKeyPresent,
    allowCloudFallback: useSettingsStore.getState().allowCloudFallback,
  });
}

/**
 * Shared AI chrome for Homepage chip + editor StatusBadge.
 * Refreshes cloud key presence when cloud/hybrid and the active provider
 * has not been probed yet (boot / rehydrate race).
 */
export function useAiConnectionChrome(): {
  status: AiStatusParts;
  checking: boolean;
  ollamaModels: string[];
  refresh: () => void;
} {
  const connected = useOllamaStatusStore((s) => s.connected);
  const ollamaChecking = useOllamaStatusStore((s) => s.checking);
  const ollamaError = useOllamaStatusStore((s) => s.error);
  const ollamaModels = useOllamaStatusStore((s) => s.models);
  const refreshOllama = useOllamaStatusStore((s) => s.refresh);
  const aiMode = useSettingsStore((s) => s.aiMode);
  const cloudProvider = useSettingsStore((s) => s.cloudProvider);
  const cloudKeyPresent = useSelectedCloudKeyPresent();
  const cloudChecking = useCloudKeyStatusStore((s) => s.checking);
  const providerChecked = useCloudKeyStatusStore(
    (s) => Object.prototype.hasOwnProperty.call(s.byProvider, cloudProvider),
  );
  const refreshCloudKey = useCloudKeyStatusStore((s) => s.refresh);

  useEffect(() => {
    if (providerChecked) return;
    void refreshCloudKey();
  }, [aiMode, cloudProvider, providerChecked, refreshCloudKey]);

  const allowCloudFallback = useSettingsStore((s) => s.allowCloudFallback);
  const localEngine = useSettingsStore((s) => s.localEngine);
  const ready = isAiReady({
    mode: aiMode,
    ollamaConnected: connected,
    cloudKeyPresent,
    allowCloudFallback,
  });
  const checking = aiStatusChecking({
    mode: aiMode,
    ready,
    ollamaChecking,
    cloudChecking,
    cloudProviderChecked: providerChecked,
  });
  const status = formatAiStatusLabel({
    mode: aiMode,
    cloudProvider,
    ollamaConnected: connected,
    ollamaError,
    cloudKeyPresent,
    checking,
    allowCloudFallback,
    localEngine,
  });

  const refresh = useCallback(() => {
    // Always refresh cloud key presence — a saved key makes AI ready even in
    // local mode when Ollama is down (status must not say "Ollama offline").
    void refreshCloudKey();
    if (aiMode !== "cloud") void refreshOllama();
  }, [aiMode, refreshCloudKey, refreshOllama]);

  return { status, checking, ollamaModels, refresh };
}

/**
 * React-friendly snapshot from current stores (call inside components).
 * Ensures hasSecretKey is queried for the active cloud provider whenever
 * mode is cloud/hybrid and we have not checked that provider yet — covers
 * boot races where persist rehydrate and menu-bridge timing disagree.
 */
export function useCanUseAi(): boolean {
  const connected = useOllamaStatusStore((s) => s.connected);
  const aiMode = useSettingsStore((s) => s.aiMode);
  const cloudProvider = useSettingsStore((s) => s.cloudProvider);
  const cloudKeyPresent = useSelectedCloudKeyPresent();
  const providerChecked = useCloudKeyStatusStore(
    (s) => Object.prototype.hasOwnProperty.call(s.byProvider, cloudProvider),
  );
  const refreshCloudKey = useCloudKeyStatusStore((s) => s.refresh);

  useEffect(() => {
    if (providerChecked) return;
    void refreshCloudKey();
  }, [aiMode, cloudProvider, providerChecked, refreshCloudKey]);

  return canUseAi({ ollamaConnected: connected, aiMode, cloudKeyPresent });
}
