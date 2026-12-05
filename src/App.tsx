import { DictationNote } from "@/components/voice/DictationNote";
import { installBeatRunner } from "@/domain/tools/runBeat";
import { installProgressionResolver } from "@/domain/bible/progressionWiring";
import { ChangePovPanel } from "@/components/pov/ChangePovPanel";
import { DictationReviewDialog } from "@/components/voice/DictationReviewDialog";
import { Homepage } from "@/components/homepage/Homepage";
import { FirstRunTutorialModal } from "@/components/onboarding/FirstRunTutorialModal";
import { useWeeklyUpdateCheck } from "@/components/shell/useWeeklyUpdateCheck";
import { useWhatsNewOnce } from "@/components/shell/useWhatsNewOnce";
import { CommandPaletteHost } from "@/components/shell/CommandPalette";
import { DependencyGate } from "@/components/shell/DependencyGate";
import { EditorWorkspace } from "@/components/shell/EditorWorkspace";
import { ErrorBoundary } from "@/components/shell/ErrorBoundary";
import { ToastHost } from "@/components/shell/ToastHost";
import { ThemeBootstrap } from "@/components/settings/ThemeBootstrap";
import { PromiseTrackerPanel } from "@/components/continuity/PromiseTrackerPanel";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { TooltipHost } from "@/components/ui/TooltipHost";
import { ScrollCueHost } from "@/components/ui/ScrollCueHost";
import { useNavigationHistory } from "@/lib/navigationHistory";
import { useMenuBridge } from "@/lib/useMenuBridge";
import { useShellStore } from "@/stores/shellStore";
import { installReviewQueuePersistence } from "@/stores/bibleSyncQueuePersist";
import { installQuietUpdatePersistence } from "@/domain/bibleSync/quietUpdatePersistence";
import { installBibleScanEngine } from "@/domain/bibleScan/engine";
import { CrashRecoveryNote } from "@/components/shell/CrashRecoveryNote";
import { installBackupScheduler } from "@/domain/backup/client";
import { installDcbackupOpener } from "@/domain/backup/openDcbackup";
import { installCrashCapture } from "@/domain/crash/client";
import { useEffect } from "react";
import { afterFirstPaint } from "@/lib/afterFirstPaint";
import { installNativeContextMenuGuard } from "@/lib/nativeContextMenuGuard";
import {
  AboutDialog,
  AnalyzeReviewModal,
  BibleModal,
  CanvasBoard,
  DraftPanel,
  FindReplaceModal,
  FirstTimeCleanupModal,
  HelpDialog,
  ImageLightbox,
  RecyclingBinPanel,
  SettingsModal,
  StoryToolsPanel,
  WhatsNewDialog,
  WorldMapPanel,
  WriteSettingsPanel,
} from "@/components/lazyOverlays";
import "@/styles/themes.css";

function App() {
  useMenuBridge();
  // No browser Back/Forward/Reload menu on plain UI (WebKitGTK); inputs/editor keep theirs.
  useEffect(() => installNativeContextMenuGuard(), []);
  useNavigationHistory();
  // Story Bible review queue survives restarts (per project).
  useEffect(() => installReviewQueuePersistence(), []);
  // A pending quiet Bible update survives quitting (resumes on reopen).
  useEffect(() => installQuietUpdatePersistence(), []);
  // Background whole-project Bible sync (gated per-part scan; settings-driven).
  useEffect(() => installBibleScanEngine(), []);
  useEffect(() => installProgressionResolver(), []);
  useEffect(() => installBeatRunner(), []);
  useWhatsNewOnce();
  useWeeklyUpdateCheck();
  useEffect(
    () =>
      afterFirstPaint(() => {
        const stopCrash = installCrashCapture();
        const stopBackup = installBackupScheduler();
        const stopDcbackup = installDcbackupOpener();
        return () => {
          stopCrash();
          stopBackup();
          stopDcbackup();
        };
      }),
    [],
  );
  const view = useShellStore((s) => s.view);

  return (
    <>
      <ThemeBootstrap />
      <CrashRecoveryNote />
      {view === "home" ? <Homepage /> : <EditorWorkspace />}
      <DependencyGate />
      <AboutDialog />
      <HelpDialog />
      <WhatsNewDialog />
      <ErrorBoundary>
        <FirstRunTutorialModal />
      </ErrorBoundary>
      <ConfirmDialog />
      <BibleModal />
      <FindReplaceModal />
      <FirstTimeCleanupModal />
      <WriteSettingsPanel />
      <SettingsModal />
      <DraftPanel />
      <CanvasBoard />
      <WorldMapPanel />
      <StoryToolsPanel />
      <RecyclingBinPanel />
      <PromiseTrackerPanel />
      <ChangePovPanel />
      <ErrorBoundary>
        <AnalyzeReviewModal />
      </ErrorBoundary>
      <ToastHost />
      <DictationReviewDialog />
      <DictationNote />
      <CommandPaletteHost />
      <ImageLightbox />
      <TooltipHost />
      <ScrollCueHost />
    </>
  );
}

export default App;
