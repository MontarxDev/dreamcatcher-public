import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { ErrorBoundary } from "@/components/shell/ErrorBoundary";
import "./assets/fonts/fonts.css";
import "./index.css";

const rootEl = document.getElementById("root");
if (!rootEl) {
  throw new Error("Missing #root element in index.html");
}

ReactDOM.createRoot(rootEl).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);

/** Dev/e2e: same Zustand instances React mounts (Vite dynamic import can fork). */
if (import.meta.env.DEV) {
  void Promise.all([
    import("@/stores/historyStore"),
    import("@/stores/seriesStore"),
    import("@/stores/projectStore"),
    import("@/stores/shellStore"),
    import("@/stores/bibleStore"),
    import("@/stores/settingsStore"),
    import("@/stores/cloudKeyStatusStore"),
    import("@/stores/ollamaStatusStore"),
    import("@/ai/secrets"),
    import("@/ai/canUseAi"),
    import("@/domain/series/runSeriesNextBookBrainstorm"),
    import("@/domain/series/createBookFromNextIdea"),
    import("@/domain/series/startSeriesNextBookBrainstorm"),
    import("@/stores/bibleScanStore"),
    import("@/domain/bibleScan/engine"),
    import("@/stores/bibleSyncStore"),
    import("@/stores/toastStore"),
  ]).then(
    ([
      history,
      series,
      project,
      shell,
      bible,
      settings,
      cloudKey,
      ollama,
      secrets,
      canUseAi,
      nextBook,
      createBook,
      start,
      bibleScan,
      bibleScanEngine,
      bibleSync,
      toasts,
    ]) => {
      (window as unknown as { __DC__?: Record<string, unknown> }).__DC__ = {
        useHistoryStore: history.useHistoryStore,
        useSeriesStore: series.useSeriesStore,
        useProjectStore: project.useProjectStore,
        useShellStore: shell.useShellStore,
        useBibleStore: bible.useBibleStore,
        useSettingsStore: settings.useSettingsStore,
        useCloudKeyStatusStore: cloudKey.useCloudKeyStatusStore,
        selectedCloudKeyPresent: cloudKey.selectedCloudKeyPresent,
        useOllamaStatusStore: ollama.useOllamaStatusStore,
        setSecretKey: secrets.setSecretKey,
        clearAllSecrets: secrets.clearAllSecrets,
        canUseAi: canUseAi.canUseAi,
        aiOfflineHint: canUseAi.aiOfflineHint,
        formatSeriesNextBookIdeaContent: nextBook.formatSeriesNextBookIdeaContent,
        createBookFromNextIdea: createBook.createBookFromNextIdea,
        startSeriesNextBookBrainstorm: start.startSeriesNextBookBrainstorm,
        useBibleScanStore: bibleScan.useBibleScanStore,
        bibleScanEngine: bibleScanEngine.bibleScanEngine,
        useBibleSyncStore: bibleSync.useBibleSyncStore,
        useToastStore: toasts.useToastStore,
        toast: toasts.toast,
      };
    },
  );
}
