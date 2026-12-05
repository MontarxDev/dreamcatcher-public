import { useAnalyzeStore } from "@/stores/analyzeStore";
import { useBibleStore } from "@/stores/bibleStore";
import { useCanvasStore } from "@/stores/canvasStore";
import { useDepsStore } from "@/stores/depsStore";
import { useDraftStore } from "@/stores/draftStore";
import { useFindReplaceStore } from "@/stores/findReplaceStore";
import { usePromiseTrackerStore } from "@/stores/promiseTrackerStore";
import { useRecycleStore } from "@/stores/recycleStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useShellStore } from "@/stores/shellStore";
import { useStoryToolsStore } from "@/stores/storyToolsStore";
import { useWorldMapStore } from "@/stores/worldMapStore";
import { useWriteSettings } from "@/stores/writeSettings";

/** True when a full-screen / modal overlay is covering the editor. */
export function useAnyOverlayOpen(): boolean {
  const settings = useSettingsStore((s) => s.open);
  const bible = useBibleStore((s) => s.modalOpen);
  const draft = useDraftStore((s) => s.panelOpen);
  const canvas = useCanvasStore((s) => s.boardOpen);
  const world = useWorldMapStore((s) => s.panelOpen);
  const tools = useStoryToolsStore((s) => s.panelOpen);
  const recycle = useRecycleStore((s) => s.panelOpen);
  const find = useFindReplaceStore((s) => s.open);
  const analyze = useAnalyzeStore((s) => s.panelOpen);
  const promise = usePromiseTrackerStore((s) => s.panelOpen);
  const about = useShellStore((s) => s.aboutOpen);
  const writeSettings = useWriteSettings((s) => s.settingsOpen);
  const deps = useDepsStore((s) => s.open);
  return (
    settings ||
    bible ||
    draft ||
    canvas ||
    world ||
    tools ||
    recycle ||
    find ||
    analyze ||
    promise ||
    about ||
    writeSettings ||
    deps
  );
}
