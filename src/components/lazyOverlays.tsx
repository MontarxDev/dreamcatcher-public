import { lazyOverlay } from "@/components/ui/lazyOverlay";
import { useAnalyzeStore } from "@/stores/analyzeStore";
import { useBibleStore } from "@/stores/bibleStore";
import { useCanvasStore } from "@/stores/canvasStore";
import { useDraftStore } from "@/stores/draftStore";
import { useFindReplaceStore } from "@/stores/findReplaceStore";
import { useLightboxStore } from "@/stores/lightboxStore";
import { useRecycleStore } from "@/stores/recycleStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useStoryToolsStore } from "@/stores/storyToolsStore";
import { useWorldMapStore } from "@/stores/worldMapStore";
import { useWriteSettings } from "@/stores/writeSettings";
import { useShellStore } from "@/stores/shellStore";
import { useFirstTimeCleanupStore } from "@/stores/firstTimeCleanupStore";

/** App-wide dialogs split out of the entry chunk; each loads the first time it opens. */
export const BibleModal = lazyOverlay(
  () => import("@/components/bible/BibleModal").then((m) => ({ default: m.BibleModal })),
  () => useBibleStore((s) => s.modalOpen),
);
export const SettingsModal = lazyOverlay(
  () => import("@/components/settings/SettingsModal").then((m) => ({ default: m.SettingsModal })),
  () => useSettingsStore((s) => s.open),
);
export const CanvasBoard = lazyOverlay(
  () => import("@/components/canvas/CanvasBoard").then((m) => ({ default: m.CanvasBoard })),
  () => useCanvasStore((s) => s.boardOpen),
);
export const WorldMapPanel = lazyOverlay(
  () => import("@/components/worldmap/WorldMapPanel").then((m) => ({ default: m.WorldMapPanel })),
  () => useWorldMapStore((s) => s.panelOpen),
);
export const DraftPanel = lazyOverlay(
  () => import("@/components/tools/draft/DraftPanel").then((m) => ({ default: m.DraftPanel })),
  () => useDraftStore((s) => s.panelOpen),
);
export const StoryToolsPanel = lazyOverlay(
  () => import("@/components/storyTools/StoryToolsPanel").then((m) => ({ default: m.StoryToolsPanel })),
  () => useStoryToolsStore((s) => s.panelOpen),
);
export const RecyclingBinPanel = lazyOverlay(
  () => import("@/components/recycle/RecyclingBinPanel").then((m) => ({ default: m.RecyclingBinPanel })),
  () => useRecycleStore((s) => s.panelOpen),
);
export const FindReplaceModal = lazyOverlay(
  () => import("@/components/findReplace/FindReplaceModal").then((m) => ({ default: m.FindReplaceModal })),
  () => useFindReplaceStore((s) => s.open),
);
export const WriteSettingsPanel = lazyOverlay(
  () => import("@/components/tools/write/WriteSettingsPanel").then((m) => ({ default: m.WriteSettingsPanel })),
  () => useWriteSettings((s) => s.settingsOpen),
);
export const AnalyzeReviewModal = lazyOverlay(
  () => import("@/components/analyze/AnalyzeReviewModal").then((m) => ({ default: m.AnalyzeReviewModal })),
  () => useAnalyzeStore((s) => s.reviewOpen),
);
export const AboutDialog = lazyOverlay(
  () => import("@/components/shell/AboutDialog").then((m) => ({ default: m.AboutDialog })),
  () => useShellStore((s) => s.aboutOpen),
);
export const HelpDialog = lazyOverlay(
  () => import("@/components/shell/HelpDialog").then((m) => ({ default: m.HelpDialog })),
  () => useShellStore((s) => s.helpOpen),
);
export const WhatsNewDialog = lazyOverlay(
  () => import("@/components/shell/WhatsNewDialog").then((m) => ({ default: m.WhatsNewDialog })),
  () => useShellStore((s) => s.whatsNewOpen),
);
export const FirstTimeCleanupModal = lazyOverlay(
  () =>
    import("@/components/cleanup/FirstTimeCleanupModal").then((m) => ({
      default: m.FirstTimeCleanupModal,
    })),
  () => useFirstTimeCleanupStore((s) => s.phase !== "idle"),
);
export const ImageLightbox = lazyOverlay(
  () => import("@/components/images/ImageLightbox").then((m) => ({ default: m.ImageLightbox })),
  () => useLightboxStore((s) => s.open),
);
